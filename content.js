// ChatGPT Bulk Archive Extension
// Adds bulk selection and archiving of chats to the "Archived chats" project

(function() {
  'use strict';

  const ARCHIVED_PROJECT_NAME = 'Archived chats';
  let selectedChats = new Set();
  let archiveButton = null;
  let counterElement = null;
  let isProcessing = false;
  let accessToken = null;

  // Get the access token from ChatGPT's session
  async function getAccessToken() {
    if (accessToken) return accessToken;
    
    try {
      const response = await fetch('https://chatgpt.com/api/auth/session', {
        credentials: 'include'
      });
      
      if (response.ok) {
        const data = await response.json();
        accessToken = data.accessToken;
        console.log('[Bulk Archive] Got access token');
        return accessToken;
      }
    } catch (error) {
      console.error('[Bulk Archive] Error getting access token:', error);
    }
    
    return null;
  }

  // Archive icon SVG
  const ARCHIVE_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <polyline points="21 8 21 21 3 21 3 8"></polyline>
    <rect x="1" y="3" width="22" height="5"></rect>
    <line x1="10" y1="12" x2="14" y2="12"></line>
  </svg>`;

  // Initialize the extension
  function init() {
    console.log('[Bulk Archive] Initializing...');
    
    // Pre-fetch access token
    getAccessToken().then(token => {
      if (token) {
        console.log('[Bulk Archive] Access token ready');
      } else {
        console.warn('[Bulk Archive] Could not get access token - archiving may fail');
      }
    });
    
    // Wait for sidebar to be ready
    waitForElement('#history', (historySection) => {
      console.log('[Bulk Archive] History section found, setting up...');
      setupExtension();
      observeSidebarChanges();
    });
  }

  // Wait for an element to appear
  function waitForElement(selector, callback, maxAttempts = 50) {
    let attempts = 0;
    const check = () => {
      const element = document.querySelector(selector);
      if (element) {
        callback(element);
      } else if (attempts < maxAttempts) {
        attempts++;
        setTimeout(check, 200);
      } else {
        console.log('[Bulk Archive] Element not found after max attempts:', selector);
      }
    };
    check();
  }

  // Set up the extension UI
  function setupExtension() {
    addArchiveButtonToHeader();
    addCheckboxesToChats();
  }

  // Find the "Your chats" header element
  function findYourChatsHeader() {
    // Look for the "Your chats" text in the sidebar
    const allHeaders = document.querySelectorAll('div[class*="sidebar"], nav');
    const textElements = document.querySelectorAll('h3, div, span');
    
    for (const el of textElements) {
      if (el.textContent.trim() === 'Your chats' && !el.querySelector('*')) {
        return el.closest('div[class*="flex"]') || el.parentElement;
      }
    }
    
    // Alternative: find by structure - look for the expandable section before the chat list
    const historyDiv = document.getElementById('history');
    if (historyDiv) {
      // The header is typically right before or as a sibling
      let sibling = historyDiv.previousElementSibling;
      while (sibling) {
        if (sibling.textContent.includes('Your chats')) {
          return sibling;
        }
        sibling = sibling.previousElementSibling;
      }
    }
    
    return null;
  }

  // Add archive button next to "Your chats" header
  function addArchiveButtonToHeader() {
    if (archiveButton && document.contains(archiveButton)) {
      return; // Already added
    }

    // Find the "Your chats" header
    const yourChatsHeader = findYourChatsHeader();
    
    if (!yourChatsHeader) {
      console.log('[Bulk Archive] Could not find "Your chats" header');
      return;
    }

    // Check if button already exists
    if (yourChatsHeader.querySelector('.bulk-archive-header-btn')) {
      archiveButton = yourChatsHeader.querySelector('.bulk-archive-header-btn');
      counterElement = archiveButton.querySelector('.bulk-archive-counter');
      return;
    }

    // Create the archive button
    archiveButton = document.createElement('button');
    archiveButton.className = 'bulk-archive-header-btn';
    archiveButton.innerHTML = `${ARCHIVE_ICON}<span class="bulk-archive-counter hidden">0</span>`;
    archiveButton.title = 'Archive selected chats';
    archiveButton.addEventListener('click', handleArchiveClick);

    counterElement = archiveButton.querySelector('.bulk-archive-counter');

    // Insert the button into the header
    // Try to find a good insertion point
    const headerContainer = yourChatsHeader.querySelector('div[class*="flex"]') || yourChatsHeader;
    
    // Make sure the container is flex to accommodate the button
    if (headerContainer) {
      headerContainer.style.display = 'flex';
      headerContainer.style.alignItems = 'center';
      headerContainer.style.justifyContent = 'space-between';
      headerContainer.appendChild(archiveButton);
    } else {
      yourChatsHeader.appendChild(archiveButton);
    }

    console.log('[Bulk Archive] Archive button added to header');
  }

  // Get all chat items in "Your chats" section (not in projects)
  function getChatItems() {
    const historyDiv = document.getElementById('history');
    if (!historyDiv) return [];

    // Get all menu items within the history div
    const items = historyDiv.querySelectorAll('a[data-sidebar-item="true"]');
    return Array.from(items);
  }

  // Add checkboxes to all chat items
  function addCheckboxesToChats() {
    const chatItems = getChatItems();
    
    chatItems.forEach(item => {
      // Skip if already has checkbox
      if (item.querySelector('.bulk-archive-checkbox-container')) {
        return;
      }

      // Get the chat ID from the href
      const href = item.getAttribute('href');
      const chatId = href ? href.split('/c/')[1] : null;
      
      if (!chatId) return;

      // Create checkbox container
      const checkboxContainer = document.createElement('div');
      checkboxContainer.className = 'bulk-archive-checkbox-container';
      
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.className = 'bulk-archive-checkbox';
      checkbox.dataset.chatId = chatId;
      checkbox.addEventListener('change', (e) => {
        e.stopPropagation();
        handleCheckboxChange(chatId, checkbox.checked, item);
      });
      checkbox.addEventListener('click', (e) => {
        e.stopPropagation(); // Prevent navigating to the chat
      });

      checkboxContainer.appendChild(checkbox);

      // Insert checkbox at the beginning of the link
      item.insertBefore(checkboxContainer, item.firstChild);
      item.classList.add('bulk-archive-modified-item');
    });

    console.log(`[Bulk Archive] Added checkboxes to ${chatItems.length} chat items`);
  }

  // Handle checkbox change
  function handleCheckboxChange(chatId, isChecked, element) {
    if (isChecked) {
      selectedChats.add({ id: chatId, element: element });
    } else {
      // Remove by id
      selectedChats.forEach(chat => {
        if (chat.id === chatId) {
          selectedChats.delete(chat);
        }
      });
    }
    updateCounter();
  }

  // Update the counter display
  function updateCounter() {
    if (!counterElement) return;
    
    const count = selectedChats.size;
    counterElement.textContent = count;
    
    if (count > 0) {
      counterElement.classList.remove('hidden');
    } else {
      counterElement.classList.add('hidden');
    }
  }

  // Handle archive button click
  async function handleArchiveClick(e) {
    e.preventDefault();
    e.stopPropagation();

    if (isProcessing || selectedChats.size === 0) return;

    isProcessing = true;
    archiveButton.disabled = true;

    console.log(`[Bulk Archive] Archiving ${selectedChats.size} chats...`);

    // First, hide all selected chats immediately
    const chatsToArchive = Array.from(selectedChats);
    chatsToArchive.forEach(chat => {
      if (chat.element) {
        // The element is the <a> tag - hide it directly or its immediate wrapper
        // Be careful not to hide a parent that contains other chats
        chat.element.classList.add('bulk-archive-hiding');
        console.log(`[Bulk Archive] Hiding chat element:`, chat.element);
      }
    });

    // Find the "Archived chats" project ID
    const projectId = await findArchivedProjectId();
    
    if (!projectId) {
      console.error('[Bulk Archive] Could not find "Archived chats" project');
      alert('Could not find the "Archived chats" project. Make sure it exists.');
      
      // Unhide the chats
      chatsToArchive.forEach(chat => {
        if (chat.element) {
          chat.element.classList.remove('bulk-archive-hiding');
        }
      });
      
      isProcessing = false;
      archiveButton.disabled = false;
      return;
    }

    // Move each chat to the archived project
    let successCount = 0;
    for (const chat of chatsToArchive) {
      try {
        const success = await moveConversationToProject(chat.id, projectId);
        if (success) {
          successCount++;
        }
      } catch (error) {
        console.error(`[Bulk Archive] Failed to archive chat ${chat.id}:`, error);
      }
    }

    console.log(`[Bulk Archive] Successfully archived ${successCount}/${chatsToArchive.length} chats`);

    // Clear selection
    selectedChats.clear();
    updateCounter();

    isProcessing = false;
    archiveButton.disabled = false;
  }

  // Extract just the gizmo_id (g-p-{uuid}) from a full project slug
  // e.g., "g-p-69475c69c54081919d48b6c680ddddf5-archived-chats" -> "g-p-69475c69c54081919d48b6c680ddddf5"
  function extractGizmoId(fullSlug) {
    // Pattern: g-p-{32 hex chars} followed by optional -slug-name
    const match = fullSlug.match(/(g-p-[a-f0-9]{32})/i);
    if (match) {
      return match[1];
    }
    return fullSlug; // Return as-is if pattern doesn't match
  }

  // Find the "Archived chats" project ID from the sidebar
  async function findArchivedProjectId() {
    console.log('[Bulk Archive] Searching for "Archived chats" project in sidebar...');
    
    // Method 1: Look for project links in the sidebar
    const allLinks = document.querySelectorAll('a[href*="/g/"]');
    console.log(`[Bulk Archive] Found ${allLinks.length} project links`);
    
    for (const link of allLinks) {
      const href = link.getAttribute('href') || '';
      const textContent = link.textContent || '';
      
      // Check if this link contains "Archived chats" text anywhere in it or its children
      const hasArchivedText = textContent.toLowerCase().includes('archived chats') ||
                              link.querySelector('[dir="auto"]')?.textContent?.toLowerCase().includes('archived chats');
      
      console.log(`[Bulk Archive] Checking link: "${textContent.substring(0, 50)}" href: ${href}`);
      
      if (hasArchivedText || href.toLowerCase().includes('archived-chats')) {
        const match = href.match(/\/g\/([^\/\?]+)/);
        if (match) {
          const gizmoId = extractGizmoId(match[1]);
          console.log(`[Bulk Archive] Found project ID: ${gizmoId} (from ${match[1]})`);
          return gizmoId;
        }
      }
    }
    
    // Method 2: Look for any element with "Archived chats" text and find parent link
    const allElements = document.querySelectorAll('span, div');
    for (const el of allElements) {
      if (el.textContent.trim() === 'Archived chats' && !el.querySelector('*')) {
        // Found the text, now find the parent link
        const parentLink = el.closest('a[href*="/g/"]');
        if (parentLink) {
          const href = parentLink.getAttribute('href');
          const match = href.match(/\/g\/([^\/\?]+)/);
          if (match) {
            const gizmoId = extractGizmoId(match[1]);
            console.log(`[Bulk Archive] Found project ID via text search: ${gizmoId}`);
            return gizmoId;
          }
        }
      }
    }
    
    // Method 3: Check if we're currently on the Archived chats project page
    const currentUrl = window.location.href;
    if (currentUrl.includes('archived-chats')) {
      const match = currentUrl.match(/\/g\/([^\/\?]+)/);
      if (match) {
        const gizmoId = extractGizmoId(match[1]);
        console.log(`[Bulk Archive] Found project ID from current URL: ${gizmoId}`);
        return gizmoId;
      }
    }
    
    console.log('[Bulk Archive] Could not find "Archived chats" project');
    return null;
  }

  // Move a conversation to a project
  async function moveConversationToProject(conversationId, projectId) {
    console.log(`[Bulk Archive] Moving conversation ${conversationId} to project ${projectId}`);
    
    // Get access token first
    const token = await getAccessToken();
    if (!token) {
      console.error('[Bulk Archive] No access token available');
      return false;
    }
    
    try {
      const url = `https://chatgpt.com/backend-api/conversation/${conversationId}`;
      console.log(`[Bulk Archive] PATCH ${url} with gizmo_id: ${projectId}`);
      
      const response = await fetch(url, {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ gizmo_id: projectId })
      });

      console.log(`[Bulk Archive] Response status: ${response.status}`);
      
      if (response.ok) {
        const data = await response.json().catch(() => ({}));
        console.log('[Bulk Archive] Success:', data);
        return true;
      } else {
        const errorText = await response.text().catch(() => '');
        console.log(`[Bulk Archive] Failed: ${errorText}`);
        return false;
      }
    } catch (error) {
      console.error(`[Bulk Archive] Error moving conversation:`, error);
      return false;
    }
  }

  // Observe sidebar changes to re-add checkboxes when new chats appear
  function observeSidebarChanges() {
    const sidebar = document.querySelector('nav') || document.querySelector('[class*="sidebar"]');
    
    if (!sidebar) {
      console.log('[Bulk Archive] Sidebar not found for observer');
      return;
    }

    const observer = new MutationObserver((mutations) => {
      // Debounce the updates
      clearTimeout(observer.timeout);
      observer.timeout = setTimeout(() => {
        addArchiveButtonToHeader();
        addCheckboxesToChats();
      }, 100);
    });

    observer.observe(sidebar, {
      childList: true,
      subtree: true
    });

    console.log('[Bulk Archive] Sidebar observer started');
  }

  // Start the extension
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();

