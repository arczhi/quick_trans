// QuickTrans - Shared Translation UI Module
// Used by both content.js (web pages) and viewer.js (PDF viewer)

const QuickTrans = (() => {
  let currentPopup = null;
  let currentWord = null;
  let removeHandler = null;

  /**
   * Show a loading popup near the cursor
   */
  function showLoading(x, y, word) {
    remove();
    currentWord = word;

    const popup = document.createElement('div');
    popup.id = 'qt-popup';
    popup.className = 'qt-popup qt-loading';
    popup.innerHTML = `
      <div class="qt-header">
        <span class="qt-word">${escapeHtml(word)}</span>
        <span class="qt-spinner"></span>
      </div>
      <div class="qt-body">
        <span class="qt-loading-text">翻译中...</span>
      </div>
    `;

    document.body.appendChild(popup);
    currentPopup = popup;
    positionPopup(popup, x, y);
    attachDismiss(popup);
  }

  /**
   * Show translation result
   */
  function showTranslation(x, y, word, translation) {
    remove();
    currentWord = word;

    const popup = document.createElement('div');
    popup.id = 'qt-popup';
    popup.className = 'qt-popup';
    popup.innerHTML = `
      <div class="qt-header">
        <span class="qt-word">${escapeHtml(word)}</span>
      </div>
      <div class="qt-divider"></div>
      <div class="qt-body">
        <div class="qt-translation">${escapeHtml(translation)}</div>
      </div>
    `;

    document.body.appendChild(popup);
    currentPopup = popup;
    positionPopup(popup, x, y);
    attachDismiss(popup);
  }

  /**
   * Show error message
   */
  function showError(x, y, word, errorMsg) {
    remove();

    const popup = document.createElement('div');
    popup.id = 'qt-popup';
    popup.className = 'qt-popup qt-error';
    popup.innerHTML = `
      <div class="qt-header">
        <span class="qt-word">${escapeHtml(word)}</span>
      </div>
      <div class="qt-divider"></div>
      <div class="qt-body">
        <div class="qt-error-text">${escapeHtml(errorMsg)}</div>
      </div>
    `;

    document.body.appendChild(popup);
    currentPopup = popup;
    positionPopup(popup, x, y);
    attachDismiss(popup);
  }

  /**
   * Remove the current popup
   */
  function remove() {
    if (currentPopup) {
      currentPopup.remove();
      currentPopup = null;
    }
    if (removeHandler) {
      document.removeEventListener('mousemove', removeHandler);
      removeHandler = null;
    }
    currentWord = null;
  }

  /**
   * Position popup near cursor, keeping it within viewport
   */
  function positionPopup(popup, x, y) {
    // First render to get dimensions
    popup.style.left = '-9999px';
    popup.style.top = '-9999px';

    requestAnimationFrame(() => {
      const rect = popup.getBoundingClientRect();
      const padding = 12;

      let left = x + padding;
      let top = y - rect.height - padding;

      // Keep within viewport
      if (left + rect.width > window.innerWidth - padding) {
        left = x - rect.width - padding;
      }
      if (left < padding) {
        left = padding;
      }
      if (top < padding) {
        top = y + padding + 5;
      }
      if (top + rect.height > window.innerHeight - padding) {
        top = window.innerHeight - rect.height - padding;
      }

      popup.style.left = left + 'px';
      popup.style.top = top + 'px';
      popup.classList.add('qt-visible');
    });
  }

  /**
   * Auto-dismiss popup when mouse moves away
   */
  function attachDismiss(popup) {
    if (removeHandler) {
      document.removeEventListener('mousemove', removeHandler);
    }

    let lastCheck = 0;
    removeHandler = (e) => {
      const now = Date.now();
      if (now - lastCheck < 50) return; // Throttle
      lastCheck = now;

      const popupEl = document.getElementById('qt-popup');
      if (!popupEl) {
        document.removeEventListener('mousemove', removeHandler);
        removeHandler = null;
        return;
      }

      // Don't dismiss if mouse is on popup
      if (popupEl.contains(e.target)) return;

      const popupRect = popupEl.getBoundingClientRect();
      const dist = distanceToRect(e.clientX, e.clientY, popupRect);

      if (dist > 80) {
        remove();
      }
    };

    setTimeout(() => {
      document.addEventListener('mousemove', removeHandler);
    }, 200);
  }

  /**
   * Calculate distance from point to rectangle
   */
  function distanceToRect(x, y, rect) {
    const dx = Math.max(rect.left - x, 0, x - rect.right);
    const dy = Math.max(rect.top - y, 0, y - rect.bottom);
    return Math.sqrt(dx * dx + dy * dy);
  }

  /**
   * Extract word and context from a mouse position on any text
   */
  function getWordAndContext(x, y) {
    let range = null;

    if (document.caretRangeFromPoint) {
      range = document.caretRangeFromPoint(x, y);
    } else if (document.caretPositionFromPoint) {
      const pos = document.caretPositionFromPoint(x, y);
      if (pos) {
        range = document.createRange();
        range.setStart(pos.offsetNode, pos.offset);
        range.setEnd(pos.offsetNode, pos.offset);
      }
    }

    if (!range || !range.startContainer || range.startContainer.nodeType !== Node.TEXT_NODE) {
      return null;
    }

    const textNode = range.startContainer;
    const offset = range.startOffset;
    const text = textNode.textContent;

    // Extract word at offset
    const before = text.slice(0, offset);
    const after = text.slice(offset);
    const beforeMatch = before.match(/[a-zA-Z\-']+$/);
    const afterMatch = after.match(/^[a-zA-Z\-']*/);

    const wordStart = beforeMatch ? offset - beforeMatch[0].length : offset;
    const wordEnd = offset + (afterMatch ? afterMatch[0].length : 0);
    const word = text.slice(wordStart, wordEnd).replace(/^['-]+|['-]+$/g, '');

    if (!word || word.length < 2 || !/[a-zA-Z]{2,}/.test(word)) {
      return null;
    }

    // Get context: walk up the DOM tree to find meaningful text
    let context = getContextFromNode(textNode);

    return { word, context };
  }

  /**
   * Get surrounding text context from a text node
   */
  function getContextFromNode(textNode) {
    const parentEl = textNode.parentElement;
    if (!parentEl) return textNode.textContent;

    // Try to find a block-level parent for context
    const blockParent = parentEl.closest('p, div, section, article, li, td, h1, h2, h3, h4, h5, h6, figcaption, blockquote')
      || parentEl;

    let context = blockParent.textContent?.trim() || '';

    // If context is too short, go up one more level
    if (context.length < 40 && blockParent.parentElement) {
      context = blockParent.parentElement.textContent?.trim() || context;
    }

    // Clean up whitespace
    context = context.replace(/\s+/g, ' ');

    // Limit context length (keep 500 chars around the word)
    if (context.length > 600) {
      context = context.slice(0, 600);
    }

    return context;
  }

  /**
   * Request translation from background script
   */
  function requestTranslation(word, context, callback) {
    chrome.runtime.sendMessage(
      { type: 'translate', word, context },
      (response) => {
        if (chrome.runtime.lastError) {
          callback({ error: 'Extension error: ' + chrome.runtime.lastError.message });
          return;
        }
        callback(response || { error: '未获取到响应' });
      }
    );
  }

  /**
   * Show selection loading popup near the selection
   */
  function showSelectionLoading(x, y, text) {
    remove();
    currentWord = '__selection__';

    const preview = text.length > 60 ? text.slice(0, 60) + '…' : text;

    const popup = document.createElement('div');
    popup.id = 'qt-popup';
    popup.className = 'qt-popup qt-selection qt-loading';
    popup.innerHTML = `
      <div class="qt-header">
        <span class="qt-word qt-selection-label">选中翻译</span>
        <span class="qt-spinner"></span>
      </div>
      <div class="qt-body">
        <div class="qt-selection-preview">${escapeHtml(preview)}</div>
        <span class="qt-loading-text">翻译中...</span>
      </div>
    `;

    document.body.appendChild(popup);
    currentPopup = popup;
    positionPopup(popup, x, y);
    attachDismiss(popup);
  }

  /**
   * Show selection translation result
   */
  function showSelectionTranslation(x, y, text, translation) {
    remove();
    currentWord = '__selection__';

    const preview = text.length > 60 ? text.slice(0, 60) + '…' : text;

    const popup = document.createElement('div');
    popup.id = 'qt-popup';
    popup.className = 'qt-popup qt-selection';
    popup.innerHTML = `
      <div class="qt-header">
        <span class="qt-word qt-selection-label">选中翻译</span>
      </div>
      <div class="qt-body">
        <div class="qt-selection-preview">${escapeHtml(preview)}</div>
      </div>
      <div class="qt-divider"></div>
      <div class="qt-body">
        <div class="qt-translation">${escapeHtml(translation)}</div>
      </div>
    `;

    document.body.appendChild(popup);
    currentPopup = popup;
    positionPopup(popup, x, y);
    attachDismiss(popup);
  }

  /**
   * Request selection translation from background script
   */
  function requestSelectionTranslation(text, callback) {
    chrome.runtime.sendMessage(
      { type: 'translateSelection', text },
      (response) => {
        if (chrome.runtime.lastError) {
          callback({ error: 'Extension error: ' + chrome.runtime.lastError.message });
          return;
        }
        callback(response || { error: '未获取到响应' });
      }
    );
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  function getCurrentWord() {
    return currentWord;
  }

  function isVisible() {
    return currentPopup !== null;
  }

  return {
    showLoading,
    showTranslation,
    showError,
    showSelectionLoading,
    showSelectionTranslation,
    remove,
    getWordAndContext,
    getContextFromNode,
    requestTranslation,
    requestSelectionTranslation,
    getCurrentWord,
    isVisible
  };
})();
