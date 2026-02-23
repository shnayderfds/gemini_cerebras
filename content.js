if (window._geminiAgentLoaded) { /* already loaded */ } else { window._geminiAgentLoaded = true;
// content.js

// 1. Text Selection Listener
document.addEventListener('mouseup', (e) => {
  const selection = window.getSelection();
  const text = selection.toString().trim();

  if (text.length > 0) {
    showTranslateIcon(e.pageX, e.pageY, text);
  } else {
    hideTranslateIcon();
  }
});

document.addEventListener('mousedown', (e) => {
  // Hide icon if clicking elsewhere (but not on the icon itself)
  if (e.target.id !== 'gemini-translate-icon' && !e.target.closest('#gemini-translate-tooltip')) {
    hideTranslateIcon();
    hideTooltip();
  }
});


// 2. UI Elements
let iconElement = null;
let tooltipElement = null;

function createIcon() {
  const btn = document.createElement('div');
  btn.id = 'gemini-translate-icon';
  btn.innerHTML = '🌐'; // Simple icon
  Object.assign(btn.style, {
    position: 'absolute',
    zIndex: '999999',
    width: '32px',
    height: '32px',
    background: '#0f172a',
    color: '#38bdf8',
    borderRadius: '50%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer',
    boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
    border: '1px solid rgba(56, 189, 248, 0.3)',
    fontSize: '16px',
    transition: 'transform 0.2s, opacity 0.2s',
    opacity: '0',
    pointerEvents: 'none'
  });

  // Icon hover effect
  btn.onmouseenter = () => btn.style.transform = 'scale(1.1)';
  btn.onmouseleave = () => btn.style.transform = 'scale(1)';

  document.body.appendChild(btn);
  iconElement = btn;
  return btn;
}

function showTranslateIcon(x, y, text) {
  if (!iconElement) createIcon();

  // Position slightly above selection end
  iconElement.style.left = `${x + 10}px`;
  iconElement.style.top = `${y - 40}px`;
  iconElement.style.display = 'flex';

  // Animation
  requestAnimationFrame(() => {
    iconElement.style.opacity = '1';
    iconElement.style.pointerEvents = 'auto';
  });

  // Cleanup old listener
  iconElement.onclick = (e) => {
    e.stopPropagation(); // prevent selection clearing
    performTranslation(text, x, y);
  };
}

function hideTranslateIcon() {
  if (iconElement) {
    iconElement.style.opacity = '0';
    iconElement.style.pointerEvents = 'none';
  }
}

// 3. Translation Logic
async function performTranslation(text, x, y) {
  // Input validation
  if (!text || typeof text !== 'string' || text.trim().length === 0) {
    showTooltip(x, y, "Error: No text to translate", false, true);
    return;
  }
  
  // Limit text length to prevent overwhelming the API
  const maxLength = 5000;
  const trimmedText = text.length > maxLength ? text.substring(0, maxLength) + '...' : text;
  
  showTooltip(x, y, "Translating...", true);

  try {
    const response = await chrome.runtime.sendMessage({
      action: "translateText",
      text: trimmedText
    });

    if (response && response.success) {
      showTooltip(x, y, response.translation, false);
    } else {
      showTooltip(x, y, "Error: " + (response?.error || "Unknown error occurred"), false, true);
    }
  } catch (err) {
    console.error('Translation error:', err);
    showTooltip(x, y, "Error: " + err.message, false, true);
  }
}

function showTooltip(x, y, content, isLoading, isError = false) {
  if (!tooltipElement) {
    tooltipElement = document.createElement('div');
    tooltipElement.id = 'gemini-translate-tooltip';
    Object.assign(tooltipElement.style, {
      position: 'absolute',
      zIndex: '999999',
      maxWidth: '300px',
      background: 'rgba(15, 23, 42, 0.95)',
      backdropFilter: 'blur(10px)',
      color: '#e2e8f0',
      padding: '12px 16px',
      borderRadius: '12px',
      boxShadow: '0 8px 32px rgba(0,0,0,0.4)',
      border: '1px solid rgba(255,255,255,0.1)',
      fontFamily: 'sans-serif',
      fontSize: '14px',
      lineHeight: '1.5',
      pointerEvents: 'auto',
      transition: 'opacity 0.2s'
    });
    document.body.appendChild(tooltipElement);
  }

  tooltipElement.style.left = `${x}px`;
  tooltipElement.style.top = `${y + 20}px`;
  tooltipElement.style.display = 'block';

  if (isError) tooltipElement.style.color = '#ef4444';
  else tooltipElement.style.color = '#e2e8f0';

  if (isLoading) {
    tooltipElement.innerHTML = `<span style="display:inline-block; animation: pulse 1s infinite">Thinking...</span>`;
  } else {
    // Simple RTL check
    const dir = /[\u0600-\u06FF]/.test(content) ? 'rtl' : 'ltr';
    tooltipElement.style.direction = dir;
    tooltipElement.innerText = content;
  }
}

function hideTooltip() {
  if (tooltipElement) {
    tooltipElement.style.display = 'none';
  }
}

// 4. Message Listeners
let activeOverlayElements = [];

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "showOverlays") {
    showInteractiveOverlays().then(res => sendResponse(res));
    return true; // async
  }
  if (request.action === "getMapAndHide") {
    const data = getInteractiveContent();
    removeOverlays();
    sendResponse(data);
    return true;
  }
  if (request.action === "getPageContent") {
    sendResponse(getInteractiveContent());
    return true;
  }
  if (request.action === "getLightContent") {
    activeOverlayElements = [];
    const els = smartScanElements();
    els.forEach((el, i) => el.setAttribute('data-gemini-id', String(i + 1)));
    activeOverlayElements = els;
    const data = getInteractiveContent();
    sendResponse(data);
    return true;
  }
  if (request.action === "executeAction") {
    executePageAction(request.data).then(res => sendResponse(res));
    return true;
  }
  if (request.action === "executeActionAtCoordinates") {
    executeActionAtCoordinates(request.data).then(res => sendResponse(res));
    return true;
  }
  if (request.action === "performYouTubeSearch") {
    performYouTubeSearch(request.query).then(res => sendResponse(res));
    return true;
  }
});

// --- Smart Element Scanner ---
function smartScanElements() {
  try {
    const selector = 'input, textarea, select, button, a, [role="button"], [role="combobox"], [role="menuitem"], [role="tab"], [role="option"], [contenteditable], [onclick], [tabindex="0"], [aria-label]';
    const allEls = Array.from(document.querySelectorAll(selector));

    const isVisible = (el) => {
      if (!el) return false;
      try {
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
        if (el.offsetParent === null && style.position !== 'fixed') return false;
        const rect = el.getBoundingClientRect();
        if (!rect || rect.width < 5 || rect.height < 5) return false;
        if (rect.right < 0 || rect.left > window.innerWidth) return false;
        if (rect.bottom < -100 || rect.top > window.innerHeight + 500) return false;
        return true;
      } catch (e) {
        console.warn('Error checking element visibility:', e);
        return false;
      }
    };

  const isRedundant = (el, selected) => {
    for (const other of selected) {
      if (other.contains(el) && other !== el) {
        const otherTag = other.tagName.toLowerCase();
        if (otherTag === 'a' || otherTag === 'button' || other.getAttribute('role') === 'button') return true;
      }
      if (el.contains(other) && el !== other) {
        const elTag = el.tagName.toLowerCase();
        if (elTag !== 'button' && elTag !== 'input' && elTag !== 'textarea' && elTag !== 'select') return true;
      }
    }
    return false;
  };

  const getPriority = (el) => {
    const tag = el.tagName.toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return 0;
    if (tag === 'button' || el.getAttribute('role') === 'button') return 1;
    const ariaLabel = el.getAttribute('aria-label') || '';
    if (ariaLabel && (tag === 'button' || tag === 'div' || tag === 'span' || el.getAttribute('role'))) return 1;
    if (tag === 'a' && el.getAttribute('aria-label')) return 2;
    if (tag === 'a') return 3;
    if (el.getAttribute('role') === 'menuitem' || el.getAttribute('role') === 'tab') return 2;
    return 4;
  };

  let visible = allEls.filter(isVisible);

  visible.sort((a, b) => getPriority(a) - getPriority(b));

  const selected = [];
  const seenLabels = new Set();
  const MAX = 150;

  for (const el of visible) {
    if (selected.length >= MAX) break;
    if (isRedundant(el, selected)) continue;

    const tag = el.tagName.toLowerCase();
    const ariaLabel = (el.getAttribute('aria-label') || '').trim();
    const text = (el.textContent || '').trim().substring(0, 60);
    const dedupKey = `${tag}:${ariaLabel || text}`;
    if (dedupKey.length > 2 && seenLabels.has(dedupKey)) continue;
    if (dedupKey.length > 2) seenLabels.add(dedupKey);

    selected.push(el);
  }

  return selected;
  } catch (e) {
    console.warn('Error scanning elements:', e);
    return [];
  }
}

// --- Interactive Overlays (Set-of-Marks / SoM) ---
async function showInteractiveOverlays() {
  removeOverlays(); // clear existing

  // Scan for interactive elements - expanded selector for better coverage
  const selector = 'input, textarea, select, button, a, [role="button"], [role="combobox"], [role="menuitem"], [role="tab"], [role="option"], [contenteditable], li, [role="listitem"], [onclick], [data-action], svg[role="img"], img[onclick], .clickable, [tabindex="0"], [role="toolbar"] button, [role="menu"] [role="menuitem"]';
  let inputs = Array.from(document.querySelectorAll(selector));

  // Try to get elements from iframes (same-origin only)
  try {
    const iframes = document.querySelectorAll('iframe');
    iframes.forEach(iframe => {
      try {
        const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
        if (iframeDoc) {
          const iframeElements = Array.from(iframeDoc.querySelectorAll(selector));
          inputs = inputs.concat(iframeElements);
        }
      } catch (e) {
        // Cross-origin iframe - can't access
      }
    });
  } catch (e) {
    // Ignore iframe access errors
  }

  let validElements = [];
  let zIndexStart = 10000;

  // Create overlay container with Shadow DOM for style isolation
  const overlayHost = document.createElement('div');
  overlayHost.id = 'gemini-overlay-container';
  Object.assign(overlayHost.style, {
    position: 'absolute',
    top: '0',
    left: '0',
    width: '100%',
    height: '100%',
    pointerEvents: 'none',
    zIndex: '2147483647'
  });
  
  const shadowRoot = overlayHost.attachShadow({ mode: 'open' });
  
  // Inject styles into shadow DOM
  const styleSheet = document.createElement('style');
  styleSheet.textContent = `
    .gemini-overlay-box {
      position: absolute;
      border-radius: 3px;
      pointer-events: none;
    }
    .gemini-overlay-label {
      position: absolute;
      color: white;
      border: 1px solid white;
      border-radius: 3px;
      font-size: 12px;
      font-weight: bold;
      padding: 2px 5px;
      box-shadow: 0 2px 4px rgba(0,0,0,0.4);
      font-family: Arial, sans-serif;
      min-width: 18px;
      text-align: center;
    }
  `;
  shadowRoot.appendChild(styleSheet);
  
  // Inner container for overlays inside shadow DOM
  const overlayContainer = document.createElement('div');
  overlayContainer.id = 'gemini-overlay-inner';
  Object.assign(overlayContainer.style, {
    position: 'absolute',
    top: '0',
    left: '0',
    width: '100%',
    height: '100%',
    pointerEvents: 'none'
  });
  shadowRoot.appendChild(overlayContainer);
  
  document.body.appendChild(overlayHost);

  // Color palette for visual distinction
  const colors = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899'];

  inputs.forEach((el, index) => {
    // Filter invisible or tiny elements
    if (el.offsetParent === null) return;
    const rect = el.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;

    // Check if element is in viewport
    if (rect.bottom < 0 || rect.top > window.innerHeight) return;
    if (rect.right < 0 || rect.left > window.innerWidth) return;

    // Filter out clutter links
    if (el.tagName.toLowerCase() === 'a') {
      const text = el.innerText.trim();
      if (text.length < 2 && !el.getAttribute('aria-label') && !el.querySelector('img') && !el.querySelector('svg')) return;
    }

    if (validElements.length > 100) return; // Limit for performance

    const visualNum = validElements.length + 1;
    el.setAttribute('data-gemini-id', String(visualNum));

    const color = colors[validElements.length % colors.length];

    // Create bounding box around element
    const box = document.createElement('div');
    box.className = 'gemini-overlay-box';
    Object.assign(box.style, {
      border: `2px solid ${color}`,
      left: `${rect.left + window.scrollX}px`,
      top: `${rect.top + window.scrollY}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
      zIndex: zIndexStart + index
    });

    // Create numbered label (positioned at top-left of bounding box)
    const label = document.createElement('div');
    label.className = 'gemini-overlay-label';
    label.innerText = visualNum;
    Object.assign(label.style, {
      background: color,
      left: `${rect.left + window.scrollX - 2}px`,
      top: `${rect.top + window.scrollY - 20}px`,
      zIndex: zIndexStart + index + 1
    });

    overlayContainer.appendChild(box);
    overlayContainer.appendChild(label);
    validElements.push(el);
  });

  activeOverlayElements = validElements;

  // Wait for render
  await new Promise(r => requestAnimationFrame(r));
  await new Promise(r => setTimeout(r, 100)); // Extra time for paint

  return { success: true, count: validElements.length };
}

function removeOverlays() {
  const container = document.getElementById('gemini-overlay-container');
  if (container) container.remove();
}

// --- Content Extraction ---
function getInteractiveContent() {
  const pageTitle = document.title.substring(0, 100);

  // Extract only <p>, <h1>-<h6>, <li>, <td>, <th>, <blockquote>, <figcaption> text
  const textSelectors = 'p, h1, h2, h3, h4, h5, h6, li, td, th, blockquote, figcaption, article, section > span';
  const textElements = Array.from(document.querySelectorAll(textSelectors));
  const seen = new Set();
  let paragraphs = [];

  textElements.forEach(el => {
    const text = el.innerText?.trim();
    if (!text || text.length < 5) return;
    if (seen.has(text)) return;
    seen.add(text);

    const tag = el.tagName.toLowerCase();
    if (tag.match(/^h[1-6]$/)) {
      paragraphs.push(`\n## ${text}`);
    } else {
      paragraphs.push(text);
    }
  });

  const mainText = paragraphs.join('\n').substring(0, 15000);

  // Build interactive elements list (for agentic mode)
  let inputs = activeOverlayElements;
  if (!inputs || inputs.length === 0) {
    inputs = smartScanElements();
    inputs.forEach((el, i) => el.setAttribute('data-gemini-id', String(i + 1)));
  }

  let elementList = [];
  inputs.forEach((el, index) => {
    const id = el.getAttribute('data-gemini-id') || String(index + 1);
    const tag = el.tagName.toLowerCase();

    // Get visible text — try multiple sources, prioritize short direct text
    let label = '';
    const directText = el.textContent?.trim().replace(/\s+/g, ' ') || '';
    const ariaLabel = el.getAttribute('aria-label') || '';
    const title = el.title || '';
    const placeholder = el.getAttribute('placeholder') || '';

    if (ariaLabel) {
      label = ariaLabel;
    } else if (directText.length > 0 && directText.length <= 60) {
      label = directText;
    } else if (directText.length > 60) {
      label = directText.substring(0, 60) + '...';
    } else if (title) {
      label = title;
    } else if (placeholder) {
      label = placeholder;
    }
    label = label.substring(0, 60);

    let type = tag;
    if (tag === 'input') type = el.type || 'text';
    if (tag === 'a') type = 'link';
    if (el.getAttribute('role')) type = el.getAttribute('role');

    let val = '';
    if (tag === 'input' || tag === 'textarea') {
      val = (el.value || '').substring(0, 25);
    }

    // Build descriptive line
    let line = `[${id}] ${type}`;
    if (label) line += ` "${label}"`;
    if (val) line += ` val="${val}"`;
    if (tag === 'a' && el.href) {
      const shortHref = el.href.length > 60 ? el.href.substring(0, 60) + '...' : el.href;
      line += ` href="${shortHref}"`;
    }
    elementList.push(line);
  });

  const output = `Page: ${pageTitle}
URL: ${window.location.href}

PAGE CONTENT:
${mainText}

Interactive Elements (${elementList.length}):
${elementList.join('\n')}`;

  return {
    content: mainText,
    interactiveMap: elementList.join('\n'),
    fullContent: output,
    title: pageTitle,
    url: window.location.href
  };
}

function setNativeInputValue(input, value) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
  if (setter) {
    setter.call(input, value);
  } else {
    input.value = value;
  }
}

function findVisibleYouTubeSearchInput() {
  const selectors = [
    'ytd-searchbox input#search',
    'form#search-form input#search',
    'input[name="search_query"]',
    'input#search'
  ];
  for (const selector of selectors) {
    const candidates = Array.from(document.querySelectorAll(selector));
    for (const input of candidates) {
      const rect = input.getBoundingClientRect();
      const style = getComputedStyle(input);
      if (rect.width > 20 && rect.height > 12 && style.visibility !== 'hidden' && style.display !== 'none') {
        return input;
      }
    }
  }
  return null;
}

async function performYouTubeSearch(query) {
  try {
    const host = window.location.hostname.toLowerCase();
    if (!host.includes('youtube.com') && !host.includes('youtu.be')) {
      return { success: false, error: 'Not on YouTube' };
    }

    if (!query || !query.trim()) {
      return { success: false, error: 'Empty query' };
    }

    let input = findVisibleYouTubeSearchInput();

    // Mobile/compact layouts may hide the input behind a search icon.
    if (!input) {
      const openBtn = document.querySelector('button[aria-label="Search"], ytd-masthead button[title="Search"]');
      if (openBtn) {
        openBtn.click();
        await new Promise(r => setTimeout(r, 250));
        input = findVisibleYouTubeSearchInput();
      }
    }

    if (!input) {
      return { success: false, error: 'YouTube search input not found' };
    }

    input.scrollIntoView({ behavior: 'auto', block: 'center' });
    input.focus();
    input.select?.();
    setNativeInputValue(input, query.trim());
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    input.dispatchEvent(new Event('change', { bubbles: true, composed: true }));

    const form = input.closest('form');
    if (form) {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      if (typeof form.submit === 'function') form.submit();
    } else {
      const searchBtn = document.querySelector('#search-icon-legacy, button[aria-label="Search"]');
      if (searchBtn) {
        searchBtn.click();
      } else {
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
        input.dispatchEvent(new KeyboardEvent('keypress', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
        input.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
      }
    }

    return { success: true, message: `Searched YouTube for "${query.trim()}"` };
  } catch (e) {
    return { success: false, error: e.message };
  }
}

// --- Action Execution ---
async function executePageAction(command) {
  const { action, targetId, value } = command;

  // === ACTIONS THAT DON'T REQUIRE AN ELEMENT ===
  if (action === 'scroll' || action === 'page_down' || action === 'page_up') {
    const direction = value || (action === 'page_up' ? 'up' : 'down');
    if (direction === 'down') {
      window.scrollBy({ top: window.innerHeight * 0.7, behavior: 'smooth' });
    } else if (direction === 'up') {
      window.scrollBy({ top: -window.innerHeight * 0.7, behavior: 'smooth' });
    }
    return { success: true, message: `Scrolled ${direction}` };
  }

  if (action === 'get_url') {
    return { success: true, url: window.location.href };
  }

  if (action === 'navigate') {
    const url = value || command.url;
    if (url) {
      window.location.href = url;
      return { success: true, message: `Navigating to ${url}` };
    }
    return { success: false, error: 'No URL provided for navigation' };
  }

  if (action === 'go_back') {
    window.history.back();
    return { success: true, message: 'Navigated back' };
  }

  if (action === 'done') {
    return { success: true, done: true, message: value };
  }

  if (action === 'ask_user' || action === 'respond' || action === 'wait') {
    // These are meta-actions that don't touch the DOM
    return { success: true, message: value || 'Action acknowledged' };
  }

  // === ACTIONS THAT REQUIRE AN ELEMENT ===
  // Check if targetId is valid
  if (!targetId || targetId === 'undefined' || targetId === undefined) {
    return { success: false, error: `Action '${action}' requires a valid element ID, but got: ${targetId}` };
  }

  const el = document.querySelector(`[data-gemini-id="${targetId}"]`);

  if (!el) return { success: false, error: `Element #${targetId} not found on page` };

  // Scroll into view
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  await new Promise(r => setTimeout(r, 300)); // wait for scroll

  try {
    if (action === 'type') {
      if (el.tagName.toLowerCase() === 'input' || el.tagName.toLowerCase() === 'textarea') {
        el.focus();
        el.value = value;
        // Dispatch events to trigger framework listeners (React, etc)
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        el.blur();
      } else if (el.isContentEditable) {
        el.focus();
        el.innerText = value; // simple replace
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }
    else if (action === 'click') {
      // More robust click - try multiple methods
      const rect = el.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;

      // Method 1: Focus first (helps with some elements)
      el.focus();

      // Method 2: Dispatch mouse events (more realistic)
      const mouseDownEvent = new MouseEvent('mousedown', {
        bubbles: true, cancelable: true, view: window,
        clientX: centerX, clientY: centerY, button: 0
      });
      const mouseUpEvent = new MouseEvent('mouseup', {
        bubbles: true, cancelable: true, view: window,
        clientX: centerX, clientY: centerY, button: 0
      });
      const clickEvent = new MouseEvent('click', {
        bubbles: true, cancelable: true, view: window,
        clientX: centerX, clientY: centerY, button: 0
      });

      el.dispatchEvent(mouseDownEvent);
      await new Promise(r => setTimeout(r, 50));
      el.dispatchEvent(mouseUpEvent);
      el.dispatchEvent(clickEvent);

      // Method 3: Fallback for links — only force-navigate if URL didn't change
      if (el.tagName.toLowerCase() === 'a' && el.href) {
        const urlBefore = window.location.href;
        await new Promise(r => setTimeout(r, 300));
        if (window.location.href === urlBefore) {
          window.location.href = el.href;
        }
      }
    }
    else if (action === 'clear') {
      if (el.tagName.toLowerCase() === 'input' || el.tagName.toLowerCase() === 'textarea') {
        el.value = '';
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }
    else if (action === 'hover') {
      el.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true, cancelable: true }));
      el.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, cancelable: true }));
    }
    else if (action === 'rightclick') {
      el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }));
    }
    else if (action === 'submit') {
      // Press Enter on an input field
      el.focus();
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
      el.dispatchEvent(new KeyboardEvent('keypress', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
      el.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
      // Also try form submit
      const form = el.closest('form');
      if (form) form.submit();
    }
    else if (action === 'scroll') {
      if (value === 'down') {
        window.scrollBy({ top: window.innerHeight * 0.7, behavior: 'smooth' });
      } else if (value === 'up') {
        window.scrollBy({ top: -window.innerHeight * 0.7, behavior: 'smooth' });
      }
      return { success: true, message: `Scrolled ${value}` };
    }
    else if (action === 'get_url') {
      return { success: true, url: window.location.href };
    }
    else if (action === 'navigate') {
      window.location.href = value;
      return { success: true, message: `Navigating to ${value}` };
    }
    else if (action === 'done') {
      return { success: true, done: true, message: value };
    }

    return { success: true };
  } catch (e) {
    return { success: false, error: e.message };
  }
}

// --- Coordinate-Based Action Execution ---
async function executeActionAtCoordinates(command) {
  const { action, x, y, value } = command;

  // === ACTIONS THAT DON'T REQUIRE COORDINATES ===
  if (action === 'scroll' || action === 'page_down' || action === 'page_up') {
    const direction = value || (action === 'page_up' ? 'up' : 'down');
    if (direction === 'down') {
      window.scrollBy({ top: window.innerHeight * 0.7, behavior: 'smooth' });
    } else if (direction === 'up') {
      window.scrollBy({ top: -window.innerHeight * 0.7, behavior: 'smooth' });
    }
    return { success: true, message: `Scrolled ${direction}` };
  }

  if (action === 'navigate') {
    const url = value || command.url;
    if (url) {
      window.location.href = url;
      return { success: true, message: `Navigating to ${url}` };
    }
    return { success: false, error: 'No URL provided for navigation' };
  }

  if (action === 'go_back') {
    window.history.back();
    return { success: true, message: 'Navigated back' };
  }

  if (action === 'done') {
    return { success: true, done: true, message: value };
  }

  if (action === 'ask_user' || action === 'respond' || action === 'wait') {
    return { success: true, message: value || 'Action acknowledged' };
  }

  // === COORDINATE-BASED ACTIONS ===
  if (x == null || y == null) {
    return { success: false, error: `Action '${action}' requires coordinates (x, y), but got: x=${x}, y=${y}` };
  }

  // Find the element at the given coordinates
  const el = document.elementFromPoint(x, y);
  if (!el) {
    return { success: false, error: `No element found at coordinates (${x}, ${y})` };
  }

  // Scroll element into view if needed
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  await new Promise(r => setTimeout(r, 300));

  try {
    if (action === 'click') {
      el.focus();

      const mouseDownEvent = new MouseEvent('mousedown', {
        bubbles: true, cancelable: true, view: window,
        clientX: x, clientY: y, button: 0
      });
      const mouseUpEvent = new MouseEvent('mouseup', {
        bubbles: true, cancelable: true, view: window,
        clientX: x, clientY: y, button: 0
      });
      const clickEvent = new MouseEvent('click', {
        bubbles: true, cancelable: true, view: window,
        clientX: x, clientY: y, button: 0
      });

      el.dispatchEvent(mouseDownEvent);
      await new Promise(r => setTimeout(r, 50));
      el.dispatchEvent(mouseUpEvent);
      el.dispatchEvent(clickEvent);

      // Fallback for links
      if (el.tagName.toLowerCase() === 'a' && el.href) {
        const urlBefore = window.location.href;
        await new Promise(r => setTimeout(r, 300));
        if (window.location.href === urlBefore) {
          window.location.href = el.href;
        }
      }
    }
    else if (action === 'type') {
      // Find the closest input/textarea/contenteditable
      let inputEl = el;
      if (el.tagName.toLowerCase() !== 'input' && el.tagName.toLowerCase() !== 'textarea' && !el.isContentEditable) {
        inputEl = el.querySelector('input, textarea, [contenteditable]') || el.closest('input, textarea, [contenteditable]') || el;
      }

      if (inputEl.tagName.toLowerCase() === 'input' || inputEl.tagName.toLowerCase() === 'textarea') {
        inputEl.focus();
        inputEl.value = value;
        inputEl.dispatchEvent(new Event('input', { bubbles: true }));
        inputEl.dispatchEvent(new Event('change', { bubbles: true }));
      } else if (inputEl.isContentEditable) {
        inputEl.focus();
        inputEl.innerText = value;
        inputEl.dispatchEvent(new Event('input', { bubbles: true }));
      } else {
        // Click first, then try typing
        el.click();
        await new Promise(r => setTimeout(r, 200));
        const activeEl = document.activeElement;
        if (activeEl && (activeEl.tagName.toLowerCase() === 'input' || activeEl.tagName.toLowerCase() === 'textarea')) {
          activeEl.value = value;
          activeEl.dispatchEvent(new Event('input', { bubbles: true }));
          activeEl.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }
    }
    else if (action === 'submit') {
      let inputEl = el;
      if (el.tagName.toLowerCase() !== 'input' && el.tagName.toLowerCase() !== 'textarea') {
        inputEl = el.querySelector('input, textarea') || el.closest('input, textarea') || el;
      }
      inputEl.focus();
      inputEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
      inputEl.dispatchEvent(new KeyboardEvent('keypress', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
      inputEl.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
      const form = inputEl.closest('form');
      if (form) form.submit();
    }

    return { success: true, message: `${action} at (${x}, ${y}) successful` };
  } catch (e) {
    return { success: false, error: e.message };
  }
}
}
