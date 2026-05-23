// QuickTrans - Background Service Worker
// Handles DeepSeek API calls and PDF interception

// ============ Translation API ============

const DEEPSEEK_API_URL = 'https://api.deepseek.com/chat/completions';

// Simple in-memory cache (survives until service worker restarts)
const translationCache = new Map();

function getCacheKey(word, context) {
  // Use word + first 100 chars of context as cache key
  return `${word.toLowerCase()}::${context.slice(0, 100)}`;
}

async function translateWord(word, context) {
  const cacheKey = getCacheKey(word, context);
  if (translationCache.has(cacheKey)) {
    return { translation: translationCache.get(cacheKey) };
  }

  const result = await chrome.storage.sync.get(['apiKey', 'enabled']);
  const { apiKey } = result;

  if (!apiKey) {
    return { error: '请先点击插件图标，在设置中配置 DeepSeek API Key' };
  }

  if (result.enabled === false) {
    return { error: 'disabled' };
  }

  try {
    const response = await fetch(DEEPSEEK_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: 'deepseek-v4-flash',
        messages: [
          {
            role: 'system',
            content: `你是一个专业的学术论文阅读助手。用户在阅读英文学术论文时遇到了不认识的单词或短语，需要你根据上下文进行翻译和简要解释。

回答要求：
1. 第一行给出该单词/短语在当前语境中最准确的中文翻译
2. 第二行用一句话简要解释其在此语境中的具体含义（如果翻译已经足够清晰则可省略）
3. 不要输出多余的格式标记、序号或其他内容
4. 保持简洁，总计不超过两行`
          },
          {
            role: 'user',
            content: `单词: "${word}"\n\n上下文: "${context}"`
          }
        ],
        max_tokens: 100,
        temperature: 0.2,
        stream: false
      })
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      const errorMsg = errorData.error?.message || `API 请求失败 (${response.status})`;
      return { error: errorMsg };
    }

    const data = await response.json();
    const translation = data.choices?.[0]?.message?.content?.trim();

    if (!translation) {
      return { error: '未获取到翻译结果' };
    }

    // Cache the result
    translationCache.set(cacheKey, translation);
    // Limit cache size
    if (translationCache.size > 500) {
      const firstKey = translationCache.keys().next().value;
      translationCache.delete(firstKey);
    }

    return { translation };
  } catch (err) {
    return { error: `网络错误: ${err.message}` };
  }
}

// ============ Sentence / Selection Translation ============

async function translateSelection(text) {
  const result = await chrome.storage.sync.get(['apiKey', 'enabled']);
  const { apiKey } = result;

  if (!apiKey) {
    return { error: '请先点击插件图标，在设置中配置 DeepSeek API Key' };
  }
  if (result.enabled === false) {
    return { error: 'disabled' };
  }

  // Cache
  const cacheKey = `sel::${text.slice(0, 200)}`;
  if (translationCache.has(cacheKey)) {
    return { translation: translationCache.get(cacheKey) };
  }

  try {
    const response = await fetch(DEEPSEEK_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: 'deepseek-v4-flash',
        messages: [
          {
            role: 'system',
            content: `你是一个专业的学术论文阅读助手。用户选中了英文学术论文中的一段文本，需要你翻译成中文。

要求：
1. 给出准确、通顺的中文翻译
2. 保持学术风格，术语翻译准确
3. 不要添加任何解释、注释或格式标记，只输出翻译结果`
          },
          {
            role: 'user',
            content: text
          }
        ],
        max_tokens: 1000,
        temperature: 0.2,
        stream: false
      })
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      const errorMsg = errorData.error?.message || `API 请求失败 (${response.status})`;
      return { error: errorMsg };
    }

    const data = await response.json();
    const translation = data.choices?.[0]?.message?.content?.trim();
    if (!translation) return { error: '未获取到翻译结果' };

    translationCache.set(cacheKey, translation);
    if (translationCache.size > 500) {
      const firstKey = translationCache.keys().next().value;
      translationCache.delete(firstKey);
    }
    return { translation };
  } catch (err) {
    return { error: `网络错误: ${err.message}` };
  }
}

// ============ Message Handler ============

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'translate') {
    translateWord(message.word, message.context).then(sendResponse);
    return true; // Keep channel open for async response
  }

  if (message.type === 'translateSelection') {
    translateSelection(message.text).then(sendResponse);
    return true;
  }

  if (message.type === 'getSettings') {
    chrome.storage.sync.get(['apiKey', 'enabled', 'autoPdf', 'hoverDelay'], (result) => {
      sendResponse({
        apiKey: result.apiKey || '',
        enabled: result.enabled !== false, // default true
        autoPdf: result.autoPdf !== false, // default true
        hoverDelay: result.hoverDelay || 500
      });
    });
    return true;
  }

  if (message.type === 'clearCache') {
    translationCache.clear();
    sendResponse({ success: true });
    return true;
  }
});

// ============ PDF Interception ============

// Detect if a URL is likely a PDF
function isPdfUrl(urlStr) {
  try {
    const url = new URL(urlStr);
    const path = url.pathname.toLowerCase();

    // Explicit .pdf extension
    if (path.endsWith('.pdf')) return true;

    // ArXiv PDF links: arxiv.org/pdf/XXXX
    if (url.hostname.includes('arxiv.org') && path.startsWith('/pdf/')) return true;

    // Common patterns for academic PDFs
    if (path.includes('/pdf/') || path.includes('/pdfs/')) return true;

    return false;
  } catch {
    return false;
  }
}

function isOwnViewer(urlStr) {
  return urlStr.startsWith(chrome.runtime.getURL('')) ||
         urlStr.startsWith('chrome://') ||
         urlStr.startsWith('chrome-extension://') ||
         urlStr.startsWith('edge://');
}

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.status !== 'loading' || !tab.url) return;

  try {
    const settings = await chrome.storage.sync.get(['autoPdf']);
    if (settings.autoPdf === false) return;

    if (isPdfUrl(tab.url) && !isOwnViewer(tab.url)) {
      console.log('[QuickTrans BG] Intercepting PDF:', tab.url);
      const viewerUrl = chrome.runtime.getURL('viewer.html') + '?url=' + encodeURIComponent(tab.url);
      chrome.tabs.update(tabId, { url: viewerUrl });
    }
  } catch (e) {
    // Ignore URL parsing errors
  }
});

// Allow clicking the extension icon to open current PDF page in viewer
chrome.action.onClicked?.addListener?.((tab) => {
  // This only fires if there's no popup — we have a popup, so use message instead
});


// ============ Context Menu ============

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus?.create({
    id: 'open-in-quicktrans',
    title: '在 QuickTrans 中打开 PDF',
    contexts: ['link'],
    targetUrlPatterns: ['*://*/*.pdf', '*://*/*.pdf?*', '*://arxiv.org/pdf/*', '*://*/*.PDF']
  });

  chrome.contextMenus?.create({
    id: 'open-page-in-quicktrans',
    title: '用 QuickTrans 阅读器打开当前页面',
    contexts: ['page']
  });

  // Set default settings
  chrome.storage.sync.get(['enabled', 'autoPdf', 'hoverDelay'], (result) => {
    const defaults = {};
    if (result.enabled === undefined) defaults.enabled = true;
    if (result.autoPdf === undefined) defaults.autoPdf = true;
    if (result.hoverDelay === undefined) defaults.hoverDelay = 400;
    if (Object.keys(defaults).length > 0) {
      chrome.storage.sync.set(defaults);
    }
  });
});

chrome.contextMenus?.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'open-in-quicktrans' && info.linkUrl) {
    const viewerUrl = chrome.runtime.getURL('viewer.html') + '?url=' + encodeURIComponent(info.linkUrl);
    chrome.tabs.create({ url: viewerUrl });
  }
  if (info.menuItemId === 'open-page-in-quicktrans' && tab.url) {
    const viewerUrl = chrome.runtime.getURL('viewer.html') + '?url=' + encodeURIComponent(tab.url);
    chrome.tabs.update(tab.id, { url: viewerUrl });
  }
});
