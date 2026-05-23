// QuickTrans - Popup Settings

document.addEventListener('DOMContentLoaded', () => {
  const apiKeyInput = document.getElementById('apiKey');
  const toggleKeyBtn = document.getElementById('toggleKey');
  const enabledCheckbox = document.getElementById('enabled');
  const autoPdfCheckbox = document.getElementById('autoPdf');
  const hoverDelayInput = document.getElementById('hoverDelay');
  const delayValue = document.getElementById('delayValue');
  const saveBtn = document.getElementById('save');
  const clearCacheBtn = document.getElementById('clearCache');
  const statusEl = document.getElementById('status');

  // Load saved settings
  chrome.storage.sync.get(['apiKey', 'enabled', 'autoPdf', 'hoverDelay'], (result) => {
    if (result.apiKey) apiKeyInput.value = result.apiKey;
    enabledCheckbox.checked = result.enabled !== false;
    autoPdfCheckbox.checked = result.autoPdf !== false;
    hoverDelayInput.value = result.hoverDelay || 500;
    delayValue.textContent = result.hoverDelay || 500;
  });

  // Toggle API key visibility
  toggleKeyBtn.addEventListener('click', () => {
    const isPassword = apiKeyInput.type === 'password';
    apiKeyInput.type = isPassword ? 'text' : 'password';
    toggleKeyBtn.textContent = isPassword ? '🔒' : '👁';
  });

  // Toggle switches auto-save immediately
  enabledCheckbox.addEventListener('change', () => {
    chrome.storage.sync.set({ enabled: enabledCheckbox.checked }, () => {
      showStatus(enabledCheckbox.checked ? '翻译已启用' : '翻译已关闭', 'success');
    });
  });

  autoPdfCheckbox.addEventListener('change', () => {
    chrome.storage.sync.set({ autoPdf: autoPdfCheckbox.checked }, () => {
      showStatus(autoPdfCheckbox.checked ? 'PDF 自动拦截已开启' : 'PDF 自动拦截已关闭', 'success');
    });
  });

  // Update delay display and auto-save
  hoverDelayInput.addEventListener('input', () => {
    delayValue.textContent = hoverDelayInput.value;
  });
  hoverDelayInput.addEventListener('change', () => {
    chrome.storage.sync.set({ hoverDelay: parseInt(hoverDelayInput.value) });
  });

  // Save API Key
  saveBtn.addEventListener('click', () => {
    const apiKey = apiKeyInput.value.trim();

    if (!apiKey) {
      showStatus('请输入 API Key', 'error');
      return;
    }

    chrome.storage.sync.set({ apiKey }, () => {
      showStatus('API Key 已保存 ✓', 'success');
    });
  });

  // Clear cache
  clearCacheBtn.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'clearCache' }, () => {
      showStatus('缓存已清除', 'success');
    });
  });

  // Open current tab in QuickTrans PDF viewer
  const openInViewerBtn = document.getElementById('openInViewer');
  openInViewerBtn.addEventListener('click', () => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0]?.url) {
        const viewerUrl = chrome.runtime.getURL('viewer.html') + '?url=' + encodeURIComponent(tabs[0].url);
        chrome.tabs.update(tabs[0].id, { url: viewerUrl });
        window.close();
      }
    });
  });

  function showStatus(msg, type) {
    statusEl.textContent = msg;
    statusEl.className = 'status-msg ' + type;
    statusEl.style.display = 'block';
    setTimeout(() => {
      statusEl.style.display = 'none';
    }, 2000);
  }
});
