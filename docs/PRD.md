# 個人金融與資產管理系統 — 產品規格書（PRD v2.0）

- **專案名稱**：個人金融與資產管理系統（Personal Finance & Asset Management System）
- **作者**：翁譽恩（學號：13540096）
- **部署網址（GitHub Pages）**：https://yuen0426.github.io/personal-finance-13540096/
- **自動化測試頁面**：https://yuen0426.github.io/personal-finance-13540096/tests.html
- **文件版本**：v2.0（最終完整版）

---

## 1. 專案背景與目標

本系統旨在提供一套免後端建置、免打包工具、可直接託管於 GitHub Pages 的個人理財與資產整合 Web 應用。使用者透過 Google 帳號登入後，即可於雲端同步記錄日常收支、透過視覺化報表掌握消費結構、管理台股與美股分批持倉與外幣匯率部位、試算分期付款並納管負債，最終在頂部儀表板即時計算個人**總資產**、**總負債**與**淨資產**；同時支援跨帳號帳本分享與細粒度權限控管（擁有者／可讀寫／唯讀）。

在 v2.0 最終版本中，系統進一步完成核心演算法模組化重構（`finance-core.js`），並擴充五大進階功能模組：**月度分類預算管理與超支預警**、**資產配置視覺化與投資組合再平衡試算**、**理財目標追蹤與按月複利成長模擬曲線**、**AI 智慧財務健檢顧問（五維評分雷達圖＋Gemini REST API 串接＋免金鑰降級）**，以及**自動化財務核心單元測試套件（25 項單元測試）**，兼顧雲端即時協作、高安全性與財務運算精確度。

---

## 2. 技術架構、檔案結構與工程規範

### 2.1 技術規格總覽

| 項目 | 規格 |
| :--- | :--- |
| 前端架構 | 純靜態網頁（原生 ES Module），零前端框架、零 npm／打包工具；核心財務演算法抽離至零 DOM、零 Firebase 依賴的 `finance-core.js`，供 `app.js` 與 `tests.js` 共用 |
| 身份驗證與資料庫 | Firebase Official CDN `v10.14.1`（Firebase Authentication Google 登入 ＋ Cloud Firestore 即時同步） |
| 資料視覺化 | Chart.js `v4.4.7`（透過 jsDelivr CDN 載入），共繪製 5 種互動圖表（支出甜甜圈圖、收支比較長條圖、資產配置甜甜圈圖、複利成長折線圖、五維財務健康雷達圖）；全圖表均具備離線或 CDN 失效降級機制，不影響核心功能 |
| AI 智慧分析串接 | 官方 Google Gemini REST API（`v1beta/models/{model}:generateContent`，支援 `gemini-2.5-flash` 預設與 `gemini-2.0-flash`），內建 20 秒 `AbortController` 逾時保護與免金鑰本地定量降級引擎 |
| 安全性與防 XSS | 全程嚴禁使用 `innerHTML` 插入任何內容（含 AI 報告渲染與單元測試儀表板），一律改用 `createElement`、`textContent`、`createTextNode` 與 `replaceChildren`；搭配 `firestore.rules` 伺服器端權限與資料型別驗證；AI 請求執行嚴格去識別化且 API Key 僅存於本機 `localStorage` |
| 自動化品質驗證 | 零依賴原生瀏覽器／CLI 雙用單元測試框架（`tests.html` ＋ `tests.js`），涵蓋 8 大核心模組共 25 項單元測試案例 |
| 介面與響應式設計 | 清爽現代卡片式儀表板風格，完整支援桌機、平板（`≤ 1024px`）與手機（`≤ 680px`）RWD 排版 |
| 部署平台 | GitHub Pages 靜態託管 |

### 2.2 專案檔案架構

```text
personal-finance-13540096/
├── index.html          # 主系統頁面（頂部導覽、KPI 總覽、帳本權限、八大功能區塊與模組切換頁籤）
├── style.css           # 現代卡片式設計系統、各模組專屬樣式、單元測試儀表板與 RWD 斷點樣式
├── finance-core.js     # 純財務核心計算模組（零 DOM、零 Firebase 依賴，含 8 大核心演算法）
├── app.js              # 主應用控制器（Firebase Auth/Firestore 同步、權限管控、Chart.js、Gemini API）
├── tests.html          # 自動化財務核心單元測試儀表板入口頁
├── tests.js            # 零依賴測試框架（describe/test/expect）與 8 大模組 25 項單元測試案例
├── firestore.rules     # Cloud Firestore 伺服器端權限與欄位驗證安全規則
├── docs/
│   └── PRD.md          # 完整產品規格書（本文件，v2.0）
└── README.md           # 專案介紹、十大功能清單、檔案架構與部署操作指南
```

---

## 3. 使用者角色與權限矩陣（含 `firestore.rules` 控管）

系統以「帳本（`ledgers`）」為資料與權限隔離單位。每位使用者登入時若尚無自己的帳本，系統自動建立個人專屬帳本（文件 ID 為使用者 `uid`）。所有雲端讀寫皆受前端 UI 雙重防護（`body.is-readonly` 與 `data-write-only="true"`）以及後端 `firestore.rules` 嚴格驗證。

| 角色 | 權限徽章 | 檢視帳本與全部雲端資料 | 新增／編輯／刪除收支、股票、外幣、負債、理財目標（`goals`） | 調整美股匯率（`usdRate`）與月度預算（`monthlyBudget`） | 管理授權名單（新增／切換角色／移除） | 使用純前端互動試算工具（分期試算、再平衡試算、複利模擬、AI 財務健檢） |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Owner（擁有者）** | 擁有者 | 允許 | 允許 | 允許 | 允許 | 允許 |
| **Editor（可讀／可寫）** | 可讀寫 | 允許 | 允許 | 允許（僅限 `usdRate`、`monthlyBudget`、`updatedAt`） | 禁止 | 允許 |
| **Viewer（僅供檢視）** | 唯讀 | 允許 | 禁止（前端隱藏／停用且規則阻擋） | 禁止 | 禁止 | 允許（唯讀試算，不寫入 Firestore） |
| **未登入／未授權帳號** | — | 禁止 | 禁止 | 禁止 | 禁止 | 禁止（未登入無法讀取帳本） |

### 3.1 `firestore.rules` 核心驗證重點

1. **身份與角色判定**：透過 `request.auth.token.email.lower()` 正規化比對 `ownerUid`／`ownerEmail` 與 `roles` Map（`editor`／`viewer`）。
2. **主帳本更新保護**：
   - `owner` 更新時禁止竄改 `ownerUid` 與 `ownerEmail`，且 `ownerEmail` 必須持續存在於 `memberEmails` 陣列中；更新 `monthlyBudget` 時須通過 `isValidMonthlyBudget()` 檢核。
   - `editor` 更新主帳本文件時，`affectedKeys()` 嚴格限定僅能包含 `['usdRate', 'monthlyBudget', 'updatedAt']`，徹底阻擋修改 `roles` 或 `memberEmails`；且 `usdRate > 0`、`monthlyBudget` 結構合法。
3. **子集合欄位型別與數值防呆**：
   - `transactions`：`type in ['income', 'expense']`、`date`/`category`/`description` 為字串、`amount > 0`。
   - `stockLots`：`market in ['TWD', 'USD']`、`symbol`/`name`/`buyDate` 為字串、`shares > 0`、`buyPrice > 0`、`currentPrice >= 0`。
   - `fxHoldings`：`currency` 為字串、`amount > 0`、`rate > 0`。
   - `liabilities`：`name` 為字串、`amount > 0`。
   - `goals`：`name` 為非空字串、`targetAmount > 0`、`targetDate` 為字串、`fundingMode in ['netWorth', 'totalAssets', 'manual']`、`manualAmount >= 0`。
4. **預設拒絕原則**：未匹配之任何路徑統一 `allow read, write: if false;`。

---

## 4. 五大核心基本功能規格

### 4.1 Google 登入與帳本權限管理
1. 提供 Google 帳號一鍵登入（`signInWithPopup` 搭配 `prompt: "select_account"`）與登出功能，並針對彈窗封鎖、未授權網域等情境顯示明確錯誤提示。
2. 首次登入自動建立個人帳本（文件 ID 為使用者 `uid`），並透過 `where("memberEmails", "array-contains", email)` 即時訂閱列出「自己擁有」與「他人分享」的所有帳本。
3. 畫面提供「帳本切換與權限管理」卡片：
   - 顯示目前帳本名稱、擁有者姓名／Email、登入者權限徽章（`擁有者`／`可讀寫`／`唯讀`）。
   - 帳本擁有者可輸入他人 Gmail（如 `willy117@gmail.com`）並指定角色（`editor`／`viewer`）加入授權名單，支援隨時切換角色或移除授權。
   - 更新 `roles` Map 時整包寫入完整物件並同步重建 `memberEmails`，避免 Gmail 中的 `.` 字元被 Firestore 誤解析為巢狀欄位路徑。
4. 當角色為 `viewer` 時，頁面頂部顯示唯讀模式警示橫幅，並自動隱藏／停用所有寫入控制項，同時由後端 `firestore.rules` 嚴格拒絕寫入請求。

### 4.2 收支記錄（含分類）
1. 支援新增、編輯、刪除收支紀錄，欄位包含：
   - 類型：`收入（income）` / `支出（expense）`
   - 日期：`YYYY-MM-DD`
   - 分類：
     - 收入：`薪資`、`獎金`、`投資股息`、`其他收入`
     - 支出：`餐飲`、`交通`、`服飾`、`娛樂`、`禮物`、`居住房租`、`日用`、`其他支出`
   - 項目說明：文字描述（上限 80 字）
   - 金額：新台幣（TWD，正數）
2. 提供類型篩選、分類篩選與關鍵字即時搜尋，並顯示即時彙總列：**總收入**、**總支出**與**收支結餘（現金餘額）**。

### 4.3 報表與互動圖表（Chart.js）
1. 依目前檢視帳本的收支紀錄自動繪製兩張互動圖表：
   - **支出分類佔比甜甜圈圖（Doughnut）**：呈現各支出分類金額與佔總支出百分比。
   - **收入 vs. 支出（及各分類支出）比較長條圖（Bar）**：對照總收入、總支出與各分類支出金額。
2. 支援滑鼠懸停（Hover Tooltip）顯示精確新台幣金額與佔比 `%`。
3. 離線降級：若 Chart.js CDN 載入失敗，於圖表區塊呈現降級提示與純文字統計摘要，系統核心操作維持正常。

### 4.4 股票與外幣管理（損益、匯率換算）
1. **股票管理**：
   - 支援**台股（TWD）**與**美股（USD）**。
   - 支援同一標的多次分批買入紀錄（股票代號、名稱、市場、買入日期、股數、買入單價、目前市價）。
   - 系統自動依 `(市場, 股票代號)` 彙總持倉（由 `finance-core.js` 的 `aggregateStockHoldings` 執行）：
     - 總股數 $= \sum \text{股數}$
     - 總成本（原幣）$= \sum (\text{股數} \times \text{買入單價})$
     - 加權平均成本 $= \text{總成本} / \text{總股數}$
     - 目前市值（原幣）$= \text{總股數} \times \text{目前市價}$
     - 未實現損益 $= \text{目前市值} - \text{總成本}$
     - 報酬率（%）$= (\text{未實現損益} / \text{總成本}) \times 100\%$
   - 美股自動依帳本設定的美元基準匯率（預設 `32.5`，可由 `owner`／`editor` 調整並雲端同步）換算為新台幣成本、市值與未實現損益，並彙總台美股總成本、總市值與總未實現損益（TWD）。
   - 支援批次更新個股目前市價（使用 Firestore `writeBatch` 同步該標的各批次市價），以及展開／收合單筆買入明細並刪除個別批次。
2. **外幣資產管理**：
   - 支援新增、編輯、刪除 9 種常用幣別部位（內建預設參考匯率：`USD = 32.5`、`JPY = 0.21`、`EUR = 35.0`、`GBP = 41.0`、`AUD = 21.0`、`CNY = 4.5`、`HKD = 4.15`、`KRW = 0.024`、`SGD = 24.0`）。
   - 支援手動修改各部位參考匯率並於表單即時預覽台幣市值，自動換算各幣別台幣市值與外幣總市值（TWD）。

### 4.5 分期試算與資產總覽（總資產、淨資產）
1. **分期試算工具**：
   - 輸入項目名稱、總金額（本金）、期數（1～480 月）、年利率（0%～100%，支援 0% 無息）、還款方式（`本息平均攤還`／`本金平均攤還`）。
   - 由 `finance-core.js` 的 `calculateInstallment` 即時計算並顯示：每期應付金額（本金平均攤還顯示首期至末期區間）、總利息、總還款金額，以及可展開／收合之完整逐期攤還明細表（期數、每期應付、償還本金、本期利息、剩餘本金）。
   - 提供「加入為負債項目」按鈕：以**總還款金額（本金＋總利息）**計入總負債，並在備註與 `meta` 物件完整記錄本金、期數、年利率、還款方式與總利息；另支援手動新增／刪除其他負債項目。
2. **資產總覽儀表板（頁面最上方顯眼區）**：
   - 以 6 張即時連動 KPI 卡片呈現（由 `computeAssetSnapshot` 統一計算）：
     1. **收支現金結餘**（總收入 − 總支出）
     2. **股票總市值（TWD）**（台股 ＋ 美股台幣換算，含未實現損益與報酬率）
     3. **外幣總市值（TWD）**（各外幣台幣加總與部位筆數）
     4. **總資產**（收支現金結餘 ＋ 股票總市值 ＋ 外幣總市值）
     5. **總負債**（所有負債項目加總與筆數）
     6. **淨資產**（總資產 − 總負債，並顯示負債比率）

---

## 5. 五大額外擴充功能規格、資料流與安全機制

### 5.1 擴充功能一：月度分類預算管理與超支預警系統

#### 功能規格
1. **月份檢視與自動定位**：支援透過月份選擇器（`YYYY-MM`）檢視任意月份支出與預算達成情形；初次載入或切換帳本時，自動定位至「最新一筆支出所屬月份」（無支出則回退至系統當月），使用者手動切換月份後即鎖定該月份。
2. **總預算與八大支出分類上限設定**：支援設定「每月總預算上限（TWD）」及 8 個支出分類（餐飲、交通、服飾、娛樂、禮物、居住房租、日用、其他支出）各自上限；填 `0` 或留空代表不設上限；表單即時加總各分類預算供參考對照。
3. **三色燈號與進度條狀態判定**（由 `finance-core.js` 的 `evaluateBudgetStatus` 執行）：
   - **未設預算（`unset`／灰色）**：上限 `≤ 0`，不納入超支計算，避免除以零產生 `NaN`。
   - **安全（`safe`／綠色）**：執行率 `< 80%`，顯示「安全」與剩餘額度。
   - **接近上限（`warn`／橘黃色）**：`80% ≤ 執行率 < 100%`，顯示「接近上限」與剩餘額度（其中 `99.95% ≤ 執行率 < 100%` 特例顯示為 `99.9%`，避免四捨五入誤顯為 `100.0%`）。
   - **超支／已達上限（`over`／紅色）**：執行率 `≥ 100%`，若實際支出大於上限顯示「已超支」與超支金額，等於上限則顯示「已達上限」。
4. **超支預警橫幅**：只要所選月份的總預算或任一支出分類達 `≥ 100%`，預算卡片最上方自動展開紅色超支預警橫幅，逐條列出超支項目名稱、實際支出、預算上限、執行率與超支金額。

#### 資料流
- **寫入**：`owner`／`editor` 提交預算表單 → 驗證數值皆為非負有限數 → 透過 `updateDoc` 寫入 `ledgers/{ledgerId}.monthlyBudget` 與 `updatedAt`。
- **讀取與連動**：透過 `ledgers` 文件 `onSnapshot` 與 `transactions` 子集合 `onSnapshot` 雙向即時觸發 `evaluateMonthlyBudgetReport()` → 僅加總所選月份之 `expense` 類型交易（自動排除收入與其他月份）→ 同步更新預算進度卡片、超支橫幅與 AI 財務健檢之「預算執行紀律」維度評分。

#### 安全與權限機制
- 前端依 `canWrite()` 控制「設定預算上限」按鈕與表單顯隱，唯讀身分僅可檢視進度與切換月份。
- 後端 `firestore.rules` 透過 `isValidMonthlyBudget()` 強制校驗 `monthlyBudget` 僅允許 `['totalLimit', 'categories']` 兩鍵、`totalLimit >= 0`、`categories is map`，並允許 `editor` 僅更新 `['usdRate', 'monthlyBudget', 'updatedAt']`，嚴防修改帳本權限設定。

---

### 5.2 擴充功能二：資產配置視覺化與投資組合再平衡試算

#### 功能規格
1. **四大資產類別即時彙總**（由 `finance-core.js` 的 `computeAssetAllocation` 執行）：
   - 自動歸類帳本內正向資產為四大類別：**收支現金結餘（`cash`）**、**台股（`twStock`）**、**美股（`usStock`，依帳本 `usdRate` 換算 TWD）**、**外幣部位（`fx`）**。
   - **負現金結餘防呆處理**：若收支現金結餘為負數，於配置圖與再平衡試算中先以 `NT$ 0` 計入有效配置總資產，並顯示黃色提示橫幅註明實際負值，確保各資產佔比與目標總額計算正確。
2. **資產配置視覺化**：
   - 左側以 Chart.js 繪製四大資產配置佔比甜甜圈圖（Hover 顯示台幣市值與佔比），下方搭配 4 張資產市值與佔比摘要卡。
   - 若 Chart.js CDN 離線，自動切換顯示離線提示與純文字資產佔比清單，右側試算器維持完整可用。
3. **投資組合再平衡試算器**（由 `finance-core.js` 的 `calculateRebalancePlan` 執行）：
   - 內建三套一鍵配置模型：
     - **穩健型**：現金 20% ／ 台股 30% ／ 美股 30% ／ 外幣 20%
     - **積極成長型**：現金 10% ／ 台股 35% ／ 美股 45% ／ 外幣 10%
     - **保守防禦型**：現金 40% ／ 台股 20% ／ 美股 20% ／ 外幣 20%
   - 支援手動微調四項目標佔比（0%～100%）與選填「預計追加投入金額（TWD，預設 0）」。
   - **嚴格 100% 總和檢核**：即時檢核四項目標佔比總和是否為 100%（容差 `±0.001%`）；若未達或超出 100%，或輸入負數／非法數值，狀態列立即轉紅並顯示錯誤橫幅、隱藏試算表，杜絕產出錯誤操作金額。
   - **偏離與建議操作表**：合法時即時試算目標配置總額（$\text{有效總資產} + \text{追加投入}$）、各類目標市值、偏離幅度（$\text{目前佔比} - \text{目標佔比}$）與建議操作金額（$\text{目標市值} - \text{目前市值}$），以綠／紅／灰徽章標示「建議加碼」、「建議減碼」或「維持不變」。

#### 資料流
- 唯讀消費即時帳本狀態（`transactions`、`stockLots`、`fxHoldings`、`usdRate`）→ 透過純函式計算配置與再平衡方案。
- 使用者調整的目標佔比與追加投入金額依帳本 ID 隔離儲存於瀏覽器本機 `localStorage`（鍵名 `pf_rebalance_config_v1_{ledgerId}`），切換帳本自動載入對應配置，不寫入 Cloud Firestore。

#### 安全與權限機制
- 純前端個人試算工具，完全不修改雲端資料，因此 `owner`、`editor` 與 `viewer`（唯讀協作者）皆可自由模擬不同再平衡策略。
- 讀取 `localStorage` 時經 `sanitizeRebalanceConfig()` 過濾非有限數與負值，異常時自動回退至預設穩健型配置；所有表格與提示皆以原生 DOM API 建構，零 `innerHTML`。

---

### 5.3 擴充功能三：理財目標追蹤與複利成長模擬曲線

#### 功能規格
1. **上半部：理財目標追蹤（雲端同步）**：
   - 支援新增、編輯、刪除多筆中長期理財目標（如購屋頭期款、緊急預備金、退休基金），欄位含：目標名稱（上限 50 字）、目標金額（TWD，正數）、目標日期（選填 `YYYY-MM-DD`）與資金計算方式。
   - 支援三種資金計算模式（`resolveGoalCurrentAmount`）：
     - `netWorth`：自動連動目前帳本**淨資產**（負數以 `NT$ 0` 計）。
     - `totalAssets`：自動連動目前帳本**總資產**（負數以 `NT$ 0` 計）。
     - `manual`：手動輸入已累積金額（`≥ 0`）。
   - 每張目標卡片即時顯示模式徽章、目標日期、目前累積金額／目標金額、達成率進度條（未達標前 `≥ 99.95%` 顯示 `99.9%` 防誤進位）、尚缺金額或超越金額，達成時自動亮起綠色「已達成」徽章並彙總於卡片標題列。
2. **下半部：複利成長模擬曲線（Chart.js 折線圖）**：
   - 參數包含：期初本金（附「帶入目前淨資產」與「帶入目前總資產」一鍵按鈕）、每月定期定額投入（TWD，預設 20,000）、預估年化報酬率（`0%～20%`，預設 6%）、投資年限（`1～40` 年整數，預設 15 年），以及目標金額參考線（可選「不顯示」、「自訂目標金額」或直接帶入上方已建立之任一理財目標）。
   - **按月複利・期末投入公式**（由 `finance-core.js` 的 `calculateCompoundSchedule` 執行）：
     設期初本金為 $P_0$、每月投入為 $C$、年化報酬率為 $r$、月利率 $i = r / 12$、總年限為 $N$ 年，逐月遞推：
     $$B_t = B_{t-1}(1 + i) + C \quad (t = 1, 2, \dots, 12N)$$
     其期末總資產等價於封閉式：
     $$B_{12N} = \begin{cases} P_0(1+i)^{12N} + C \cdot \dfrac{(1+i)^{12N} - 1}{i}, & i > 0 \\[8pt] P_0 + 12NC, & i = 0 \end{cases}$$
     第 $y$ 年底累計投入總本金為 $K_y = P_0 + 12Cy$，累計複利總收益為 $G_y = B_{12y} - K_y$；同時自動推算首次達到參考目標金額之「預計達標年數」（含第 0 年期初即達標與年限內未達標尚缺金額）。
   - 呈現 4 張摘要小卡（最終預估總資產、累計投入總本金、累計複利總收益、預計達標年數）與年度折線圖（藍線：預估總資產複利曲線、灰線：累計投入本金無投資基準線、綠虛線：目標金額參考線）；Chart.js 離線時自動降級顯示完整年度複利試算摘要表。

#### 資料流
- **理財目標**：寫入至 Cloud Firestore 子集合 `ledgers/{ledgerId}/goals/{goalId}`，透過 `onSnapshot` 即時同步；當收支、股票、外幣或負債變動造成總資產／淨資產改變時，連動型目標卡片自動即時重算進度，同時更新複利模擬「目標金額參考線」下拉選單與 AI 財務健檢目標摘要。
- **複利模擬**：純前端即時運算，無須網路或寫入資料庫，任何角色（含 `viewer`）皆可操作。

#### 安全與權限機制
- `goals` 子集合受 `firestore.rules` 保護：僅 `owner` 與 `editor` 可新增／編輯／刪除，`viewer` 僅可讀取；伺服器端規則驗證 `name` 非空字串、`targetAmount > 0`、`targetDate is string`、`fundingMode in ['netWorth', 'totalAssets', 'manual']`、`manualAmount >= 0`。
- 前端表單另對日期格式（`YYYY-MM-DD`）與複利參數區間（利率 `0%～20%`、年限 `1～40` 整數）執行雙重檢核，異常時顯示錯誤橫幅並暫停繪圖。

---

### 5.4 擴充功能四：AI 智慧財務健檢顧問

#### 功能規格
1. **左半部：五維財務健康評分引擎與雷達圖（免 API Key、即時定量計算）**：
   - 由 `finance-core.js` 的 `computeFinancialHealth` 即時計算五大維度分數（每項 0～100 分），取五維平均為綜合健康總分並評定五級財務體質等級（`A+` ≥ 90、`A` ≥ 80、`B` ≥ 65、`C` ≥ 50、`D` < 50）：
     1. **儲蓄能力**：依儲蓄率（$\text{收支現金結餘} \div \text{總收入}$）評分；儲蓄率 ≥ 35% 滿分，無收支紀錄給中性分 50，入不敷出或僅有支出時給低分並觸發赤字警訊。
     2. **負債控管**：依負債比（$\text{總負債} \div \text{總資產}$）評分；零負債 100 分，負債比越高扣分越重，總資產 ≤ 0 且存在負債時給 10 分高槓桿警戒。
     3. **投資佈局**：依投資資產佔比（$(\text{台股} + \text{美股} + \text{外幣}) \div \text{有效總資產}$）評分；50%～80% 黃金成長區間獲高分（65% 達 100 分），0% 提示尚未配置投資，> 95% 提醒現金緩衝偏低。
     4. **風險分散度**：檢視現金／台股／美股／外幣四大類中單一最高佔比；≤ 40% 獲高分，超過 55% 逐級扣分並於 > 70%／> 85% 標示集中度警示。
     5. **預算執行紀律**：比對最新有支出月份之月度預算設定；尚未設定預算給中性基準分 60，已設定者依總預算與各分類超支（≥ 100%）或接近上限（80%～99.9%）次數扣分（最低 15 分）。
   - 以 Chart.js 繪製五維雷達圖（0～100 刻度、Hover 顯示分數與實際比率），Chart.js 離線時自動降級為五維分數橫向長條列表；下方並列出五維卡片明細、評語與警訊標籤。
2. **右半部：AI 智慧顧問診斷（Gemini REST API ＋ 免金鑰本地降級模式）**：
   - 提供密碼遮罩輸入框（`type="password"`）供使用者輸入自有 Google AI Studio Gemini API Key，並附「儲存至本機」與「清除金鑰」按鈕及儲存狀態提示。
   - 支援模型選擇：`gemini-2.5-flash`（預設）與 `gemini-2.0-flash`。
   - 提供三大快捷診斷提問按鈕（「全面財務健檢與三步驟行動計畫」、「分析我的資產集中度風險」、「如何加速達成理財目標」）及自訂問題輸入框（上限 400 字）。
   - 透過瀏覽器 `fetch` 呼叫官方 Gemini REST API，指示模型依繁體中文與新台幣輸出固定三段式結構化報告：**1. 現況亮點**、**2. 潛在風險警訊**、**3. 具體三步驟改善行動計畫**。
   - **免金鑰與故障自動降級模式**：若未輸入 API Key，或呼叫 Gemini 遭遇金鑰無效（HTTP 400/401/403）、額度限制（HTTP 429）、網路離線或逾時（> 20 秒），系統立即無縫切換至本地定量診斷引擎（`generateLocalDiagnosticReport`），依據真實五維評分、現金流、集中度、預算超支項與理財目標缺口動態生成同等三段式具體建議，並以來源徽章區分「Gemini AI 即時生成」與「本地定量診斷模式」。
   - 提供「一鍵複製健檢報告」按鈕，整合綜合評分、五維明細與三段式報告為純文字複製至剪貼簿。

#### 資料流
- 即時帳本資料 → `computeFinancialHealth()` 更新左側雷達圖與五維卡片 → 使用者點擊診斷 → `buildDeidentifiedFinancialSummary()` 組裝去識別化財務 JSON →
  - **路徑 A（有 API Key）**：`POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`（標頭帶 `x-goog-api-key`，搭配 `AbortController` 20 秒逾時與 `advisorRequestId` 競態防呆）→ 成功即解析渲染；任一錯誤自動回退至路徑 B 並顯示降級通知。
  - **路徑 B（免金鑰或降級）**：呼叫 `generateLocalDiagnosticReport()` 即時產出三段式定量報告。
- 切換帳本或登出時自動呼叫 `resetAdvisorDiagnosticState()` 中止進行中請求並清空前帳本報告，避免跨帳本資料殘留。

#### 安全與隱私規範
1. **本機金鑰隔離**：Gemini API Key 僅可由使用者主動選擇儲存於本機瀏覽器 `localStorage`（鍵名 `pf_gemini_api_key_v1`），**嚴禁寫入原始碼、Git 版本庫或 Cloud Firestore**，且可隨時一鍵清除；發送 API 請求時透過 HTTP Header（`x-goog-api-key`）傳遞，不置於 URL Query String。
2. **嚴格去識別化（De-identification）**：`buildDeidentifiedFinancialSummary()` 僅傳送彙總台幣金額、資產佔比、負債比、預算超支分類名稱、目標金額／進度與五維評分，**絕不包含使用者 Email、真實姓名、UID、帳本授權名單或逐筆交易私密明細**。
3. **模型白名單與防 XSS 渲染**：模型名稱須符合 `GEMINI_ALLOWED_MODELS` 白名單；AI 回覆文字一律透過自訂安全解析器（`renderAdvisorReportBody` 與 `appendInlineFormattedText`）逐行建立原生 DOM 節點，全程零 `innerHTML`。
4. **唯讀友善**：不寫入 Firestore，`owner`、`editor`、`viewer` 均可執行財務健檢。

---

### 5.5 擴充功能五：自動化財務核心單元測試套件

#### 功能規格
1. **核心計算模組化重構（`finance-core.js`）**：
   - 將八大核心財務演算法與共用常數全面抽離至純 ES Module `finance-core.js`（零 DOM、零 Firebase、零第三方依賴）。
   - `app.js` 線上即時運算與 `tests.js` 自動化測試共同匯入同一份 `finance-core.js`，確保測試驗證與正式系統邏輯 100% 一致。
2. **零依賴瀏覽器／CLI 雙用測試框架（`tests.js`）**：
   - 自建輕量斷言與測試執行引擎：`describe()`、`test()`、`expect()`（支援 `toBe`、`toBeCloseTo`、`toEqual`、`toBeTruthy`），記錄每項斷言之實際值、預期值與毫秒級執行耗時。
   - 匯出 `runAllTests()`，可在瀏覽器載入 `tests.html` 自動執行，亦可於 Node.js CLI 導入執行回歸測試。
3. **8 大核心模組共 25 項單元測試案例涵蓋清單**：

| 測試群組 | 測試數 | 涵蓋情境與驗收重點 |
| :--- | :---: | :--- |
| **1. 收支統計與資產總覽** | 3 | 完整彙總收支／台美股／外幣／負債計算總資產與淨資產；負現金結餘計入淨資產；空帳本全 0 無 `NaN` |
| **2. 股票分批買入彙總** | 3 | **期末基準**台股 `0050` 分兩批買入（650@93、175@86，驗證總股數 825、總成本 75,500、加權均價 91.52、市值 78,375、損益 +2,875、報酬率 +3.81%）；美股 `AAPL` 匯率 32.5 換算與最新市價選取；空持倉與同代號跨市場（TWD vs USD）獨立計算 |
| **3. 外幣部位台幣市值換算與加總** | 2 | 多幣別（USD / JPY / EUR）自訂匯率換算與精確加總；空清單與 0／負數／異常文字防呆歸零 |
| **4. 分期攤還試算** | 4 | **期末基準** 36,000 元 12 期年利率 3% 本息平均攤還（月付 3,048.97、總利息 587.68、總還款 36,587.68、末期餘額 0）；本金平均攤還（首期 3,090 至末期 3,007.5、總利息 585）；0% 無息分期；負本金／0 期／負利率攔截回傳 `null` |
| **5. 月度分類預算執行率與三色燈號** | 3 | 三色燈號邊界（`<80%` 安全、`80%–99.9%` 接近上限且 `99.96%` 不誤進位為 `100.0%`、`≥100%` 達上限／超支）；月份隔離並排除收入與他月支出；預算為 0／未設定回傳 `unset` 且無 `NaN` |
| **6. 投資組合再平衡試算** | 4 | 穩健型（20/30/30/20）搭追加 100,000 元之偏離與加減碼試算；目標佔比總和 95% 與 110% 攔截；負現金結餘以 0 計入並標記 `hasNegativeCash`；空資產且追加 0 全數維持不變 |
| **7. 按月複利成長模擬曲線** | 3 | 期初 10 萬＋月投 1 萬＋年化 6%＋10 年按月複利（第 10 年底 1,820,733.14、第 6 年突破百萬）；0% 利率線性成長複利收益為 0；期初即達標（第 0 年）與年限內未達標（`reachYear: null`） |
| **8. 五維財務健康評分引擎** | 3 | 高儲蓄零負債均衡配置獲 `A+` 評級；收支赤字高負債單一集中多項超支觸發 `D` 級與多項警訊；空帳本回傳穩定中性基準 61 分（`C` 級） |
| **合計** | **25** | **涵蓋正常情境、期末基準資料與邊界異常防呆，100% PASS 驗收** |

4. **自動化測試儀表板（`tests.html`）**：
   - 可由主系統頂部導覽列「單元測試套件」一鍵開啟，頁面載入即自動執行全數 25 項測試。
   - 呈現 4 張摘要 KPI 卡（總測試案例數、PASS 數、FAIL 數、通過率與總執行耗時）、總覽狀態橫幅、結果篩選列（全部顯示／僅看 PASS／僅看 FAIL）、「重新執行全部測試」與「返回主系統」按鈕，並分組展開每一項斷言的實際值與預期值。

#### 資料流與安全機制
- 測試資料完全由 `tests.js` 記憶體內建測試夾具提供，純本機離線執行，不連線 Firebase、不讀寫任何真實帳本資料、不發送網路請求。
- 測試儀表板 DOM 渲染全程使用原生 `createElement`／`textContent`／`replaceChildren`，嚴禁 `innerHTML`。

---

## 6. 資料儲存架構（Cloud Firestore ＋ 本機 `localStorage`）

### 6.1 Cloud Firestore 資料結構

```text
ledgers/{ledgerId}
  ├── name: string
  ├── ownerUid: string
  ├── ownerEmail: string (lowercase)
  ├── ownerName: string
  ├── memberEmails: string[] (lowercase emails including ownerEmail)
  ├── roles: map<string, "editor" | "viewer">
  ├── usdRate: number
  ├── monthlyBudget: map (optional)
  │     ├── totalLimit: number (>= 0)
  │     └── categories: map<string, number> (8 大支出分類上限，>= 0)
  ├── createdAt: timestamp
  ├── updatedAt: timestamp
  ├── transactions/{txId}
  │     ├── type: "income" | "expense"
  │     ├── date: "YYYY-MM-DD"
  │     ├── category: string
  │     ├── description: string
  │     ├── amount: number (> 0)
  │     ├── createdAt / updatedAt: timestamp
  ├── stockLots/{lotId}
  │     ├── symbol: string (uppercase)
  │     ├── name: string
  │     ├── market: "TWD" | "USD"
  │     ├── buyDate: "YYYY-MM-DD"
  │     ├── shares: number (> 0)
  │     ├── buyPrice: number (> 0)
  │     ├── currentPrice: number (>= 0)
  │     ├── createdAt / updatedAt: timestamp
  ├── fxHoldings/{fxId}
  │     ├── currency: string
  │     ├── amount: number (> 0)
  │     ├── rate: number (> 0)
  │     ├── note: string
  │     ├── createdAt / updatedAt: timestamp
  ├── liabilities/{liabilityId}
  │     ├── name: string
  │     ├── amount: number (> 0)
  │     ├── source: "installment" | "manual"
  │     ├── note: string
  │     ├── meta: map (optional)
  │     ├── createdAt / updatedAt: timestamp
  └── goals/{goalId}
        ├── name: string (non-empty)
        ├── targetAmount: number (> 0)
        ├── targetDate: string ("YYYY-MM-DD" or "")
        ├── fundingMode: "netWorth" | "totalAssets" | "manual"
        ├── manualAmount: number (>= 0)
        ├── createdAt / updatedAt: timestamp
```

### 6.2 瀏覽器本機 `localStorage` 儲存（不寫入雲端）

| 儲存鍵名 | 用途 | 儲存範圍與安全說明 |
| :--- | :--- | :--- |
| `pf_rebalance_config_v1_{ledgerId}` | 投資組合再平衡目標佔比與預計追加投入金額 | 依帳本 ID 隔離儲存於本機瀏覽器，支援唯讀身分個人化試算 |
| `pf_gemini_api_key_v1` | 使用者自願儲存之 Google Gemini API Key | 僅存於目前瀏覽器本機，絕不寫入程式碼或 Firestore，支援一鍵清除 |

---

## 7. v2.0 完整驗收檢查清單

### 核心基本功能驗收
- [x] Google 登入後自動建立個人帳本並載入即時資料。
- [x] 擁有者可新增 `willy117@gmail.com` 等 Gmail 為 `editor` 或 `viewer`，並即時切換角色與移除。
- [x] `viewer` 檢視他人帳本時，前端隱藏／停用寫入操作且 `firestore.rules` 嚴格拒絕任何雲端寫入。
- [x] 收支紀錄新增、編輯、刪除後，總收入／總支出／現金結餘、兩張 Chart.js 圖表與頂部總資產／淨資產同步更新。
- [x] 同一支股票分批買入正確彙總總股數、加權平均成本、市值、未實現損益與報酬率，美股依美元匯率正確換算台幣，且可展開刪除單筆明細與批次更新市價。
- [x] 外幣部位支援 9 種幣別與自訂匯率即時試算，並計入外幣總市值與總資產。
- [x] 分期試算正確支援本息平均攤還、本金平均攤還與 0% 利率，且可一鍵以總還款金額加入負債項目並連動淨資產。

### 五大擴充功能與工程品質驗收
- [x] **月度分類預算與超支預警**：支援雲端同步總預算與八大支出分類上限、月份切換、三色燈號（`<80%` / `80%–99.9%` / `≥100%`）與超支警示橫幅，`editor` 僅能改預算與匯率、不得改授權名單。
- [x] **資產配置視覺化與再平衡試算**：四大資產甜甜圈圖即時連動，內建三套預設模型與 100% 總和檢核、負現金歸零提示與 `localStorage` 分帳本保存，唯讀身分可自由試算。
- [x] **理財目標追蹤與複利成長模擬**：`goals` 子集合雲端同步，支援連動淨資產／總資產／手動金額，按月複利折線圖含 0% 利率與目標參考線達標年數推算，Chart.js 離線自動降級年度試算表。
- [x] **AI 智慧財務健檢顧問**：免金鑰即時計算五維健康評分與雷達圖；支援 Gemini REST API（`gemini-2.5-flash` / `gemini-2.0-flash`）去識別化診斷、本機金鑰儲存／清除與 20 秒逾時／免金鑰自動降級三段式報告。
- [x] **自動化財務核心單元測試套件**：核心演算法抽離至零依賴 `finance-core.js`，`tests.html` 自動執行 8 大模組共 25 項單元測試且全部 PASS。
- [x] **安全性與跨裝置體驗**：全專案零 `innerHTML` 使用，桌機／平板／手機版面無水平破版，所有 Chart.js 圖表皆具完整離線降級提示。
