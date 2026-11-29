# PocketAI — 手機版 PWA AI 助手

專為行動裝置打造的 **PWA（Progressive Web App）AI 聊天助手**，使用 React + Vite + Tailwind CSS 開發，支援手機瀏覽器即開即用、加入主畫面全螢幕體驗，以及 **BYOK（Bring Your Own Key）** 多模型即時串流對話。

- **線上手機版網址（GitHub Pages）**：https://aaa7724998-eng.github.io/mobile-ai-assistant/

## 功能特色

- **多 AI 模型自由切換**
  - **Google Gemini / Gemma 4**：預設 `gemini-3.5-flash-lite`（高配額最不易 429），並內建 `gemini-3.1-flash-lite`、`gemma-4-26b-a4b-it`、`gemma-4-31b-it`、`gemini-3.8-flash`、`gemini-4-hydrogen`
  - **OpenAI / 相容端點**：`gpt-4o`、`gpt-4o-mini`、`o3-mini`，並支援自訂 Base URL（可串接 OpenRouter、DeepSeek、Groq、Ollama 等 OpenAI 相容 API）
  - **Anthropic Claude**：`claude-sonnet-4-20250514`、`claude-3-7-sonnet-latest`、`claude-3-5-haiku-latest`
  - 皆支援**自訂模型 ID**、**即時 SSE 串流回覆**、**隨時中斷生成**與**一鍵測試連線**
- **2026 Agent 核心能力：長期記憶 ＋ 漸進式 Skills**
  - **個人長期記憶（`MEMORY.md`）**：AI 可透過原生 Tool Calling 自動呼叫 `save_memory` / `delete_memory` 記住您的偏好、背景與專案資訊，並支援手動新增、編輯、刪除與匯出 `MEMORY.md`
  - **漸進式技能卡（`SKILL.md` Progressive Disclosure）**：啟動時僅提供技能名稱與觸發描述節省 token，符合情境時 AI 自動呼叫 `load_skill` 載入完整指南；亦支援輸入 `/` 或點擊輸入框星星圖示即時套用、建立自訂技能及匯入／匯出標準 `SKILL.md`
- **手機優先 PWA 體驗**
  - 完整支援 `100dvh` 動態視口與 iOS / Android 安全區域 (`safe-area-inset`)
  - 底部彈出式模型切換面板（Bottom Sheet）與滑動側邊欄對話紀錄
  - 內建 `manifest.webmanifest` 與 Service Worker，可從 iOS Safari / Android Chrome 直接「加入主畫面」
  - 支援淺色、深色與跟隨系統主題切換
- **純前端本機隱私架構**
  - 所有 API Key 與對話紀錄僅儲存於使用者本機瀏覽器 `localStorage`
  - 請求直接發送至使用者選擇的官方或自訂 API 端點，不經過任何第三方中繼伺服器
  - 支援一鍵匯出對話為 JSON 備份，以及一鍵清除所有本機資料
- **開箱即用體驗模式**
  - 尚未設定 API Key 前，可直接以「體驗模式」測試即時串流、Markdown 表格、程式碼區塊一鍵複製與行動介面互動

## 快速開始

### 環境需求

- Node.js 20+
- npm 10+

### 本地啟動

```bash
npm install
npm run dev
```

### 建置與檢查

```bash
npm run lint
npm run build
npm run preview
```

## 專案結構

```text
├── public/
│   ├── icons/                 # PWA 向量與 PNG 圖示 (192 / 512)
│   ├── manifest.webmanifest   # PWA 安裝設定檔
│   └── sw.js                  # 離線快取 Service Worker
├── src/
│   ├── components/
│   │   ├── ChatInput.tsx      # 行動端自適應輸入列
│   │   ├── ChatMessages.tsx   # 對話串流、歡迎畫面與 Markdown 渲染
│   │   ├── Header.tsx         # 頂部導覽列與模型切換膠囊
│   │   ├── ModelSheet.tsx     # 底部模型選擇面板
│   │   ├── SettingsModal.tsx  # API Key、Base URL、連線測試與偏好設定
│   │   └── SidebarDrawer.tsx  # 滑動側邊欄與對話紀錄搜尋
│   ├── config/
│   │   └── providers.ts       # Gemini / OpenAI / Claude 模型預設與引導問題
│   ├── services/
│   │   ├── aiClient.ts        # 統一多模型 SSE 串流與連線測試客戶端
│   │   └── storage.ts         # localStorage 持久化與 JSON 匯出
│   ├── types/
│   │   └── chat.ts            # TypeScript 型別定義
│   ├── utils/
│   │   └── markdown.ts        # marked + DOMPurify 安全 Markdown 渲染器
│   ├── App.tsx
│   ├── index.css
│   └── main.tsx
└── .github/workflows/ci.yml   # GitHub Actions 自動化檢查
```

## 部署至手機使用

1. **Vercel / Netlify / Cloudflare Pages**：直接匯入此 GitHub 專案，Build Command 設為 `npm run build`，Output Directory 設為 `dist`。
2. **GitHub Pages**：此專案已於 `vite.config.ts` 設定相對路徑 `base: './'`，可直接透過 GitHub Pages 部署。
3. **安裝到手機主畫面**：
   - **iOS Safari**：開啟網址 → 點擊底部分享按鈕 →「加入主畫面」
   - **Android Chrome**：開啟網址 → 點擊右上角選單 →「安裝應用程式 / 加到主畫面」

## 注意事項

- 本專案屬於純前端 BYOK（自帶金鑰）架構，請僅在個人信任的裝置上輸入自己的 API Key。
- 若在企業內網或部分瀏覽器環境下遇到跨來源（CORS）限制，可在設定中填寫您自架的 API 代理 Base URL。
