# 個人金融與資產管理系統（Personal Finance & Asset Management System）

- **作者**：翁譽恩（學號：`13540096`）
- **線上網址（GitHub Pages）**：https://yuen0426.github.io/personal-finance-13540096/
- **產品規格書**：[docs/PRD.md](./docs/PRD.md)

## 專案特色與五大核心功能

1. **Google 登入與帳本權限管理（可讀寫／唯讀）**
   - 採用 Firebase Authentication（Google 登入）與 Cloud Firestore 即時同步。
   - 首次登入自動建立個人帳本；擁有者可加入其他 Gmail（如 `willy117@gmail.com`）並設定為 `editor`（可讀寫）或 `viewer`（僅供檢視），支援即時切換角色與移除。
   - 唯讀身分自動隱藏／停用所有寫入控制項，並搭配 `firestore.rules` 進行伺服器端權限阻擋。
2. **收支記錄（含分類）**
   - 支援收入／支出新增、編輯、刪除、類型與分類篩選與關鍵字搜尋，自動彙總總收入、總支出與收支結餘。
3. **報表與互動圖表（Chart.js）**
   - 自動繪製「支出分類佔比甜甜圈圖」與「收入 vs. 支出及各分類支出長條圖」，滑鼠懸停顯示金額與佔比；離線時自動啟用純文字統計降級提示。
4. **股票與外幣管理（損益、匯率換算）**
   - 支援台股（TWD）與美股（USD）同標的多次分批買入，自動彙總總股數、加權平均成本、市值、未實現損益與報酬率，美股依美元匯率自動換算台幣；可展開刪除單筆買入明細並隨時更新市價。
   - 支援多幣別外幣部位（內建 USD / JPY / EUR 等預設匯率並支援自訂匯率即時試算）。
5. **分期試算與資產總覽（總資產、淨資產）**
   - 支援本息平均攤還與本金平均攤還（含 0% 利率），即時產出逐期攤還明細表，並可一鍵將「總還款金額（本金＋總利息）」加入負債項目。
   - 頂部 6 張 KPI 卡片即時彙總：收支現金結餘、股票總市值、外幣總市值、總資產、總負債與淨資產。

## 技術架構

- 純前端靜態網站：`index.html`、`style.css`、`app.js`（ES Module，零框架、零 npm）
- Firebase Official CDN `v10.14.1`（Authentication + Cloud Firestore）
- Chart.js（jsDelivr CDN，附離線降級處理）
- 防 XSS：全程不使用 `innerHTML`，全面採用 `textContent` 與原生 DOM API

## Firebase 後台設定提醒

部署至 GitHub Pages 後，請確認於 Firebase Console（專案：`personal-finance-13540096`）完成以下兩項設定：

1. **發佈 Firestore 安全規則**：將專案根目錄下的 `firestore.rules` 完整內容貼至 **Firestore Database → 規則（Rules）** 並點選「發佈」。
2. **新增授權網域**：至 **Authentication → Settings → Authorized domains** 新增 `yuen0426.github.io`（本機測試時保留 `localhost`）。
