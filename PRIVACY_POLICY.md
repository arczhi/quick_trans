# QuickTrans 隐私政策 / Privacy Policy

**最后更新 / Last Updated: 2026-03-02**

## 中文版

### 概述
QuickTrans（"学术论文悬停翻译"）是一款浏览器扩展，帮助用户在阅读英文 PDF 学术论文时通过悬停单词获取中文翻译。

### 数据收集与使用
本扩展：
- **不收集**任何个人身份信息
- **不追踪**用户的浏览行为
- **不存储**用户浏览的网页内容
- **不使用** Cookie 或任何追踪技术
- **不向第三方出售或分享**任何用户数据

### 本地存储的数据
以下数据仅存储在用户本地浏览器中（通过 Chrome Storage API）：
- 用户配置的 DeepSeek API Key
- 扩展的开关状态和用户偏好设置（如悬停延迟时间）

### 第三方 API 调用
当用户悬停在单词上触发翻译时，扩展会将以下信息发送到 DeepSeek API（https://api.deepseek.com）：
- 被选中的单词或短语
- 该单词周围的上下文文本片段

此数据传输仅用于获取翻译结果，扩展本身不保留或记录这些数据。DeepSeek API 的数据处理受 [DeepSeek 隐私政策](https://www.deepseek.com/privacy) 约束。

### 权限说明
- **storage**：用于保存用户的 API Key 和设置
- **activeTab / tabs**：用于在当前页面上显示翻译结果
- **webNavigation**：用于拦截 PDF 链接并在内置阅读器中打开
- **contextMenus**：用于提供右键菜单功能
- **host_permissions (<all_urls>)**：用于在任意网页上启用翻译功能以及调用 DeepSeek API

### 数据安全
用户的 API Key 通过 Chrome 的 Sync Storage 存储，受浏览器自身的安全机制保护。翻译请求通过 HTTPS 加密传输。

### 联系方式
如有隐私相关的问题或疑虑，请通过扩展商店的支持渠道联系开发者。

---

## English Version

### Overview
QuickTrans ("Academic Paper Hover Translation") is a browser extension that helps users read English PDF academic papers by providing Chinese translations when hovering over words.

### Data Collection and Usage
This extension:
- **Does NOT collect** any personally identifiable information
- **Does NOT track** user browsing behavior
- **Does NOT store** web page content visited by users
- **Does NOT use** cookies or any tracking technology
- **Does NOT sell or share** any user data with third parties

### Locally Stored Data
The following data is stored only in the user's local browser (via Chrome Storage API):
- User-configured DeepSeek API Key
- Extension toggle states and user preferences (e.g., hover delay)

### Third-Party API Calls
When a user hovers over a word to trigger translation, the extension sends the following information to the DeepSeek API (https://api.deepseek.com):
- The selected word or phrase
- A surrounding context text snippet

This data transmission is solely for obtaining translation results. The extension does not retain or log this data. Data processing by the DeepSeek API is governed by the [DeepSeek Privacy Policy](https://www.deepseek.com/privacy).

### Permissions Explanation
- **storage**: To save user's API Key and settings
- **activeTab / tabs**: To display translation results on the current page
- **webNavigation**: To intercept PDF links and open them in the built-in reader
- **contextMenus**: To provide right-click menu functionality
- **host_permissions (<all_urls>)**: To enable translation on any webpage and call the DeepSeek API

### Data Security
The user's API Key is stored via Chrome's Sync Storage, protected by the browser's built-in security mechanisms. Translation requests are transmitted via encrypted HTTPS.

### Contact
For privacy-related questions or concerns, please contact the developer through the extension store's support channel.
