// QuickTrans - Content Script
// Hover detection for regular web pages (non-PDF)

(() => {
  const LOG_PREFIX = '[QuickTrans]';
  let hoverTimer = null;
  let lastWord = null;
  let enabled = true;
  let hoverDelay = 400;
  // Track the last hover position to avoid resetting timer on jitter
  let lastHoverX = 0;
  let lastHoverY = 0;
  // Track the word currently pending (timer running)
  let pendingWord = null;

  console.log(LOG_PREFIX, 'Content script loaded on', location.href);

  // Load settings
  chrome.runtime.sendMessage({ type: 'getSettings' }, (response) => {
    if (chrome.runtime.lastError) {
      console.warn(LOG_PREFIX, 'Failed to load settings:', chrome.runtime.lastError.message);
      return;
    }
    if (response) {
      enabled = response.enabled;
      hoverDelay = response.hoverDelay || 400;
      console.log(LOG_PREFIX, 'Settings loaded, enabled:', enabled, 'delay:', hoverDelay);
    }
  });

  // Listen for settings changes — react immediately
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync') return;
    if ('enabled' in changes) {
      enabled = changes.enabled.newValue;
      console.log(LOG_PREFIX, 'Enabled changed to:', enabled);
      if (!enabled) {
        // Immediately dismiss any visible popup & cancel pending timer
        clearTimeout(hoverTimer);
        hoverTimer = null;
        QuickTrans.remove();
      }
    }
    if ('hoverDelay' in changes) {
      hoverDelay = changes.hoverDelay.newValue || 400;
    }
  });

  // Common English words to skip (no translation needed)
  const SKIP_WORDS = new Set([
    'the', 'a', 'an', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
    'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could',
    'should', 'may', 'might', 'shall', 'can', 'need', 'dare', 'ought',
    'used', 'to', 'of', 'in', 'for', 'on', 'with', 'at', 'by', 'from',
    'as', 'into', 'through', 'during', 'before', 'after', 'above', 'below',
    'between', 'out', 'off', 'over', 'under', 'again', 'further', 'then',
    'once', 'here', 'there', 'when', 'where', 'why', 'how', 'all', 'each',
    'every', 'both', 'few', 'more', 'most', 'other', 'some', 'such', 'no',
    'not', 'only', 'own', 'same', 'so', 'than', 'too', 'very', 'just',
    'because', 'but', 'and', 'or', 'if', 'while', 'although', 'though',
    'that', 'this', 'these', 'those', 'it', 'its', 'he', 'she', 'they',
    'we', 'you', 'me', 'him', 'her', 'us', 'them', 'my', 'your', 'his',
    'our', 'their', 'what', 'which', 'who', 'whom', 'whose',
    'also', 'about', 'up', 'down', 'new', 'now', 'way', 'well',
    'I', 'am', 'get', 'got', 'go', 'went', 'come', 'came', 'see', 'saw',
    'take', 'took', 'give', 'gave', 'make', 'made', 'know', 'knew',
    'think', 'say', 'said', 'tell', 'told', 'find', 'found'
  ]);

  function shouldSkip(word) {
    return SKIP_WORDS.has(word.toLowerCase());
  }

  // Main hover handler — only reset timer if mouse moved significantly (>8px)
  document.addEventListener('mousemove', (e) => {
    if (!enabled) return;

    // Don't trigger on our own popup
    if (e.target.closest('#qt-popup')) return;

    const dx = e.clientX - lastHoverX;
    const dy = e.clientY - lastHoverY;
    const dist = Math.sqrt(dx * dx + dy * dy);

    // If mouse barely moved and we already have a pending timer, keep it
    if (dist < 8 && hoverTimer) return;

    lastHoverX = e.clientX;
    lastHoverY = e.clientY;

    clearTimeout(hoverTimer);
    hoverTimer = setTimeout(() => handleHover(e), hoverDelay);
  });

  function handleHover(e) {
    hoverTimer = null;

    const result = QuickTrans.getWordAndContext(e.clientX, e.clientY);
    if (!result) return;

    const { word, context } = result;

    // Skip common words
    if (shouldSkip(word)) return;

    // Skip if same word is already shown
    if (QuickTrans.getCurrentWord() === word && QuickTrans.isVisible()) return;

    console.log(LOG_PREFIX, 'Translating:', word);

    // Show loading indicator
    QuickTrans.showLoading(e.clientX, e.clientY, word);
    lastWord = word;

    // Request translation
    QuickTrans.requestTranslation(word, context, (response) => {
      // Check if we're still interested in this word
      if (lastWord !== word) return;

      if (response.error) {
        if (response.error === 'disabled') {
          QuickTrans.remove();
          return;
        }
        console.warn(LOG_PREFIX, 'Translation error:', response.error);
        QuickTrans.showError(e.clientX, e.clientY, word, response.error);
      } else {
        console.log(LOG_PREFIX, 'Translation result:', response.translation);
        QuickTrans.showTranslation(e.clientX, e.clientY, word, response.translation);
      }
    });
  }

  // ============ Selection Translation ============

  let selectionPending = null;

  document.addEventListener('mouseup', (e) => {
    if (!enabled) return;
    if (e.target.closest('#qt-popup')) return;

    // Small delay to let browser finalize selection
    setTimeout(() => {
      const sel = window.getSelection();
      const text = sel?.toString().trim();

      // Only trigger for meaningful selections (> 3 chars, contains letters)
      if (!text || text.length < 4 || !/[a-zA-Z]{2,}/.test(text)) return;

      // Skip if it's a single word (already handled by hover)
      if (!/\s/.test(text)) return;

      console.log(LOG_PREFIX, 'Selection translation:', text.slice(0, 60));

      // Position popup near mouse
      QuickTrans.showSelectionLoading(e.clientX, e.clientY, text);
      selectionPending = text;

      QuickTrans.requestSelectionTranslation(text, (response) => {
        if (selectionPending !== text) return;

        if (response.error) {
          if (response.error === 'disabled') {
            QuickTrans.remove();
            return;
          }
          console.warn(LOG_PREFIX, 'Selection error:', response.error);
          QuickTrans.showError(e.clientX, e.clientY, text.slice(0, 30) + '…', response.error);
        } else {
          QuickTrans.showSelectionTranslation(e.clientX, e.clientY, text, response.translation);
        }
      });
    }, 50);
  });

  // Dismiss on scroll
  document.addEventListener('scroll', () => {
    QuickTrans.remove();
  }, { passive: true });

  // Dismiss on Escape
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      QuickTrans.remove();
    }
  });
})();
