// QuickTrans - PDF Viewer with Hover Translation
// Uses pdf.js to render PDFs with a translatable text layer

(() => {
  // ============ State ============
  const LOG_PREFIX = '[QuickTrans Viewer]';
  let pdfDoc = null;
  let currentPage = 1;
  let totalPages = 0;
  let currentScale = 1.5;
  let rendering = false;
  let pageQueue = [];
  let hoverTimer = null;
  let lastWord = null;
  let hoverDelay = 400;
  let enabled = true;
  let lastHoverX = 0;
  let lastHoverY = 0;

  // DOM elements
  const viewerContainer = document.getElementById('viewerContainer');
  const viewer = document.getElementById('viewer');
  const loadingOverlay = document.getElementById('loadingOverlay');
  const errorOverlay = document.getElementById('errorOverlay');
  const errorMsg = document.getElementById('errorMsg');
  const pageInput = document.getElementById('pageInput');
  const pageCount = document.getElementById('pageCount');
  const pageInfo = document.getElementById('pageInfo');
  const zoomLevel = document.getElementById('zoomLevel');

  // ============ Init ============

  async function init() {
    console.log(LOG_PREFIX, 'Initializing viewer...');

    // Load settings
    chrome.runtime.sendMessage({ type: 'getSettings' }, (response) => {
      if (chrome.runtime.lastError) {
        console.warn(LOG_PREFIX, 'Settings error:', chrome.runtime.lastError.message);
        return;
      }
      if (response) {
        enabled = response.enabled;
        hoverDelay = response.hoverDelay || 400;
        console.log(LOG_PREFIX, 'Settings loaded, enabled:', enabled);
      }
    });

    // React immediately to settings changes
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'sync') return;
      if ('enabled' in changes) {
        enabled = changes.enabled.newValue;
        console.log(LOG_PREFIX, 'Enabled changed to:', enabled);
        if (!enabled) {
          clearTimeout(hoverTimer);
          hoverTimer = null;
          QuickTrans.remove();
        }
      }
      if ('hoverDelay' in changes) {
        hoverDelay = changes.hoverDelay.newValue || 400;
      }
    });

    // Get PDF URL from query parameter
    const params = new URLSearchParams(window.location.search);
    const pdfUrl = params.get('url');

    if (!pdfUrl) {
      showError('未指定 PDF 地址');
      return;
    }

    // Update page title
    try {
      const urlObj = new URL(pdfUrl);
      const filename = urlObj.pathname.split('/').pop() || 'PDF';
      document.title = `${decodeURIComponent(filename)} - QuickTrans`;
      pageInfo.textContent = decodeURIComponent(filename);
    } catch {
      pageInfo.textContent = 'PDF';
    }

    await loadPdf(pdfUrl);
  }

  // ============ PDF Loading ============

  async function loadPdf(url) {
    try {
      showLoading(true);
      console.log(LOG_PREFIX, 'Loading pdf.js library...');

      // Use dynamic import for pdf.js ES module
      const pdfjsLib = await import(chrome.runtime.getURL('lib/pdf.min.mjs'));
      console.log(LOG_PREFIX, 'pdf.js loaded, version:', pdfjsLib.version || 'unknown');

      // Set worker source
      pdfjsLib.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('lib/pdf.worker.min.mjs');

      console.log(LOG_PREFIX, 'Fetching PDF from:', url);

      // Load the PDF document
      const loadingTask = pdfjsLib.getDocument({
        url: url,
        cMapUrl: 'https://unpkg.com/pdfjs-dist@4.8.69/cmaps/',
        cMapPacked: true,
      });

      pdfDoc = await loadingTask.promise;
      totalPages = pdfDoc.numPages;
      console.log(LOG_PREFIX, 'PDF loaded, total pages:', totalPages);

      // Update UI
      pageCount.textContent = `/ ${totalPages}`;
      pageInput.max = totalPages;

      showLoading(false);

      // Render all visible pages
      await renderAllPages();
      setupHoverDetection();

    } catch (err) {
      console.error('PDF loading error:', err);
      showError(`加载失败: ${err.message}`);
    }
  }

  // ============ PDF Rendering ============

  async function renderAllPages() {
    viewer.innerHTML = '';

    for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
      const pageContainer = document.createElement('div');
      pageContainer.className = 'page-container';
      pageContainer.dataset.page = pageNum;
      viewer.appendChild(pageContainer);
    }

    // Render visible pages and nearby
    await renderVisiblePages();

    // Listen for scroll to render more pages
    viewerContainer.addEventListener('scroll', debounce(renderVisiblePages, 150), { passive: true });
  }

  async function renderVisiblePages() {
    const containers = document.querySelectorAll('.page-container');
    const containerRect = viewerContainer.getBoundingClientRect();
    const buffer = window.innerHeight; // Render one screen ahead

    for (const container of containers) {
      const rect = container.getBoundingClientRect();
      const isVisible = rect.bottom > containerRect.top - buffer &&
                        rect.top < containerRect.bottom + buffer;

      if (isVisible && !container.dataset.rendered) {
        await renderPage(parseInt(container.dataset.page), container);
      }
    }
  }

  async function renderPage(pageNum, container) {
    if (container.dataset.rendered) return;
    container.dataset.rendered = 'true';

    try {
      const page = await pdfDoc.getPage(pageNum);
      const viewport = page.getViewport({ scale: currentScale });

      // Create canvas
      const canvas = document.createElement('canvas');
      canvas.className = 'page-canvas';
      const ctx = canvas.getContext('2d');

      // Support HiDPI
      const dpr = window.devicePixelRatio || 1;
      canvas.width = viewport.width * dpr;
      canvas.height = viewport.height * dpr;
      canvas.style.width = viewport.width + 'px';
      canvas.style.height = viewport.height + 'px';
      ctx.scale(dpr, dpr);

      container.style.width = viewport.width + 'px';
      container.style.height = viewport.height + 'px';

      container.appendChild(canvas);

      // Render PDF page
      await page.render({
        canvasContext: ctx,
        viewport: viewport
      }).promise;

      // Create text layer
      const textContent = await page.getTextContent();
      const textLayerDiv = document.createElement('div');
      textLayerDiv.className = 'text-layer';
      textLayerDiv.style.width = viewport.width + 'px';
      textLayerDiv.style.height = viewport.height + 'px';

      container.appendChild(textLayerDiv);

      // Render text layer
      renderTextLayer(textContent, textLayerDiv, viewport);

      // Page label
      const pageLabel = document.createElement('div');
      pageLabel.className = 'page-label';
      pageLabel.textContent = `${pageNum} / ${totalPages}`;
      container.appendChild(pageLabel);

    } catch (err) {
      console.error(`Error rendering page ${pageNum}:`, err);
      container.innerHTML = `<div class="page-error">第 ${pageNum} 页渲染失败</div>`;
    }
  }

  function renderTextLayer(textContent, container, viewport) {
    const textItems = textContent.items;
    const styles = textContent.styles;

    for (const item of textItems) {
      if (!item.str) continue;

      const tx = viewport.transform;
      const fontHeight = item.height;

      // Calculate position from the transform matrix
      const [a, b, c, d, e, f] = item.transform;
      // Apply viewport transform
      const x = tx[0] * e + tx[2] * f + tx[4];
      const y = tx[1] * e + tx[3] * f + tx[5];

      const span = document.createElement('span');
      span.textContent = item.str;
      span.className = 'text-layer-span';

      // Position the span
      const fontSize = Math.sqrt(a * a + b * b) * currentScale;
      span.style.fontSize = fontSize + 'px';
      span.style.left = x + 'px';
      span.style.top = (y - fontSize) + 'px';

      // Handle text width
      if (item.width) {
        const scaledWidth = item.width * currentScale;
        span.style.width = scaledWidth + 'px';
        // Scale text to fit the width
        const textWidth = getTextWidth(item.str, fontSize);
        if (textWidth > 0 && scaledWidth > 0) {
          const scaleX = scaledWidth / textWidth;
          span.style.transform = `scaleX(${scaleX})`;
        }
      }

      // Handle font family
      if (item.fontName && styles[item.fontName]) {
        const style = styles[item.fontName];
        if (style.fontFamily) {
          span.style.fontFamily = style.fontFamily;
        }
      }

      container.appendChild(span);
    }
  }

  // Helper to measure text width
  const textMeasureCanvas = document.createElement('canvas');
  const textMeasureCtx = textMeasureCanvas.getContext('2d');

  function getTextWidth(text, fontSize, fontFamily = 'sans-serif') {
    textMeasureCtx.font = `${fontSize}px ${fontFamily}`;
    return textMeasureCtx.measureText(text).width;
  }

  // ============ Hover Detection ============

  function setupHoverDetection() {
    // Common words to skip
    const SKIP_WORDS = new Set([
      'the', 'a', 'an', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
      'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could',
      'should', 'may', 'might', 'shall', 'can', 'need', 'to', 'of', 'in',
      'for', 'on', 'with', 'at', 'by', 'from', 'as', 'into', 'through',
      'during', 'before', 'after', 'above', 'below', 'between', 'out', 'off',
      'over', 'under', 'and', 'but', 'or', 'not', 'no', 'if', 'so', 'than',
      'too', 'very', 'just', 'that', 'this', 'it', 'its', 'he', 'she', 'they',
      'we', 'you', 'me', 'him', 'her', 'us', 'them', 'my', 'your', 'his',
      'our', 'their', 'what', 'which', 'who', 'all', 'each', 'also',
      'I', 'am', 'up', 'about', 'then', 'there', 'here', 'when', 'where',
      'how', 'more', 'some', 'such', 'only', 'other', 'new', 'now'
    ]);

    viewerContainer.addEventListener('mousemove', (e) => {
      if (!enabled) return;
      if (e.target.closest('#qt-popup')) return;

      const dx = e.clientX - lastHoverX;
      const dy = e.clientY - lastHoverY;
      const dist = Math.sqrt(dx * dx + dy * dy);

      // Small mouse jitter — keep existing timer
      if (dist < 8 && hoverTimer) return;

      lastHoverX = e.clientX;
      lastHoverY = e.clientY;

      clearTimeout(hoverTimer);
      hoverTimer = setTimeout(() => {
        handleHover(e, SKIP_WORDS);
      }, hoverDelay);
    });

    // Dismiss on scroll
    viewerContainer.addEventListener('scroll', () => {
      QuickTrans.remove();
    }, { passive: true });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') QuickTrans.remove();
    });

    // ============ Selection Translation ============

    let selectionPending = null;

    viewerContainer.addEventListener('mouseup', (e) => {
      if (!enabled) return;
      if (e.target.closest('#qt-popup')) return;

      setTimeout(() => {
        const sel = window.getSelection();
        const text = sel?.toString().trim();

        if (!text || text.length < 4 || !/[a-zA-Z]{2,}/.test(text)) return;
        if (!/\s/.test(text)) return; // Single word handled by hover

        console.log(LOG_PREFIX, 'Selection translation:', text.slice(0, 60));

        QuickTrans.showSelectionLoading(e.clientX, e.clientY, text);
        selectionPending = text;

        QuickTrans.requestSelectionTranslation(text, (response) => {
          if (selectionPending !== text) return;

          if (response.error) {
            if (response.error === 'disabled') {
              QuickTrans.remove();
              return;
            }
            QuickTrans.showError(e.clientX, e.clientY, text.slice(0, 30) + '\u2026', response.error);
          } else {
            QuickTrans.showSelectionTranslation(e.clientX, e.clientY, text, response.translation);
          }
        });
      }, 50);
    });
  }

  function handleHover(e, skipWords) {
    hoverTimer = null;

    // Try to get word from text layer
    const result = getWordFromTextLayer(e.clientX, e.clientY);
    if (!result) return;

    const { word, context } = result;

    if (skipWords.has(word.toLowerCase())) return;
    if (word.length < 2 || !/[a-zA-Z]{2,}/.test(word)) return;
    if (QuickTrans.getCurrentWord() === word && QuickTrans.isVisible()) return;

    console.log(LOG_PREFIX, 'Translating:', word);
    QuickTrans.showLoading(e.clientX, e.clientY, word);
    lastWord = word;

    QuickTrans.requestTranslation(word, context, (response) => {
      if (lastWord !== word) return;

      if (response.error) {
        if (response.error === 'disabled') {
          QuickTrans.remove();
          return;
        }
        console.warn(LOG_PREFIX, 'Translation error:', response.error);
        QuickTrans.showError(e.clientX, e.clientY, word, response.error);
      } else {
        console.log(LOG_PREFIX, 'Result:', response.translation);
        QuickTrans.showTranslation(e.clientX, e.clientY, word, response.translation);
      }
    });
  }

  function getWordFromTextLayer(x, y) {
    // Use caretRangeFromPoint to find text in the text layer
    const result = QuickTrans.getWordAndContext(x, y);
    if (result) return result;

    // Fallback: find the text-layer-span under cursor
    const el = document.elementFromPoint(x, y);
    if (!el || !el.classList.contains('text-layer-span')) return null;

    const text = el.textContent;
    if (!text) return null;

    // Get local position in the span
    const rect = el.getBoundingClientRect();
    const relX = x - rect.left;
    const charWidth = rect.width / text.length;
    const charIndex = Math.floor(relX / charWidth);

    // Extract word at position
    const before = text.slice(0, charIndex);
    const after = text.slice(charIndex);
    const beforeMatch = before.match(/[a-zA-Z\-']+$/);
    const afterMatch = after.match(/^[a-zA-Z\-']*/);

    const wordStart = beforeMatch ? charIndex - beforeMatch[0].length : charIndex;
    const wordEnd = charIndex + (afterMatch ? afterMatch[0].length : 0);
    const word = text.slice(wordStart, wordEnd).replace(/^['-]+|['-]+$/g, '');

    if (!word) return null;

    // Get context from surrounding spans
    const context = getSurroundingContext(el);
    return { word, context };
  }

  function getSurroundingContext(span) {
    const parent = span.closest('.text-layer');
    if (!parent) return span.textContent;

    const spans = Array.from(parent.querySelectorAll('.text-layer-span'));
    const index = spans.indexOf(span);
    if (index === -1) return span.textContent;

    // Get surrounding spans for context (20 before and after)
    const start = Math.max(0, index - 20);
    const end = Math.min(spans.length - 1, index + 20);

    let context = '';
    for (let i = start; i <= end; i++) {
      context += spans[i].textContent + ' ';
    }

    return context.trim().replace(/\s+/g, ' ').slice(0, 600);
  }

  // ============ Toolbar Controls ============

  document.getElementById('prevPage').addEventListener('click', () => {
    scrollToPage(Math.max(1, currentPage - 1));
  });

  document.getElementById('nextPage').addEventListener('click', () => {
    scrollToPage(Math.min(totalPages, currentPage + 1));
  });

  pageInput.addEventListener('change', () => {
    const num = parseInt(pageInput.value);
    if (num >= 1 && num <= totalPages) {
      scrollToPage(num);
    }
  });

  document.getElementById('zoomIn').addEventListener('click', () => changeZoom(0.25));
  document.getElementById('zoomOut').addEventListener('click', () => changeZoom(-0.25));
  document.getElementById('fitWidth').addEventListener('click', fitWidth);

  document.getElementById('retryBtn')?.addEventListener('click', () => {
    location.reload();
  });

  function scrollToPage(pageNum) {
    const container = document.querySelector(`.page-container[data-page="${pageNum}"]`);
    if (container) {
      container.scrollIntoView({ behavior: 'smooth', block: 'start' });
      currentPage = pageNum;
      pageInput.value = pageNum;
    }
  }

  function changeZoom(delta) {
    currentScale = Math.max(0.5, Math.min(4, currentScale + delta));
    zoomLevel.textContent = Math.round(currentScale / 1.5 * 100) + '%';
    rerenderAll();
  }

  function fitWidth() {
    const containerWidth = viewerContainer.clientWidth - 40; // padding
    // Estimate: assume standard page width ~612pt
    currentScale = containerWidth / 612;
    zoomLevel.textContent = Math.round(currentScale / 1.5 * 100) + '%';
    rerenderAll();
  }

  async function rerenderAll() {
    // Clear rendered flags and re-render
    const containers = document.querySelectorAll('.page-container');
    for (const c of containers) {
      c.innerHTML = '';
      delete c.dataset.rendered;
    }
    await renderVisiblePages();
  }

  // Track current page on scroll
  viewerContainer.addEventListener('scroll', debounce(() => {
    const containers = document.querySelectorAll('.page-container');
    const containerRect = viewerContainer.getBoundingClientRect();

    for (const c of containers) {
      const rect = c.getBoundingClientRect();
      if (rect.top <= containerRect.top + 100 && rect.bottom > containerRect.top + 100) {
        currentPage = parseInt(c.dataset.page);
        pageInput.value = currentPage;
        break;
      }
    }
  }, 100), { passive: true });

  // ============ Keyboard shortcuts ============

  document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;

    switch (e.key) {
      case 'ArrowLeft':
      case 'PageUp':
        e.preventDefault();
        scrollToPage(Math.max(1, currentPage - 1));
        break;
      case 'ArrowRight':
      case 'PageDown':
        e.preventDefault();
        scrollToPage(Math.min(totalPages, currentPage + 1));
        break;
      case '+':
      case '=':
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          changeZoom(0.25);
        }
        break;
      case '-':
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          changeZoom(-0.25);
        }
        break;
    }
  });

  // ============ Utilities ============

  function showLoading(show) {
    loadingOverlay.style.display = show ? 'flex' : 'none';
  }

  function showError(msg) {
    loadingOverlay.style.display = 'none';
    errorOverlay.style.display = 'flex';
    errorMsg.textContent = msg;
  }

  function debounce(fn, delay) {
    let timer;
    return function (...args) {
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(this, args), delay);
    };
  }

  // ============ Start ============

  init();
})();
