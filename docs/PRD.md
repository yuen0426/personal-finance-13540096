# 個人金融與資產管理系統 — 產品規格書（PRD v1.0）

- **專案名稱**：個人金融與資產管理系統（Personal Finance & Asset Management System）
- **作者**：翁譽恩（學號：13540096）
- **部署網址**：https://yuen0426.github.io/personal-finance-13540096/
- **文件版本**：v1.0（初版）

---

## 1. 專案背景與目標

本系統旨在提供一套免後端建置、免打包工具、可直接託管於 GitHub Pages 的個人理財與資產整合 Web 應用。使用者透過 Google 帳號登入後，即可於雲端同步記錄日常收支、透過視覺化報表掌握消費結構、管理台股與美股分批持倉與外幣匯率部位、試算分期付款並納管負債，最終在頂部儀表板即時計算個人**總資產**、**總負債**與**淨資產**；同時支援跨帳號帳本分享與細粒度權限控管（擁有者／可讀寫／唯讀）。

---

## 2. 技術架構與工程規範

| 項目 | 規格 |
| :--- | :--- |
| 前端架構 | 純靜態網頁（`index.html`、`style.css`、`app.js`），原生 ES Module，不使用任何前端框架或 npm |
| 身份驗證與資料庫 | Firebase Official CDN `v10.14.1`（Firebase Authentication Google 登入 ＋ Cloud Firestore） |
| 資料視覺化 | Chart.js（透過 jsDelivr CDN 載入）；離線或 CDN 失效時自動顯示友善降級提示，不影響核心功能 |
| 安全性要求 | 全程禁止使用 `innerHTML` 插入任何內容，改用 `textContent`、`replaceChildren` 與原生 DOM API 防範 XSS；搭配 `firestore.rules` 伺服器端權限驗證 |
| 介面與響應式設計 | 清爽現代卡片式儀表板風格，完整支援桌機（Desktop）與手機（Mobile）RWD 排版 |
| 部署平台 | GitHub Pages 靜態託管 |

---

## 3. 使用者角色與權限矩陣

系統以「帳本（`ledgers`）」為資料與權限隔離單位。每位使用者登入時若尚無自己的帳本，系統自動建立個人專屬帳本。

| 角色 | 權限徽章 | 檢視帳本與全部資料 | 新增／編輯／刪除收支、股票、外幣、負債 | 調整美股美元基準匯率 | 管理授權名單（新增／切換角色／移除） |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Owner（擁有者）** | 擁有者 | 允許 | 允許 | 允許 | 允許 |
| **Editor（可讀／可寫）** | 可讀寫 | 允許 | 允許 | 允許 | 禁止 |
| **Viewer（僅供檢視）** | 唯讀 | 允許 | 禁止（前端隱藏／停用且規則阻擋） | 禁止 | 禁止 |
| **未登入／未授權帳號** | — | 禁止 | 禁止 | 禁止 | 禁止 |

---

## 4. 五大核心功能規格

### 4.1 Google 登入與帳本權限管理
1. 提供 Google 帳號一鍵登入與登出功能。
2. 首次登入自動建立個人帳本（文件 ID 為使用者 `uid`），並透過 `memberEmails` 查詢列出「自己擁有」與「他人分享」的所有帳本。
3. 畫面提供「帳本切換與權限管理」卡片：
   - 顯示目前帳本名稱、擁有者資訊、登入者權限徽章（`擁有者`／`可讀寫`／`唯讀`）。
   - 帳本擁有者可輸入他人 Gmail（如 `willy117@gmail.com`）並指定角色（`editor`／`viewer`）加入授權名單，並可隨時切換角色或移除授權。
   - 更新 `roles` Map 時整包寫入完整物件，避免 Gmail 中的 `.` 字元被 Firestore 誤解析為巢狀欄位路徑。
4. 當角色為 `viewer` 時，顯示唯讀模式提示並自動隱藏／停用所有寫入控制項，後端 `firestore.rules` 亦嚴格拒絕寫入請求。

### 4.2 收支記錄（含分類）
1. 支援新增、編輯、刪除收支紀錄，欄位包含：
   - 類型：`收入（income）` / `支出（expense）`
   - 日期：`YYYY-MM-DD`
   - 分類：
     - 收入：`薪資`、`獎金`、`投資股息`、`其他收入`
     - 支出：`餐飲`、`交通`、`服飾`、`娛樂`、`禮物`、`居住房租`、`日用`、`其他支出`
   - 項目說明：文字描述
   - 金額：新台幣（TWD，正數）
2. 提供類型／分類篩選與即時彙總列：顯示**總收入**、**總支出**與**收支結餘（現金餘額）**。

### 4.3 報表與互動圖表（Chart.js）
1. 依目前檢視帳本的收支紀錄自動繪製兩張互動圖表：
   - **支出分類佔比甜甜圈圖（Doughnut）**：呈現各支出分類金額與百分比。
   - **收入 vs. 支出（及各分類支出）比較長條圖（Bar）**：對照總收入、總支出與各分類支出金額。
2. 支援滑鼠懸停（Hover Tooltip）顯示精確新台幣金額與佔比 `%`。
3. 離線降級：若 Chart.js 載入失敗，於圖表區塊呈現降級提示與純文字統計摘要，系統核心操作維持正常。

### 4.4 股票與外幣管理（損益、匯率換算）
1. **股票管理**：
   - 支援**台股（TWD）**與**美股（USD）**。
   - 支援同一標的多次分批買入紀錄（股票代號、名稱、市場、買入日期、股數、買入單價、目前市價）。
   - 系統自動依 `(市場, 股票代號)` 彙總持倉：
     - 總股數 $= \sum \text{股數}$
     - 總成本（原幣）$= \sum (\text{股數} \times \text{買入單價})$
     - 加權平均成本 $= \text{總成本} / \text{總股數}$
     - 目前市值（原幣）$= \text{總股數} \times \text{目前市價}$
     - 未實現損益 $= \text{目前市值} - \text{總成本}$
     - 報酬率（%）$= (\text{未實現損益} / \text{總成本}) \times 100\%$
   - 美股自動依帳本設定的美元基準匯率（預設 `32.5`，可調整）換算為新台幣市值與台幣未實現損益，並彙總台美股總市值（TWD）。
   - 支援一鍵更新個股目前市價，以及展開／收合單筆買入明細並刪除個別批次。
2. **外幣資產管理**：
   - 支援新增、編輯、刪除多幣別部位（內建 `USD = 32.5`、`JPY = 0.21`、`EUR = 35.0` 等常用幣別與合理預設匯率）。
   - 支援手動修改各部位參考匯率即時試算，自動換算各幣別台幣市值與外幣總市值（TWD）。

### 4.5 分期試算與資產總覽（總資產、淨資產）
1. **分期試算工具**：
   - 輸入項目名稱、總金額（本金）、期數（月）、年利率（%，支援 0% 無息）、還款方式（`本息平均攤還`／`本金平均攤還`）。
   - 即時計算並顯示：每期應付金額（本金平均攤還顯示首期至末期區間）、總利息、總還款金額，以及完整逐期攤還明細表（期數、本期應付、償還本金、利息、剩餘本金）。
   - 提供「加入為負債項目」按鈕：以**總還款金額（本金＋總利息）**計入總負債，並在備註完整標示本金、期數、年利率、還款方式與總利息；另支援手動新增／刪除其他負債項目。
2. **資產總覽儀表板（頁面最上方顯眼區）**：
   - 以 6 張即時連動卡片呈現：
     1. **收支現金結餘**（總收入 − 總支出）
     2. **股票總市值（TWD）**（台股 ＋ 美股台幣換算）
     3. **外幣總市值（TWD）**（各外幣台幣加總）
     4. **總資產**（收支現金結餘 ＋ 股票總市值 ＋ 外幣總市值）
     5. **總負債**（所有負債項目加總）
     6. **淨資產**（總資產 − 總負債）

---

## 5. Cloud Firestore 資料結構

```text
ledgers/{ledgerId}
  ├── name: string
  ├── ownerUid: string
  ├── ownerEmail: string (lowercase)
  ├── ownerName: string
  ├── memberEmails: string[] (lowercase emails including ownerEmail)
  ├── roles: map<string, "editor" | "viewer">
  ├── usdRate: number
  ├── createdAt: timestamp
  ├── updatedAt: timestamp
  ├── transactions/{txId}
  │     ├── type: "income" | "expense"
  │     ├── date: "YYYY-MM-DD"
  │     ├── category: string
  │     ├── description: string
  │     ├── amount: number
  │     ├── createdAt / updatedAt: timestamp
  ├── stockLots/{lotId}
  │     ├── symbol: string (uppercase)
  │     ├── name: string
  │     ├── market: "TWD" | "USD"
  │     ├── buyDate: "YYYY-MM-DD"
  │     ├── shares: number
  │     ├── buyPrice: number
  │     ├── currentPrice: number
  │     ├── createdAt / updatedAt: timestamp
  ├── fxHoldings/{fxId}
  │     ├── currency: string
  │     ├── amount: number
  │     ├── rate: number
  │     ├── note: string
  │     ├── createdAt / updatedAt: timestamp
  └── liabilities/{liabilityId}
        ├── name: string
        ├── amount: number
        ├── source: "installment" | "manual"
        ├── note: string
        ├── meta: map (optional)
        ├── createdAt / updatedAt: timestamp
```

---

## 6. 驗收檢查項目

- [ ] Google 登入後自動建立個人帳本並載入即時資料。
- [ ] 擁有者可新增 `willy117@gmail.com` 為 `editor` 或 `viewer`，並切換角色與移除。
- [ ] `viewer` 檢視他人帳本時，前端隱藏／停用寫入操作且 Firestore 規則拒絕任何寫入。
- [ ] 收支紀錄新增、編輯、刪除後，總收入／總支出／現金結餘、兩張 Chart.js 圖表與頂部總資產／淨資產同步更新。
- [ ] 同一支股票分批買入正確彙總總股數、加權平均成本、市值、未實現損益與報酬率，美股依美元匯率正確換算台幣，且可展開刪除單筆明細。
- [ ] 外幣部位支援自訂匯率即時試算並計入外幣總市值與總資產。
- [ ] 分期試算正確支援本息平均攤還、本金平均攤還與 0% 利率，且可一鍵以總還款金額加入負債項目並連動淨資產。
- [ ] 全專案零 `innerHTML` 使用，桌機與手機版面無水平破版，Chart.js 離線時顯示降級提示且核心功能正常運作。
