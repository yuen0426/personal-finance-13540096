# 個人金融與資產管理系統（Personal Finance & Asset Management System）

- **作者**：翁譽恩（學號：`13540096`）
- **線上網址（GitHub Pages）**：https://yuen0426.github.io/personal-finance-13540096/
- **自動化單元測試套件**：https://yuen0426.github.io/personal-finance-13540096/tests.html
- **產品規格書（v2.0 最終版）**：[docs/PRD.md](./docs/PRD.md)

---

## 一、五大核心基本功能

1. **Google 登入與帳本權限管理（可讀寫／唯讀）**
   - 採用 Firebase Authentication（Google 登入）與 Cloud Firestore 即時同步。
   - 首次登入自動建立個人帳本；擁有者可加入其他 Gmail（如 `willy117@gmail.com`）並設定為 `editor`（可讀寫）或 `viewer`（僅供檢視），支援即時切換角色與移除。
   - 唯讀身分自動隱藏／停用所有寫入控制項，並搭配 `firestore.rules` 進行伺服器端權限與欄位型別阻擋。
2. **收支記錄（含分類）**
   - 支援收入／支出新增、編輯、刪除、類型與分類篩選及關鍵字搜尋，自動彙總總收入、總支出與收支結餘。
3. **報表與互動圖表（Chart.js）**
   - 自動繪製「支出分類佔比甜甜圈圖」與「收入 vs. 支出及各分類支出長條圖」，滑鼠懸停顯示精確金額與佔比；Chart.js 離線時自動啟用純文字統計降級模式。
4. **股票與外幣管理（損益、匯率換算）**
   - 支援台股（TWD）與美股（USD）同標的多次分批買入，自動彙總總股數、加權平均成本、市值、未實現損益與報酬率，美股依帳本美元匯率自動換算台幣；支援展開刪除單筆批次與一鍵更新個股市價。
   - 支援 9 種常用外幣部位（USD / JPY / EUR / GBP / AUD / CNY / HKD / KRW / SGD），內建預設匯率並支援自訂匯率即時試算。
5. **分期試算與資產總覽（總資產、淨資產）**
   - 支援本息平均攤還與本金平均攤還（含 0% 無息分期），即時產出逐期攤還明細表，並可一鍵將「總還款金額（本金＋總利息）」加入負債項目。
   - 頂部 6 張 KPI 卡片即時彙總：收支現金結餘、股票總市值、外幣總市值、總資產、總負債與淨資產。

---

## 二、五大額外擴充功能

6. **月度分類預算管理與超支預警系統**
   - 支援設定每月總預算與八大支出分類上限，並透過 `ledgers/{ledgerId}.monthlyBudget` 雲端即時同步至同帳本協作者。
   - 支援月份切換與自動定位最新支出月份，提供進度條與三色燈號判定（`< 80%` 綠燈安全、`80%–99.9%` 黃燈接近上限、`≥ 100%` 紅燈達上限／超支），超支時於卡片頂部自動展開預警橫幅。
7. **資產配置視覺化與投資組合再平衡試算**
   - 自動彙總現金、台股、美股與外幣台幣市值繪製四大資產配置甜甜圈圖（負現金結餘自動歸零計算並提示），離線時降級為純文字摘要。
   - 內建「穩健型／積極成長型／保守防禦型」三套一鍵配置模型，支援自訂目標佔比（嚴格 100% 總和檢核）與預計追加投入試算，即時算出各類偏離幅度與建議加／減碼金額；設定依帳本 ID 存於本機 `localStorage`，唯讀身分亦可自由試算。
8. **理財目標追蹤與複利成長模擬曲線**
   - 透過 Cloud Firestore `goals` 子集合雲端同步多筆中長期理財目標，支援自動連動「目前淨資產」、「目前總資產」或「手動累積金額」，即時顯示進度條與已達成徽章。
   - 內建「按月複利・期末投入」模擬折線圖（支援一鍵帶入淨資產／總資產、0%～20% 報酬率、1～40 年限與目標金額參考線），自動推算累計投入本金、複利收益與預計達標年數，離線時降級為年度複利試算摘要表。
9. **AI 智慧財務健檢顧問（五維評分雷達圖＋Gemini API＋免金鑰降級）**
   - 免 API Key 即時定量評估「儲蓄能力、負債控管、投資佈局、風險分散度、預算執行紀律」五大維度（0～100 分與 A+～D 評級）並繪製雷達圖（離線降級為橫向長條圖）。
   - 支援串接 Google Gemini REST API（`gemini-2.5-flash` 預設／`gemini-2.0-flash`，附 20 秒逾時保護），送出前嚴格「去識別化」（排除 Email、姓名與成員名單），API Key 僅可選存於本機瀏覽器 `localStorage`（絕不寫入程式碼或 Firestore）。
   - 未填金鑰或 API 連線失敗時自動切換「免金鑰本地定量診斷模式」，產出包含現況亮點、風險警訊與三步驟改善計畫之結構化報告，並支援一鍵複製。
10. **自動化財務核心單元測試套件（25 項單元測試）**
    - 將八大核心財務演算法抽離至零 DOM、零 Firebase 依賴的 `finance-core.js`，供主程式 `app.js` 與測試套件 `tests.js` 共用，確保線上運算與測試邏輯完全一致。
    - 開啟 [tests.html](./tests.html)（或點選主系統頂部「單元測試套件」）即可於瀏覽器自動執行 8 大模組共 25 項單元測試（涵蓋正常情境、期末基準資料與邊界異常檢核），支援 PASS／FAIL 篩選與一鍵重跑。

---

## 三、檔案架構與技術規格

```text
personal-finance-13540096/
├── index.html          # 主系統頁面（頂部導覽、資產總覽、帳本權限、八大功能區塊與頁籤切換）
├── style.css           # 現代卡片式樣式系統、各功能模組與測試儀表板樣式（含 1024px / 680px RWD）
├── finance-core.js     # 純財務核心計算模組（零 DOM、零 Firebase 依賴，八大演算法核心）
├── app.js              # 主應用控制器（Firebase Auth/Firestore 同步、Chart.js 5 種圖表、Gemini API）
├── tests.html          # 自動化財務核心單元測試儀表板入口頁
├── tests.js            # 零依賴測試框架（describe / test / expect）與 25 項核心單元測試案例
├── firestore.rules     # Cloud Firestore 伺服器端權限矩陣與欄位型別安全規則
├── docs/
│   └── PRD.md          # 完整產品規格書（v2.0 最終版）
└── README.md           # 專案說明文件
```

- **純靜態零框架**：原生 HTML / CSS / ES Module JavaScript，免 npm、免建置即可直接部署於 GitHub Pages。
- **雲端與圖表套件**：Firebase Official CDN `v10.14.1`（Authentication + Cloud Firestore）、Chart.js `v4.4.7`（jsDelivr CDN，全圖表皆具離線降級）。
- **安全性設計**：全程禁止使用 `innerHTML`（全面採用 `createElement`、`textContent`、`replaceChildren` 防 XSS）；AI 請求完全去識別化，Gemini API Key 僅存本機 `localStorage`。

---

## 四、Firebase 後台設定提醒

部署至 GitHub Pages 後，請確認於 Firebase Console（專案：`personal-finance-13540096`）完成以下兩項設定：

1. **發佈 Firestore 安全規則**：將專案根目錄下的 `firestore.rules` 完整內容貼至 **Firestore Database → 規則（Rules）** 並點選「發佈」（含 `monthlyBudget` 驗證與 `goals` 子集合權限規則）。
2. **新增授權網域**：至 **Authentication → Settings → Authorized domains** 新增 `yuen0426.github.io`（本機測試時保留 `localhost`）。
