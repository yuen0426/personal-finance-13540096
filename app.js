import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getFirestore,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

// ============================================================================
// 1. Firebase 初始化設定（使用專案公開 firebaseConfig）
// ============================================================================
const firebaseConfig = {
  apiKey: "AIzaSyAEYHyJGColkwTCiOERmbNLxyheDtrEnO8",
  authDomain: "personal-finance-13540096.firebaseapp.com",
  projectId: "personal-finance-13540096",
  storageBucket: "personal-finance-13540096.firebasestorage.app",
  messagingSenderId: "772124977352",
  appId: "1:772124977352:web:7ea467ac6b93eb11761dfd"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

// ============================================================================
// 2. 常數設定
// ============================================================================
const CATEGORIES = {
  income: ["薪資", "獎金", "投資股息", "其他收入"],
  expense: ["餐飲", "交通", "服飾", "娛樂", "禮物", "居住房租", "日用", "其他支出"]
};

const DEFAULT_USD_RATE = 32.5;

const DEFAULT_FX_RATES = {
  USD: 32.5,
  JPY: 0.21,
  EUR: 35.0,
  GBP: 41.0,
  AUD: 21.0,
  CNY: 4.5,
  HKD: 4.15,
  KRW: 0.024,
  SGD: 24.0
};

const FX_LABELS = {
  USD: "美元 (USD)",
  JPY: "日圓 (JPY)",
  EUR: "歐元 (EUR)",
  GBP: "英鎊 (GBP)",
  AUD: "澳幣 (AUD)",
  CNY: "人民幣 (CNY)",
  HKD: "港幣 (HKD)",
  KRW: "韓元 (KRW)",
  SGD: "新加坡幣 (SGD)"
};

const CHART_PALETTE = [
  "#2563eb",
  "#f59e0b",
  "#10b981",
  "#ef4444",
  "#8b5cf6",
  "#06b6d4",
  "#ec4899",
  "#64748b"
];

const ALLOCATION_ASSETS = [
  { key: "cash", label: "收支現金結餘", shortLabel: "現金", color: "#10b981", dotClass: "asset-dot-cash" },
  { key: "twStock", label: "台股", shortLabel: "台股", color: "#2563eb", dotClass: "asset-dot-tw" },
  { key: "usStock", label: "美股", shortLabel: "美股", color: "#8b5cf6", dotClass: "asset-dot-us" },
  { key: "fx", label: "外幣部位", shortLabel: "外幣", color: "#f59e0b", dotClass: "asset-dot-fx" }
];

const REBALANCE_PRESETS = {
  balanced: {
    label: "穩健型",
    targets: { cash: 20, twStock: 30, usStock: 30, fx: 20 }
  },
  growth: {
    label: "積極成長型",
    targets: { cash: 10, twStock: 35, usStock: 45, fx: 10 }
  },
  conservative: {
    label: "保守防禦型",
    targets: { cash: 40, twStock: 20, usStock: 20, fx: 20 }
  }
};

const REBALANCE_STORAGE_PREFIX = "pf_rebalance_config_v1_";

const GOAL_FUNDING_LABELS = {
  netWorth: "連動目前淨資產",
  totalAssets: "連動目前總資產",
  manual: "手動累積金額"
};

const DEFAULT_COMPOUND_PARAMS = {
  principal: 0,
  monthly: 20000,
  annualRate: 6,
  years: 15
};

const GEMINI_API_KEY_STORAGE = "pf_gemini_api_key_v1";
const GEMINI_ALLOWED_MODELS = ["gemini-2.5-flash", "gemini-2.0-flash"];
const GEMINI_TIMEOUT_MS = 20000;
const ADVISOR_DEFAULT_PROMPT = "全面財務健檢與三步驟行動計畫";

function createDefaultRebalanceConfig() {
  return {
    targets: { ...REBALANCE_PRESETS.balanced.targets },
    extraContribution: 0
  };
}

// ============================================================================
// 3. 應用程式狀態
// ============================================================================
const state = {
  user: null,
  userEmail: "",
  ledgers: [],
  activeLedgerId: null,
  activeRole: "viewer", // 'owner' | 'editor' | 'viewer'
  transactions: [],
  stockLots: [],
  fxHoldings: [],
  liabilities: [],
  goals: [],
  compoundGoalRef: "none",
  expandedHoldings: new Set(),
  lastInstallmentResult: null,
  budgetMonth: "",
  budgetMonthUserSelected: false,
  budgetEditOpen: false,
  rebalanceConfig: createDefaultRebalanceConfig(),
  advisorLoading: false,
  advisorAbortController: null,
  advisorRequestId: 0,
  advisorLastReportText: "",
  advisorLastHealth: null,
  charts: {
    doughnut: null,
    bar: null,
    allocation: null,
    compound: null,
    advisorRadar: null
  },
  unsubscribers: {
    ledgers: null,
    subcollections: []
  }
};

// ============================================================================
// 4. DOM 元素快取
// ============================================================================
const dom = {
  loadingState: document.getElementById("loadingState"),
  authGate: document.getElementById("authGate"),
  authErrorMsg: document.getElementById("authErrorMsg"),
  appContent: document.getElementById("appContent"),
  toastContainer: document.getElementById("toastContainer"),

  headerSignInBtn: document.getElementById("headerSignInBtn"),
  heroSignInBtn: document.getElementById("heroSignInBtn"),
  signOutBtn: document.getElementById("signOutBtn"),
  topbarAdvisorJumpBtn: document.getElementById("topbarAdvisorJumpBtn"),
  topbarGoalsJumpBtn: document.getElementById("topbarGoalsJumpBtn"),
  userInfoBox: document.getElementById("userInfoBox"),
  userAvatar: document.getElementById("userAvatar"),
  userName: document.getElementById("userName"),
  userEmail: document.getElementById("userEmail"),

  readonlyBanner: document.getElementById("readonlyBanner"),

  // KPI 資產總覽
  overviewUsdRate: document.getElementById("overviewUsdRate"),
  kpiCash: document.getElementById("kpiCash"),
  kpiCashSub: document.getElementById("kpiCashSub"),
  kpiStock: document.getElementById("kpiStock"),
  kpiStockSub: document.getElementById("kpiStockSub"),
  kpiFx: document.getElementById("kpiFx"),
  kpiFxSub: document.getElementById("kpiFxSub"),
  kpiTotalAssets: document.getElementById("kpiTotalAssets"),
  kpiLiabilities: document.getElementById("kpiLiabilities"),
  kpiLiabilitiesSub: document.getElementById("kpiLiabilitiesSub"),
  kpiNetWorth: document.getElementById("kpiNetWorth"),
  kpiNetWorthSub: document.getElementById("kpiNetWorthSub"),

  // 帳本與權限
  ledgerSelect: document.getElementById("ledgerSelect"),
  ledgerOwnerName: document.getElementById("ledgerOwnerName"),
  ledgerOwnerEmail: document.getElementById("ledgerOwnerEmail"),
  roleBadge: document.getElementById("roleBadge"),
  ownerSharePanel: document.getElementById("ownerSharePanel"),
  shareForm: document.getElementById("shareForm"),
  shareEmailInput: document.getElementById("shareEmailInput"),
  shareRoleSelect: document.getElementById("shareRoleSelect"),
  memberTableBody: document.getElementById("memberTableBody"),
  memberEmptyState: document.getElementById("memberEmptyState"),

  // 模組切換
  tabButtons: Array.from(document.querySelectorAll(".tab-btn")),
  moduleSections: Array.from(document.querySelectorAll(".module-section")),

  // AI 智慧財務健檢顧問
  advisorSection: document.getElementById("advisorSection"),
  advisorTotalScoreChip: document.getElementById("advisorTotalScoreChip"),
  advisorGradeChip: document.getElementById("advisorGradeChip"),
  advisorScoreValue: document.getElementById("advisorScoreValue"),
  advisorScoreTitle: document.getElementById("advisorScoreTitle"),
  advisorGradeBadge: document.getElementById("advisorGradeBadge"),
  advisorScoreSummary: document.getElementById("advisorScoreSummary"),
  advisorRadarOfflineNotice: document.getElementById("advisorRadarOfflineNotice"),
  advisorRadarFallback: document.getElementById("advisorRadarFallback"),
  advisorRadarCard: document.getElementById("advisorRadarCard"),
  advisorRadarCanvas: document.getElementById("advisorRadarCanvas"),
  advisorDimensionsList: document.getElementById("advisorDimensionsList"),
  advisorForm: document.getElementById("advisorForm"),
  advisorApiKeyInput: document.getElementById("advisorApiKeyInput"),
  advisorSaveKeyBtn: document.getElementById("advisorSaveKeyBtn"),
  advisorClearKeyBtn: document.getElementById("advisorClearKeyBtn"),
  advisorKeyStatus: document.getElementById("advisorKeyStatus"),
  advisorModelSelect: document.getElementById("advisorModelSelect"),
  advisorQuickChips: Array.from(document.querySelectorAll(".advisor-quick-chip")),
  advisorPromptInput: document.getElementById("advisorPromptInput"),
  advisorRunBtn: document.getElementById("advisorRunBtn"),
  advisorStatusNotice: document.getElementById("advisorStatusNotice"),
  advisorResultPlaceholder: document.getElementById("advisorResultPlaceholder"),
  advisorResultCard: document.getElementById("advisorResultCard"),
  advisorResultBadge: document.getElementById("advisorResultBadge"),
  advisorResultTime: document.getElementById("advisorResultTime"),
  advisorCopyBtn: document.getElementById("advisorCopyBtn"),
  advisorResultBody: document.getElementById("advisorResultBody"),

  // 資產配置與再平衡
  allocationEffectiveTotal: document.getElementById("allocationEffectiveTotal"),
  allocationTargetTotal: document.getElementById("allocationTargetTotal"),
  allocationUsdRate: document.getElementById("allocationUsdRate"),
  allocationNegCashNotice: document.getElementById("allocationNegCashNotice"),
  allocationNegCashText: document.getElementById("allocationNegCashText"),
  allocationOfflineNotice: document.getElementById("allocationOfflineNotice"),
  allocationTextFallback: document.getElementById("allocationTextFallback"),
  allocationChartCard: document.getElementById("allocationChartCard"),
  allocationDoughnutCanvas: document.getElementById("allocationDoughnutCanvas"),
  allocationChartEmpty: document.getElementById("allocationChartEmpty"),
  allocationBreakdownList: document.getElementById("allocationBreakdownList"),
  rebalancePresetButtons: Array.from(document.querySelectorAll(".preset-btn")),
  rebalanceForm: document.getElementById("rebalanceForm"),
  rebalanceTargetInputs: {
    cash: document.getElementById("rebalanceTargetCash"),
    twStock: document.getElementById("rebalanceTargetTwStock"),
    usStock: document.getElementById("rebalanceTargetUsStock"),
    fx: document.getElementById("rebalanceTargetFx")
  },
  rebalanceExtraInput: document.getElementById("rebalanceExtraInput"),
  rebalanceSumStatus: document.getElementById("rebalanceSumStatus"),
  rebalanceInvalidNotice: document.getElementById("rebalanceInvalidNotice"),
  rebalanceTableWrap: document.getElementById("rebalanceTableWrap"),
  rebalanceTableBody: document.getElementById("rebalanceTableBody"),
  rebalanceZeroHint: document.getElementById("rebalanceZeroHint"),

  // 理財目標追蹤與複利成長模擬
  goalsSection: document.getElementById("goalsSection"),
  goalsCountSummary: document.getElementById("goalsCountSummary"),
  goalsAchievedSummary: document.getElementById("goalsAchievedSummary"),
  goalForm: document.getElementById("goalForm"),
  goalEditId: document.getElementById("goalEditId"),
  goalName: document.getElementById("goalName"),
  goalTargetAmount: document.getElementById("goalTargetAmount"),
  goalTargetDate: document.getElementById("goalTargetDate"),
  goalFundingMode: document.getElementById("goalFundingMode"),
  goalManualAmountGroup: document.getElementById("goalManualAmountGroup"),
  goalManualAmount: document.getElementById("goalManualAmount"),
  goalLinkedPreviewGroup: document.getElementById("goalLinkedPreviewGroup"),
  goalLinkedPreview: document.getElementById("goalLinkedPreview"),
  goalSubmitBtn: document.getElementById("goalSubmitBtn"),
  goalCancelEditBtn: document.getElementById("goalCancelEditBtn"),
  goalCardsGrid: document.getElementById("goalCardsGrid"),
  goalEmptyState: document.getElementById("goalEmptyState"),

  compoundForm: document.getElementById("compoundForm"),
  compoundPrincipal: document.getElementById("compoundPrincipal"),
  fillPrincipalNetWorthBtn: document.getElementById("fillPrincipalNetWorthBtn"),
  fillPrincipalTotalAssetsBtn: document.getElementById("fillPrincipalTotalAssetsBtn"),
  compoundMonthly: document.getElementById("compoundMonthly"),
  compoundAnnualRate: document.getElementById("compoundAnnualRate"),
  compoundYears: document.getElementById("compoundYears"),
  compoundGoalRefSelect: document.getElementById("compoundGoalRefSelect"),
  compoundGoalAmountInput: document.getElementById("compoundGoalAmountInput"),
  compoundInvalidNotice: document.getElementById("compoundInvalidNotice"),
  compoundFinalBalance: document.getElementById("compoundFinalBalance"),
  compoundFinalSub: document.getElementById("compoundFinalSub"),
  compoundTotalPrincipal: document.getElementById("compoundTotalPrincipal"),
  compoundPrincipalSub: document.getElementById("compoundPrincipalSub"),
  compoundTotalGain: document.getElementById("compoundTotalGain"),
  compoundGainSub: document.getElementById("compoundGainSub"),
  compoundReachYear: document.getElementById("compoundReachYear"),
  compoundReachSub: document.getElementById("compoundReachSub"),
  compoundOfflineNotice: document.getElementById("compoundOfflineNotice"),
  compoundChartCard: document.getElementById("compoundChartCard"),
  compoundLineCanvas: document.getElementById("compoundLineCanvas"),
  compoundFallbackTableWrap: document.getElementById("compoundFallbackTableWrap"),
  compoundFallbackTableBody: document.getElementById("compoundFallbackTableBody"),

  // 收支記錄
  txForm: document.getElementById("txForm"),
  txEditId: document.getElementById("txEditId"),
  txType: document.getElementById("txType"),
  txDate: document.getElementById("txDate"),
  txCategory: document.getElementById("txCategory"),
  txDesc: document.getElementById("txDesc"),
  txAmount: document.getElementById("txAmount"),
  txSubmitBtn: document.getElementById("txSubmitBtn"),
  txCancelEditBtn: document.getElementById("txCancelEditBtn"),
  txTotalIncome: document.getElementById("txTotalIncome"),
  txTotalExpense: document.getElementById("txTotalExpense"),
  txBalance: document.getElementById("txBalance"),
  txFilterType: document.getElementById("txFilterType"),
  txFilterCategory: document.getElementById("txFilterCategory"),
  txSearchInput: document.getElementById("txSearchInput"),
  txTableBody: document.getElementById("txTableBody"),
  txEmptyState: document.getElementById("txEmptyState"),

  // 圖表
  chartOfflineNotice: document.getElementById("chartOfflineNotice"),
  chartTextFallback: document.getElementById("chartTextFallback"),
  chartsGrid: document.getElementById("chartsGrid"),
  expenseDoughnutCanvas: document.getElementById("expenseDoughnutCanvas"),
  expenseChartEmpty: document.getElementById("expenseChartEmpty"),
  incomeExpenseBarCanvas: document.getElementById("incomeExpenseBarCanvas"),
  barChartEmpty: document.getElementById("barChartEmpty"),

  // 月度預算與超支預警
  budgetAlertBanner: document.getElementById("budgetAlertBanner"),
  budgetAlertSummary: document.getElementById("budgetAlertSummary"),
  budgetAlertList: document.getElementById("budgetAlertList"),
  budgetMonthInput: document.getElementById("budgetMonthInput"),
  toggleBudgetEditBtn: document.getElementById("toggleBudgetEditBtn"),
  budgetForm: document.getElementById("budgetForm"),
  budgetCatSumPreview: document.getElementById("budgetCatSumPreview"),
  budgetTotalLimitInput: document.getElementById("budgetTotalLimitInput"),
  budgetCategoryInputs: document.getElementById("budgetCategoryInputs"),
  saveBudgetBtn: document.getElementById("saveBudgetBtn"),
  cancelBudgetEditBtn: document.getElementById("cancelBudgetEditBtn"),
  budgetTotalOverview: document.getElementById("budgetTotalOverview"),
  budgetCategoryGrid: document.getElementById("budgetCategoryGrid"),
  budgetCatInputMap: new Map(),

  // 股票管理
  usdRateForm: document.getElementById("usdRateForm"),
  usdRateInput: document.getElementById("usdRateInput"),
  saveUsdRateBtn: document.getElementById("saveUsdRateBtn"),
  stockTotalCostTwd: document.getElementById("stockTotalCostTwd"),
  stockTotalValueTwd: document.getElementById("stockTotalValueTwd"),
  stockTotalPnlTwd: document.getElementById("stockTotalPnlTwd"),
  stockTotalPnlChip: document.getElementById("stockTotalPnlChip"),
  stockLotForm: document.getElementById("stockLotForm"),
  stockMarket: document.getElementById("stockMarket"),
  stockSymbol: document.getElementById("stockSymbol"),
  stockName: document.getElementById("stockName"),
  stockBuyDate: document.getElementById("stockBuyDate"),
  stockShares: document.getElementById("stockShares"),
  stockBuyPrice: document.getElementById("stockBuyPrice"),
  stockCurrentPrice: document.getElementById("stockCurrentPrice"),
  stockHoldingsContainer: document.getElementById("stockHoldingsContainer"),
  stockEmptyState: document.getElementById("stockEmptyState"),

  // 外幣資產
  fxTotalTwd: document.getElementById("fxTotalTwd"),
  fxForm: document.getElementById("fxForm"),
  fxEditId: document.getElementById("fxEditId"),
  fxCurrency: document.getElementById("fxCurrency"),
  fxAmount: document.getElementById("fxAmount"),
  fxRate: document.getElementById("fxRate"),
  fxNote: document.getElementById("fxNote"),
  fxPreviewTwd: document.getElementById("fxPreviewTwd"),
  fxSubmitBtn: document.getElementById("fxSubmitBtn"),
  fxCancelEditBtn: document.getElementById("fxCancelEditBtn"),
  fxTableBody: document.getElementById("fxTableBody"),
  fxEmptyState: document.getElementById("fxEmptyState"),

  // 分期試算與負債
  installmentForm: document.getElementById("installmentForm"),
  instName: document.getElementById("instName"),
  instPrincipal: document.getElementById("instPrincipal"),
  instMonths: document.getElementById("instMonths"),
  instRate: document.getElementById("instRate"),
  instMethod: document.getElementById("instMethod"),
  instMonthlyLabel: document.getElementById("instMonthlyLabel"),
  instMonthlyPayment: document.getElementById("instMonthlyPayment"),
  instTotalInterest: document.getElementById("instTotalInterest"),
  instTotalPayment: document.getElementById("instTotalPayment"),
  addInstallmentLiabilityBtn: document.getElementById("addInstallmentLiabilityBtn"),
  toggleScheduleBtn: document.getElementById("toggleScheduleBtn"),
  scheduleWrap: document.getElementById("scheduleWrap"),
  amortizationTableBody: document.getElementById("amortizationTableBody"),

  liabTotalDisplay: document.getElementById("liabTotalDisplay"),
  liabilityForm: document.getElementById("liabilityForm"),
  liabName: document.getElementById("liabName"),
  liabAmount: document.getElementById("liabAmount"),
  liabNote: document.getElementById("liabNote"),
  liabilityTableBody: document.getElementById("liabilityTableBody"),
  liabilityEmptyState: document.getElementById("liabilityEmptyState")
};

// ============================================================================
// 5. 安全 DOM 建構與格式化工具（全程不使用 innerHTML）
// ============================================================================
function createEl(tag, options = {}, children = []) {
  const node = document.createElement(tag);
  if (options.className) {
    node.className = options.className;
  }
  if (options.text !== undefined) {
    node.textContent = String(options.text);
  }
  if (options.attrs) {
    for (const [key, val] of Object.entries(options.attrs)) {
      if (val !== undefined && val !== null) {
        node.setAttribute(key, String(val));
      }
    }
  }
  if (options.on) {
    for (const [evt, handler] of Object.entries(options.on)) {
      node.addEventListener(evt, handler);
    }
  }
  for (const child of children) {
    if (child === null || child === undefined) continue;
    if (typeof child === "string" || typeof child === "number") {
      node.appendChild(document.createTextNode(String(child)));
    } else {
      node.appendChild(child);
    }
  }
  return node;
}

function getTodayDateString() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getCurrentMonthString() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function extractMonthFromDate(dateStr) {
  const text = String(dateStr || "").trim();
  return /^\d{4}-\d{2}/.test(text) ? text.slice(0, 7) : null;
}

function normalizeEmail(raw) {
  return String(raw || "").trim().toLowerCase();
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function formatTwd(value, showSign = false) {
  const num = Number(value) || 0;
  const absFormatted = Math.round(Math.abs(num)).toLocaleString("zh-TW");
  if (num < 0) return `-NT$ ${absFormatted}`;
  if (showSign && num > 0) return `+NT$ ${absFormatted}`;
  return `NT$ ${absFormatted}`;
}

function formatCurrency(value, currency, digits = 2, showSign = false) {
  const num = Number(value) || 0;
  const absFormatted = Math.abs(num).toLocaleString("zh-TW", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  });
  const prefix = currency === "USD" ? "US$ " : currency === "TWD" ? "NT$ " : `${currency} `;
  if (num < 0) return `-${prefix}${absFormatted}`;
  if (showSign && num > 0) return `+${prefix}${absFormatted}`;
  return `${prefix}${absFormatted}`;
}

function formatNumber(value, maxDigits = 4) {
  const num = Number(value) || 0;
  return num.toLocaleString("zh-TW", {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDigits
  });
}

function formatPercent(value) {
  const num = Number(value) || 0;
  const sign = num > 0 ? "+" : "";
  return `${sign}${num.toFixed(2)}%`;
}

function showToast(message, type = "default") {
  const className = type === "success" ? "toast toast-success" : type === "error" ? "toast toast-error" : "toast";
  const toast = createEl("div", { className, text: message });
  dom.toastContainer.appendChild(toast);
  window.setTimeout(() => {
    toast.remove();
  }, 3400);
}

function getActiveLedger() {
  return state.ledgers.find((l) => l.id === state.activeLedgerId) || null;
}

function getUsdRate() {
  const ledger = getActiveLedger();
  const rate = Number(ledger?.usdRate);
  return Number.isFinite(rate) && rate > 0 ? rate : DEFAULT_USD_RATE;
}

function getRoleForLedger(ledger) {
  if (!ledger || !state.user) return "viewer";
  if (ledger.ownerUid === state.user.uid || normalizeEmail(ledger.ownerEmail) === state.userEmail) {
    return "owner";
  }
  const role = ledger.roles?.[state.userEmail];
  if (role === "editor") return "editor";
  if (role === "viewer") return "viewer";
  return "viewer";
}

function canWrite() {
  return state.activeRole === "owner" || state.activeRole === "editor";
}

function setSignedValueStyle(element, value) {
  element.classList.remove("text-positive", "text-negative");
  if (value > 0) element.classList.add("text-positive");
  else if (value < 0) element.classList.add("text-negative");
}

// ============================================================================
// 6. Google 驗證與帳本訂閱生命週期
// ============================================================================
function cleanupLedgerListeners() {
  if (state.unsubscribers.ledgers) {
    state.unsubscribers.ledgers();
    state.unsubscribers.ledgers = null;
  }
  cleanupSubcollectionListeners();
}

function cleanupSubcollectionListeners() {
  for (const unsub of state.unsubscribers.subcollections) {
    if (typeof unsub === "function") unsub();
  }
  state.unsubscribers.subcollections = [];
}

async function handleGoogleSignIn() {
  dom.authErrorMsg.classList.add("hidden");
  dom.authErrorMsg.textContent = "";
  try {
    await signInWithPopup(auth, googleProvider);
  } catch (err) {
    let msg = "Google 登入失敗，請稍後再試。";
    if (err.code === "auth/popup-closed-by-user") {
      msg = "登入視窗已關閉，請重新點選 Google 登入。";
    } else if (err.code === "auth/popup-blocked") {
      msg = "瀏覽器封鎖了彈出式視窗，請允許此網站彈出視窗後再試。";
    } else if (err.code === "auth/unauthorized-domain") {
      msg = "目前網域尚未加入 Firebase Authentication 授權網域，請至 Firebase Console 新增授權網域。";
    } else if (err.message) {
      msg = `登入失敗：${err.message}`;
    }
    dom.authErrorMsg.textContent = msg;
    dom.authErrorMsg.classList.remove("hidden");
    showToast(msg, "error");
  }
}

async function handleSignOut() {
  try {
    cleanupLedgerListeners();
    await signOut(auth);
    showToast("已登出系統");
  } catch (err) {
    showToast(`登出失敗：${err.message}`, "error");
  }
}

async function ensurePersonalLedger(user) {
  const email = normalizeEmail(user.email);
  const displayName = (user.displayName || email.split("@")[0] || "使用者").trim();
  const ledgerRef = doc(db, "ledgers", user.uid);
  const snap = await getDoc(ledgerRef);

  if (!snap.exists()) {
    await setDoc(ledgerRef, {
      name: `${displayName}的個人帳本`,
      ownerUid: user.uid,
      ownerEmail: email,
      ownerName: displayName,
      memberEmails: [email],
      roles: {},
      usdRate: DEFAULT_USD_RATE,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  }
}

function subscribeUserLedgers(user) {
  cleanupLedgerListeners();
  const email = normalizeEmail(user.email);
  const q = query(collection(db, "ledgers"), where("memberEmails", "array-contains", email));

  state.unsubscribers.ledgers = onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
      list.sort((a, b) => {
        const aOwn = a.ownerUid === user.uid ? 0 : 1;
        const bOwn = b.ownerUid === user.uid ? 0 : 1;
        if (aOwn !== bOwn) return aOwn - bOwn;
        return String(a.name || "").localeCompare(String(b.name || ""), "zh-Hant");
      });

      state.ledgers = list;

      const stillExists = state.activeLedgerId && list.some((l) => l.id === state.activeLedgerId);
      const nextId = stillExists
        ? state.activeLedgerId
        : (list.find((l) => l.ownerUid === user.uid)?.id || list[0]?.id || null);

      const ledgerChanged = nextId !== state.activeLedgerId;
      if (state.activeLedgerId && !stillExists && nextId) {
        showToast("先前檢視的帳本已移除或權限變更，已切換回你的個人帳本");
      }

      state.activeLedgerId = nextId;
      const activeLedger = getActiveLedger();
      state.activeRole = getRoleForLedger(activeLedger);

      renderLedgerPanel();
      applyPermissionUI();

      if (ledgerChanged && nextId) {
        state.budgetMonthUserSelected = false;
        setBudgetEditOpen(false);
        loadRebalanceConfigForLedger(nextId);
        resetEditForms();
        resetAdvisorDiagnosticState();
        subscribeActiveLedgerData(nextId);
        renderAllocationSection();
        renderAdvisorHealth();
      } else {
        // 帳本文件本身（例如 usdRate、monthlyBudget 或權限）更新時同步畫面
        syncUsdRateUI();
        if (!state.budgetEditOpen) {
          populateBudgetForm();
        }
        renderBudgetSection();
        renderStocks();
        renderAllocationSection();
        renderGoalsSection();
        renderAdvisorHealth();
        renderOverview();
      }
    },
    (error) => {
      console.error("讀取帳本列表失敗:", error);
      showToast("無法讀取帳本列表，請確認 Firestore 安全規則已正確發佈。", "error");
    }
  );
}

function subscribeActiveLedgerData(ledgerId) {
  cleanupSubcollectionListeners();
  state.transactions = [];
  state.stockLots = [];
  state.fxHoldings = [];
  state.liabilities = [];
  state.goals = [];
  state.compoundGoalRef = "none";
  if (dom.compoundGoalAmountInput) {
    dom.compoundGoalAmountInput.value = "";
  }
  state.expandedHoldings.clear();

  syncUsdRateUI();
  renderGoalsSection();
  renderAdvisorHealth();

  const onSubError = (label) => (err) => {
    console.error(`讀取 ${label} 失敗:`, err);
    showToast(`讀取${label}失敗，請確認權限設定。`, "error");
  };

  const unsubTx = onSnapshot(
    collection(db, "ledgers", ledgerId, "transactions"),
    (snap) => {
      state.transactions = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => {
          const cmp = String(b.date || "").localeCompare(String(a.date || ""));
          if (cmp !== 0) return cmp;
          const aTime = a.createdAt?.toMillis?.() || 0;
          const bTime = b.createdAt?.toMillis?.() || 0;
          return bTime - aTime;
        });
      if (!state.budgetMonthUserSelected) {
        state.budgetMonth = getDefaultBudgetMonth();
      }
      renderTransactions();
      renderCharts();
      renderBudgetSection();
      renderAllocationSection();
      renderGoalsSection();
      renderAdvisorHealth();
      renderOverview();
    },
    onSubError("收支記錄")
  );

  const unsubStocks = onSnapshot(
    collection(db, "ledgers", ledgerId, "stockLots"),
    (snap) => {
      state.stockLots = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => {
          const cmp = String(b.buyDate || "").localeCompare(String(a.buyDate || ""));
          if (cmp !== 0) return cmp;
          const aTime = a.createdAt?.toMillis?.() || 0;
          const bTime = b.createdAt?.toMillis?.() || 0;
          return bTime - aTime;
        });
      renderStocks();
      renderAllocationSection();
      renderGoalsSection();
      renderAdvisorHealth();
      renderOverview();
    },
    onSubError("股票持倉")
  );

  const unsubFx = onSnapshot(
    collection(db, "ledgers", ledgerId, "fxHoldings"),
    (snap) => {
      state.fxHoldings = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => String(a.currency || "").localeCompare(String(b.currency || "")));
      renderFxHoldings();
      renderAllocationSection();
      renderGoalsSection();
      renderAdvisorHealth();
      renderOverview();
    },
    onSubError("外幣部位")
  );

  const unsubLiab = onSnapshot(
    collection(db, "ledgers", ledgerId, "liabilities"),
    (snap) => {
      state.liabilities = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => {
          const aTime = a.createdAt?.toMillis?.() || 0;
          const bTime = b.createdAt?.toMillis?.() || 0;
          return bTime - aTime;
        });
      renderLiabilities();
      renderGoalsSection();
      renderAdvisorHealth();
      renderOverview();
    },
    onSubError("負債項目")
  );

  const unsubGoals = onSnapshot(
    collection(db, "ledgers", ledgerId, "goals"),
    (snap) => {
      state.goals = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => {
          const aTime = a.createdAt?.toMillis?.() || 0;
          const bTime = b.createdAt?.toMillis?.() || 0;
          return bTime - aTime;
        });
      renderGoalsSection();
      renderAdvisorHealth();
    },
    onSubError("理財目標")
  );

  state.unsubscribers.subcollections = [unsubTx, unsubStocks, unsubFx, unsubLiab, unsubGoals];
}

// ============================================================================
// 7. 權限控制與帳本切換 UI
// ============================================================================
function applyPermissionUI() {
  const isReadOnly = !canWrite();
  document.body.classList.toggle("is-readonly", isReadOnly);
  dom.readonlyBanner.classList.toggle("hidden", !isReadOnly);

  // 停用／啟用所有寫入表單中的控制項（雙重防護）
  const writeContainers = document.querySelectorAll('[data-write-only="true"]');
  writeContainers.forEach((container) => {
    if (container.tagName === "BUTTON") {
      container.disabled = isReadOnly;
    } else {
      container.querySelectorAll("input, select, button, textarea").forEach((ctrl) => {
        ctrl.disabled = isReadOnly;
      });
    }
  });
  dom.usdRateInput.disabled = isReadOnly;
  if (isReadOnly) {
    setBudgetEditOpen(false);
  }

  // 重新渲染含操作按鈕的清單
  renderTransactions();
  renderBudgetSection();
  renderGoalsSection();
  renderStocks();
  renderFxHoldings();
  renderLiabilities();
}

function renderLedgerPanel() {
  const activeLedger = getActiveLedger();

  // 更新帳本下拉選單
  const options = state.ledgers.map((ledger) => {
    const role = getRoleForLedger(ledger);
    const tag = role === "owner" ? "我的帳本" : role === "editor" ? "他人分享・可讀寫" : "他人分享・唯讀";
    return createEl("option", {
      text: `${ledger.name || ledger.ownerEmail}（${tag}）`,
      attrs: { value: ledger.id }
    });
  });
  dom.ledgerSelect.replaceChildren(...options);
  if (state.activeLedgerId) {
    dom.ledgerSelect.value = state.activeLedgerId;
  }

  if (!activeLedger) return;

  dom.ledgerOwnerName.textContent = activeLedger.ownerName || "帳本擁有者";
  dom.ledgerOwnerEmail.textContent = activeLedger.ownerEmail || "-";

  // 權限徽章
  dom.roleBadge.className = "badge";
  if (state.activeRole === "owner") {
    dom.roleBadge.classList.add("badge-owner");
    dom.roleBadge.textContent = "目前權限：擁有者（可讀寫與管理授權）";
  } else if (state.activeRole === "editor") {
    dom.roleBadge.classList.add("badge-editor");
    dom.roleBadge.textContent = "目前權限：可讀寫（editor）";
  } else {
    dom.roleBadge.classList.add("badge-viewer");
    dom.roleBadge.textContent = "目前權限：唯讀（viewer）";
  }

  // 擁有者授權面板
  const isOwner = state.activeRole === "owner";
  dom.ownerSharePanel.classList.toggle("hidden", !isOwner);
  if (isOwner) {
    renderMemberTable(activeLedger);
  }
}

function renderMemberTable(ledger) {
  const roles = ledger.roles && typeof ledger.roles === "object" ? ledger.roles : {};
  const entries = Object.entries(roles).sort((a, b) => a[0].localeCompare(b[0]));

  if (entries.length === 0) {
    dom.memberTableBody.replaceChildren();
    dom.memberEmptyState.classList.remove("hidden");
    return;
  }

  dom.memberEmptyState.classList.add("hidden");
  const rows = entries.map(([email, role]) => {
    const roleSelect = createEl(
      "select",
      {
        className: "form-control input-sm",
        attrs: { "aria-label": `變更 ${email} 的權限` },
        on: {
          change: (e) => handleChangeMemberRole(email, e.target.value)
        }
      },
      [
        createEl("option", { text: "可讀寫 (editor)", attrs: { value: "editor" } }),
        createEl("option", { text: "僅供檢視 (viewer)", attrs: { value: "viewer" } })
      ]
    );
    roleSelect.value = role === "editor" ? "editor" : "viewer";

    const removeBtn = createEl("button", {
      className: "btn btn-danger-outline btn-sm",
      text: "移除授權",
      attrs: { type: "button" },
      on: { click: () => handleRemoveMember(email) }
    });

    return createEl("tr", {}, [
      createEl("td", { text: email }),
      createEl("td", {}, [roleSelect]),
      createEl("td", { className: "text-right" }, [removeBtn])
    ]);
  });

  dom.memberTableBody.replaceChildren(...rows);
}

// 注意：更新 roles 時必須整包寫入完整 roles 物件，不可使用 'roles.' + email 點號路徑！
async function saveLedgerRoles(ledger, nextRoles) {
  const ownerEmail = normalizeEmail(ledger.ownerEmail);
  const nextMemberEmails = Array.from(new Set([ownerEmail, ...Object.keys(nextRoles)]));
  await updateDoc(doc(db, "ledgers", ledger.id), {
    roles: nextRoles,
    memberEmails: nextMemberEmails,
    updatedAt: serverTimestamp()
  });
}

async function handleShareSubmit(event) {
  event.preventDefault();
  const ledger = getActiveLedger();
  if (!ledger || state.activeRole !== "owner") {
    showToast("僅帳本擁有者可管理授權名單", "error");
    return;
  }

  const email = normalizeEmail(dom.shareEmailInput.value);
  const role = dom.shareRoleSelect.value === "viewer" ? "viewer" : "editor";

  if (!isValidEmail(email)) {
    showToast("請輸入有效的 Gmail 電子郵件格式", "error");
    return;
  }
  if (email === normalizeEmail(ledger.ownerEmail)) {
    showToast("您已是此帳本的擁有者，無須重複加入授權名單", "error");
    return;
  }

  const nextRoles = { ...(ledger.roles || {}), [email]: role };
  try {
    await saveLedgerRoles(ledger, nextRoles);
    dom.shareEmailInput.value = "";
    showToast(`已將 ${email} 設為「${role === "editor" ? "可讀寫" : "唯讀"}」`, "success");
  } catch (err) {
    console.error("更新授權失敗:", err);
    showToast(`更新授權失敗：${err.message}`, "error");
  }
}

async function handleChangeMemberRole(email, newRole) {
  const ledger = getActiveLedger();
  if (!ledger || state.activeRole !== "owner") return;
  const normalizedRole = newRole === "viewer" ? "viewer" : "editor";
  const nextRoles = { ...(ledger.roles || {}), [email]: normalizedRole };
  try {
    await saveLedgerRoles(ledger, nextRoles);
    showToast(`已切換 ${email} 為「${normalizedRole === "editor" ? "可讀寫" : "唯讀"}」`, "success");
  } catch (err) {
    showToast(`切換角色失敗：${err.message}`, "error");
  }
}

async function handleRemoveMember(email) {
  const ledger = getActiveLedger();
  if (!ledger || state.activeRole !== "owner") return;
  const nextRoles = { ...(ledger.roles || {}) };
  delete nextRoles[email];
  try {
    await saveLedgerRoles(ledger, nextRoles);
    showToast(`已移除 ${email} 的帳本存取權限`, "success");
  } catch (err) {
    showToast(`移除授權失敗：${err.message}`, "error");
  }
}

// ============================================================================
// 8. 資產總覽儀表板（頂部 6 張 KPI 卡片）
// ============================================================================
function computeTxSummary() {
  let totalIncome = 0;
  let totalExpense = 0;
  for (const tx of state.transactions) {
    const amount = Number(tx.amount) || 0;
    if (tx.type === "income") totalIncome += amount;
    else if (tx.type === "expense") totalExpense += amount;
  }
  return {
    totalIncome,
    totalExpense,
    balance: totalIncome - totalExpense
  };
}

function aggregateStockHoldings() {
  const usdRate = getUsdRate();
  const map = new Map();

  for (const lot of state.stockLots) {
    const market = lot.market === "USD" ? "USD" : "TWD";
    const symbol = String(lot.symbol || "").trim().toUpperCase();
    if (!symbol) continue;
    const key = `${market}::${symbol}`;

    if (!map.has(key)) {
      map.set(key, {
        key,
        market,
        symbol,
        name: lot.name || symbol,
        lots: [],
        totalShares: 0,
        totalCostNative: 0,
        currentPrice: Number(lot.currentPrice) || 0,
        latestUpdateMs: -1
      });
    }

    const entry = map.get(key);
    const shares = Number(lot.shares) || 0;
    const buyPrice = Number(lot.buyPrice) || 0;
    const curPrice = Number(lot.currentPrice);
    const updatedMs = lot.updatedAt?.toMillis?.() || lot.createdAt?.toMillis?.() || 0;

    entry.lots.push(lot);
    entry.totalShares += shares;
    entry.totalCostNative += shares * buyPrice;

    if (updatedMs >= entry.latestUpdateMs && Number.isFinite(curPrice)) {
      entry.latestUpdateMs = updatedMs;
      entry.currentPrice = curPrice;
      if (lot.name) entry.name = lot.name;
    }
  }

  const holdings = Array.from(map.values()).map((h) => {
    const avgCostNative = h.totalShares > 0 ? h.totalCostNative / h.totalShares : 0;
    const marketValueNative = h.totalShares * h.currentPrice;
    const pnlNative = marketValueNative - h.totalCostNative;
    const returnPct = h.totalCostNative > 0 ? (pnlNative / h.totalCostNative) * 100 : 0;
    const fxFactor = h.market === "USD" ? usdRate : 1;

    return {
      ...h,
      avgCostNative,
      marketValueNative,
      pnlNative,
      returnPct,
      totalCostTwd: h.totalCostNative * fxFactor,
      marketValueTwd: marketValueNative * fxFactor,
      pnlTwd: pnlNative * fxFactor
    };
  });

  holdings.sort((a, b) => b.marketValueTwd - a.marketValueTwd);
  return holdings;
}

function computeFxTotalTwd() {
  return state.fxHoldings.reduce((sum, item) => {
    return sum + (Number(item.amount) || 0) * (Number(item.rate) || 0);
  }, 0);
}

function computeLiabilitiesTotal() {
  return state.liabilities.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
}

function computeAssetSnapshot() {
  const usdRate = getUsdRate();
  const txSum = computeTxSummary();
  const holdings = aggregateStockHoldings();
  const stockCostTwd = holdings.reduce((s, h) => s + h.totalCostTwd, 0);
  const stockValueTwd = holdings.reduce((s, h) => s + h.marketValueTwd, 0);
  const stockPnlTwd = stockValueTwd - stockCostTwd;
  const stockReturnPct = stockCostTwd > 0 ? (stockPnlTwd / stockCostTwd) * 100 : 0;

  const fxValueTwd = computeFxTotalTwd();
  const totalAssets = txSum.balance + stockValueTwd + fxValueTwd;
  const totalLiabilities = computeLiabilitiesTotal();
  const netWorth = totalAssets - totalLiabilities;

  return {
    usdRate,
    txSum,
    stockCostTwd,
    stockValueTwd,
    stockPnlTwd,
    stockReturnPct,
    fxValueTwd,
    totalAssets,
    totalLiabilities,
    netWorth
  };
}

function renderOverview() {
  const {
    usdRate,
    txSum,
    stockValueTwd,
    stockPnlTwd,
    stockReturnPct,
    fxValueTwd,
    totalAssets,
    totalLiabilities,
    netWorth
  } = computeAssetSnapshot();

  dom.overviewUsdRate.textContent = usdRate.toFixed(2);

  // 1. 現金結餘
  dom.kpiCash.textContent = formatTwd(txSum.balance);
  setSignedValueStyle(dom.kpiCash, txSum.balance);
  dom.kpiCashSub.textContent = `總收入 ${formatTwd(txSum.totalIncome)}｜總支出 ${formatTwd(txSum.totalExpense)}`;

  // 2. 股票總市值
  dom.kpiStock.textContent = formatTwd(stockValueTwd);
  dom.kpiStockSub.textContent = `未實現損益 ${formatTwd(stockPnlTwd, true)} (${formatPercent(stockReturnPct)})`;
  setSignedValueStyle(dom.kpiStockSub, stockPnlTwd);

  // 3. 外幣總市值
  dom.kpiFx.textContent = formatTwd(fxValueTwd);
  dom.kpiFxSub.textContent = `共 ${state.fxHoldings.length} 筆外幣部位`;

  // 4. 總資產
  dom.kpiTotalAssets.textContent = formatTwd(totalAssets);

  // 5. 總負債
  dom.kpiLiabilities.textContent = formatTwd(totalLiabilities);
  dom.kpiLiabilitiesSub.textContent = `共 ${state.liabilities.length} 筆負債項目`;

  // 6. 淨資產
  dom.kpiNetWorth.textContent = formatTwd(netWorth);
  setSignedValueStyle(dom.kpiNetWorth, netWorth);
  dom.kpiNetWorthSub.textContent =
    totalAssets > 0
      ? `負債比率 ${((totalLiabilities / Math.max(totalAssets, 1)) * 100).toFixed(1)}%`
      : "個人財務淨值即時試算";
}

// ============================================================================
// 9. 收支記錄模組（新增／編輯／刪除／篩選）
// ============================================================================
function populateTxCategorySelect(type, selectedValue = "") {
  const list = CATEGORIES[type] || CATEGORIES.expense;
  const opts = list.map((cat) => createEl("option", { text: cat, attrs: { value: cat } }));
  dom.txCategory.replaceChildren(...opts);
  if (selectedValue && list.includes(selectedValue)) {
    dom.txCategory.value = selectedValue;
  }
}

function populateTxFilterCategories() {
  const allCats = [...CATEGORIES.income, ...CATEGORIES.expense];
  const opts = [
    createEl("option", { text: "全部分類", attrs: { value: "all" } }),
    ...allCats.map((cat) => createEl("option", { text: cat, attrs: { value: cat } }))
  ];
  dom.txFilterCategory.replaceChildren(...opts);
}

function resetTxForm() {
  dom.txEditId.value = "";
  dom.txType.value = "expense";
  populateTxCategorySelect("expense");
  dom.txDate.value = getTodayDateString();
  dom.txDesc.value = "";
  dom.txAmount.value = "";
  dom.txSubmitBtn.textContent = "新增收支";
  dom.txCancelEditBtn.classList.add("hidden");
}

function startEditTx(tx) {
  if (!canWrite()) return;
  dom.txEditId.value = tx.id;
  dom.txType.value = tx.type === "income" ? "income" : "expense";
  populateTxCategorySelect(dom.txType.value, tx.category);
  dom.txDate.value = tx.date || getTodayDateString();
  dom.txDesc.value = tx.description || "";
  dom.txAmount.value = tx.amount ?? "";
  dom.txSubmitBtn.textContent = "儲存修改";
  dom.txCancelEditBtn.classList.remove("hidden");
  dom.txForm.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

async function handleTxSubmit(event) {
  event.preventDefault();
  if (!canWrite() || !state.activeLedgerId) {
    showToast("目前為唯讀權限，無法新增或修改收支紀錄", "error");
    return;
  }

  const type = dom.txType.value === "income" ? "income" : "expense";
  const date = dom.txDate.value;
  const category = dom.txCategory.value;
  const description = dom.txDesc.value.trim();
  const amount = Number(dom.txAmount.value);

  if (!date || !category || !description || !Number.isFinite(amount) || amount <= 0) {
    showToast("請完整填寫收支資料，且金額須大於 0", "error");
    return;
  }

  const editId = dom.txEditId.value;
  const payload = {
    type,
    date,
    category,
    description,
    amount,
    updatedAt: serverTimestamp()
  };

  try {
    if (editId) {
      await updateDoc(doc(db, "ledgers", state.activeLedgerId, "transactions", editId), payload);
      showToast("收支紀錄已更新", "success");
    } else {
      await addDoc(collection(db, "ledgers", state.activeLedgerId, "transactions"), {
        ...payload,
        createdAt: serverTimestamp()
      });
      showToast("已新增收支紀錄", "success");
    }
    resetTxForm();
  } catch (err) {
    console.error("儲存收支失敗:", err);
    showToast(`儲存失敗：${err.message}`, "error");
  }
}

async function handleDeleteTx(txId) {
  if (!canWrite() || !state.activeLedgerId) return;
  if (!window.confirm("確定要刪除此筆收支紀錄嗎？")) return;
  try {
    await deleteDoc(doc(db, "ledgers", state.activeLedgerId, "transactions", txId));
    if (dom.txEditId.value === txId) resetTxForm();
    showToast("已刪除收支紀錄", "success");
  } catch (err) {
    showToast(`刪除失敗：${err.message}`, "error");
  }
}

function renderTransactions() {
  const { totalIncome, totalExpense, balance } = computeTxSummary();
  dom.txTotalIncome.textContent = formatTwd(totalIncome);
  dom.txTotalExpense.textContent = formatTwd(totalExpense);
  dom.txBalance.textContent = formatTwd(balance);

  const filterType = dom.txFilterType.value;
  const filterCat = dom.txFilterCategory.value;
  const keyword = dom.txSearchInput.value.trim().toLowerCase();

  const filtered = state.transactions.filter((tx) => {
    if (filterType !== "all" && tx.type !== filterType) return false;
    if (filterCat !== "all" && tx.category !== filterCat) return false;
    if (keyword) {
      const hay = `${tx.description || ""} ${tx.category || ""} ${tx.date || ""}`.toLowerCase();
      if (!hay.includes(keyword)) return false;
    }
    return true;
  });

  if (filtered.length === 0) {
    dom.txTableBody.replaceChildren();
    dom.txEmptyState.classList.remove("hidden");
    return;
  }

  dom.txEmptyState.classList.add("hidden");
  const writable = canWrite();

  const rows = filtered.map((tx) => {
    const isIncome = tx.type === "income";
    const typeBadge = createEl("span", {
      className: isIncome ? "badge badge-income" : "badge badge-expense",
      text: isIncome ? "收入" : "支出"
    });
    const catBadge = createEl("span", {
      className: "badge badge-neutral",
      text: tx.category || "-"
    });

    const amountCell = createEl("td", {
      className: `text-right ${isIncome ? "text-positive" : "text-negative"}`,
      text: `${isIncome ? "+" : "-"}${formatTwd(tx.amount)}`
    });

    const actionCell = createEl("td", { className: "text-right write-col" });
    if (writable) {
      const group = createEl("div", { className: "action-group" }, [
        createEl("button", {
          className: "btn btn-outline btn-sm",
          text: "編輯",
          attrs: { type: "button" },
          on: { click: () => startEditTx(tx) }
        }),
        createEl("button", {
          className: "btn btn-danger-outline btn-sm",
          text: "刪除",
          attrs: { type: "button" },
          on: { click: () => handleDeleteTx(tx.id) }
        })
      ]);
      actionCell.appendChild(group);
    }

    return createEl("tr", {}, [
      createEl("td", { text: tx.date || "-" }),
      createEl("td", {}, [typeBadge]),
      createEl("td", {}, [catBadge]),
      createEl("td", { text: tx.description || "-" }),
      amountCell,
      actionCell
    ]);
  });

  dom.txTableBody.replaceChildren(...rows);
}

// ============================================================================
// 10. 報表與互動圖表（Chart.js ＋ 離線降級提示）
// ============================================================================
function destroyCharts() {
  if (state.charts.doughnut) {
    state.charts.doughnut.destroy();
    state.charts.doughnut = null;
  }
  if (state.charts.bar) {
    state.charts.bar.destroy();
    state.charts.bar = null;
  }
  if (state.charts.allocation) {
    state.charts.allocation.destroy();
    state.charts.allocation = null;
  }
  if (state.charts.compound) {
    state.charts.compound.destroy();
    state.charts.compound = null;
  }
  if (state.charts.advisorRadar) {
    state.charts.advisorRadar.destroy();
    state.charts.advisorRadar = null;
  }
}

function renderCharts() {
  const { totalIncome, totalExpense, balance } = computeTxSummary();
  const expenseMap = new Map();
  for (const tx of state.transactions) {
    if (tx.type !== "expense") continue;
    const cat = tx.category || "其他支出";
    expenseMap.set(cat, (expenseMap.get(cat) || 0) + (Number(tx.amount) || 0));
  }
  const expenseEntries = Array.from(expenseMap.entries()).sort((a, b) => b[1] - a[1]);

  // 若 Chart.js CDN 無法載入 -> 啟用離線降級文字報表
  if (typeof window.Chart === "undefined") {
    destroyCharts();
    dom.chartOfflineNotice.classList.remove("hidden");
    dom.chartTextFallback.classList.remove("hidden");
    dom.chartsGrid.classList.add("hidden");

    const summaryNodes = [
      createEl("strong", {
        text: `收支文字統計摘要：總收入 ${formatTwd(totalIncome)}｜總支出 ${formatTwd(totalExpense)}｜結餘 ${formatTwd(balance)}`
      })
    ];
    if (expenseEntries.length > 0) {
      const ul = createEl(
        "ul",
        {},
        expenseEntries.map(([cat, amt]) => {
          const pct = totalExpense > 0 ? ((amt / totalExpense) * 100).toFixed(1) : "0.0";
          return createEl("li", { text: `${cat}：${formatTwd(amt)}（佔總支出 ${pct}%）` });
        })
      );
      summaryNodes.push(ul);
    } else {
      summaryNodes.push(createEl("p", { className: "muted-text", text: "目前尚無支出分類資料。" }));
    }
    dom.chartTextFallback.replaceChildren(...summaryNodes);
    return;
  }

  // 正常繪製兩張互動圖表
  dom.chartOfflineNotice.classList.add("hidden");
  dom.chartTextFallback.classList.add("hidden");
  dom.chartsGrid.classList.remove("hidden");

  // 圖表 1：支出分類佔比甜甜圈圖
  if (state.charts.doughnut) {
    state.charts.doughnut.destroy();
    state.charts.doughnut = null;
  }

  if (expenseEntries.length === 0) {
    dom.expenseChartEmpty.classList.remove("hidden");
  } else {
    dom.expenseChartEmpty.classList.add("hidden");
    const labels = expenseEntries.map(([cat]) => cat);
    const values = expenseEntries.map(([, amt]) => amt);
    const colors = labels.map((_, idx) => CHART_PALETTE[idx % CHART_PALETTE.length]);

    state.charts.doughnut = new window.Chart(dom.expenseDoughnutCanvas, {
      type: "doughnut",
      data: {
        labels,
        datasets: [
          {
            data: values,
            backgroundColor: colors,
            borderWidth: 2,
            borderColor: "#ffffff"
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "58%",
        plugins: {
          legend: {
            position: "bottom",
            labels: { boxWidth: 12, padding: 14 }
          },
          tooltip: {
            callbacks: {
              label(ctx) {
                const val = Number(ctx.raw) || 0;
                const pct = totalExpense > 0 ? ((val / totalExpense) * 100).toFixed(1) : "0.0";
                return ` ${ctx.label}：${formatTwd(val)}（佔比 ${pct}%）`;
              }
            }
          }
        }
      }
    });
  }

  // 圖表 2：收入 vs. 支出（及各分類支出）比較長條圖
  if (state.charts.bar) {
    state.charts.bar.destroy();
    state.charts.bar = null;
  }

  if (state.transactions.length === 0) {
    dom.barChartEmpty.classList.remove("hidden");
  } else {
    dom.barChartEmpty.classList.add("hidden");
    const barLabels = ["總收入", "總支出", ...expenseEntries.map(([cat]) => cat)];
    const barValues = [totalIncome, totalExpense, ...expenseEntries.map(([, amt]) => amt)];
    const barColors = [
      "#059669",
      "#dc2626",
      ...expenseEntries.map((_, idx) => CHART_PALETTE[idx % CHART_PALETTE.length])
    ];
    const totalFlow = totalIncome + totalExpense;

    state.charts.bar = new window.Chart(dom.incomeExpenseBarCanvas, {
      type: "bar",
      data: {
        labels: barLabels,
        datasets: [
          {
            label: "金額（TWD）",
            data: barValues,
            backgroundColor: barColors,
            borderRadius: 6,
            maxBarThickness: 44
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label(ctx) {
                const val = Number(ctx.raw) || 0;
                if (ctx.dataIndex <= 1) {
                  const pct = totalFlow > 0 ? ((val / totalFlow) * 100).toFixed(1) : "0.0";
                  return ` ${ctx.label}：${formatTwd(val)}（佔收支總額 ${pct}%）`;
                }
                const pct = totalExpense > 0 ? ((val / totalExpense) * 100).toFixed(1) : "0.0";
                return ` ${ctx.label}：${formatTwd(val)}（佔總支出 ${pct}%）`;
              }
            }
          }
        },
        scales: {
          y: {
            beginAtZero: true,
            ticks: {
              callback(value) {
                return `NT$ ${Number(value).toLocaleString("zh-TW")}`;
              }
            }
          }
        }
      }
    });
  }
}

// ============================================================================
// 10B. 月度分類預算管理與超支預警模組
// ============================================================================
function getDefaultBudgetMonth() {
  let latestMonth = "";
  for (const tx of state.transactions) {
    if (tx.type !== "expense") continue;
    const month = extractMonthFromDate(tx.date);
    if (month && month > latestMonth) {
      latestMonth = month;
    }
  }
  return latestMonth || getCurrentMonthString();
}

function getActiveMonthlyBudget() {
  const raw = getActiveLedger()?.monthlyBudget;
  const totalNum = Number(raw?.totalLimit);
  const totalLimit = Number.isFinite(totalNum) && totalNum > 0 ? totalNum : 0;

  const categories = {};
  const rawCats = raw?.categories && typeof raw.categories === "object" ? raw.categories : {};
  for (const cat of CATEGORIES.expense) {
    const val = Number(rawCats[cat]);
    categories[cat] = Number.isFinite(val) && val > 0 ? val : 0;
  }
  return { totalLimit, categories };
}

function formatBudgetPct(pct) {
  if (pct === null || pct === undefined || !Number.isFinite(pct)) return "-";
  if (pct < 100 && pct >= 99.95) return "99.9%";
  return `${pct.toFixed(1)}%`;
}

function evaluateBudgetStatus(spent, limit) {
  if (!(limit > 0)) {
    return {
      level: "unset",
      badgeText: "未設預算",
      pct: null,
      pctText: "未設定",
      barWidth: 0,
      remaining: null,
      overAmount: 0
    };
  }

  const pct = (spent / limit) * 100;
  const barWidth = Math.min(Math.max(pct, 0), 100);
  const remaining = limit - spent;
  const overAmount = Math.max(0, spent - limit);

  let level = "safe";
  let badgeText = "安全";
  if (pct >= 100) {
    level = "over";
    badgeText = spent > limit ? "已超支" : "已達上限";
  } else if (pct >= 80) {
    level = "warn";
    badgeText = "接近上限";
  }

  return {
    level,
    badgeText,
    pct,
    pctText: formatBudgetPct(pct),
    barWidth,
    remaining,
    overAmount
  };
}

function buildBudgetCategoryInputs() {
  dom.budgetCatInputMap.clear();
  const fields = CATEGORIES.expense.map((cat) => {
    const inputId = `budgetCatInput_${cat}`;
    const input = createEl("input", {
      className: "form-control",
      attrs: {
        id: inputId,
        type: "number",
        min: "0",
        step: "any",
        placeholder: "0（不設上限）"
      },
      on: {
        input: updateBudgetCatSumPreview
      }
    });
    dom.budgetCatInputMap.set(cat, input);

    return createEl("div", { className: "form-group" }, [
      createEl("label", { text: `${cat}（TWD）`, attrs: { for: inputId } }),
      input
    ]);
  });
  dom.budgetCategoryInputs.replaceChildren(...fields);
}

function updateBudgetCatSumPreview() {
  let sum = 0;
  for (const input of dom.budgetCatInputMap.values()) {
    const val = Number(input.value);
    if (Number.isFinite(val) && val > 0) {
      sum += val;
    }
  }
  dom.budgetCatSumPreview.textContent = formatTwd(sum);
}

function populateBudgetForm() {
  const budget = getActiveMonthlyBudget();
  dom.budgetTotalLimitInput.value = budget.totalLimit > 0 ? String(budget.totalLimit) : "";
  for (const cat of CATEGORIES.expense) {
    const input = dom.budgetCatInputMap.get(cat);
    if (!input) continue;
    const limit = budget.categories[cat] || 0;
    input.value = limit > 0 ? String(limit) : "";
  }
  updateBudgetCatSumPreview();
}

function setBudgetEditOpen(isOpen) {
  const nextOpen = Boolean(isOpen) && canWrite();
  state.budgetEditOpen = nextOpen;
  dom.budgetForm.classList.toggle("hidden", !nextOpen);
  dom.toggleBudgetEditBtn.textContent = nextOpen ? "收合預算設定" : "設定預算上限";
  if (nextOpen) {
    populateBudgetForm();
  }
}

async function handleSaveBudget(event) {
  event.preventDefault();
  if (!canWrite() || !state.activeLedgerId) {
    showToast("目前為唯讀權限，無法修改預算設定", "error");
    return;
  }

  const rawTotal = dom.budgetTotalLimitInput.value.trim();
  const totalLimit = rawTotal === "" ? 0 : Number(rawTotal);
  if (!Number.isFinite(totalLimit) || totalLimit < 0) {
    showToast("每月總預算須為大於或等於 0 的數字", "error");
    return;
  }

  const categories = {};
  for (const cat of CATEGORIES.expense) {
    const input = dom.budgetCatInputMap.get(cat);
    const rawVal = input ? input.value.trim() : "";
    const val = rawVal === "" ? 0 : Number(rawVal);
    if (!Number.isFinite(val) || val < 0) {
      showToast(`「${cat}」預算上限須為大於或等於 0 的數字`, "error");
      return;
    }
    categories[cat] = val;
  }

  try {
    await updateDoc(doc(db, "ledgers", state.activeLedgerId), {
      monthlyBudget: {
        totalLimit,
        categories
      },
      updatedAt: serverTimestamp()
    });
    setBudgetEditOpen(false);
    showToast("已儲存並同步月度預算設定", "success");
  } catch (err) {
    console.error("儲存預算設定失敗:", err);
    if (err.code === "permission-denied") {
      showToast("儲存失敗：權限不足，請確認已將最新 firestore.rules 發佈至 Firebase 後台。", "error");
    } else {
      showToast(`儲存預算失敗：${err.message}`, "error");
    }
  }
}

function buildBudgetProgressCard({ title, spent, limit, status, txCount, isTotal = false, hasAnyBudget = true }) {
  const statusClass = `budget-status-${status.level}`;
  const dotClass = `status-dot dot-${status.level}`;
  const badgeClass = `badge badge-budget-${status.level}`;
  const fillClass = `budget-progress-fill fill-${status.level}`;

  const pctClass =
    status.level === "over"
      ? "budget-pct text-negative"
      : status.level === "warn"
      ? "budget-pct text-warning"
      : status.level === "safe"
      ? "budget-pct text-positive"
      : "budget-pct muted-text";

  const amountSummary =
    limit > 0
      ? `已支出 ${formatTwd(spent)} ／ 預算 ${formatTwd(limit)}`
      : `已支出 ${formatTwd(spent)}（尚未設定預算上限）`;

  let balanceText = "尚未設定上限";
  let balanceClass = "muted-text";
  if (limit > 0) {
    if (status.overAmount > 0) {
      balanceText = `超支 ${formatTwd(status.overAmount)}`;
      balanceClass = "text-negative";
    } else if (status.remaining === 0) {
      balanceText = "已達上限（剩餘 NT$ 0）";
      balanceClass = "text-negative";
    } else {
      balanceText = `剩餘 ${formatTwd(status.remaining)}`;
      balanceClass = status.level === "warn" ? "text-warning" : "text-positive";
    }
  }

  const fillBar = createEl("div", { className: fillClass });
  fillBar.style.width = `${status.barWidth}%`;

  const children = [
    createEl("div", { className: "budget-item-head" }, [
      createEl("span", { className: "budget-item-title" }, [
        createEl("span", { className: dotClass, attrs: { "aria-hidden": "true" } }),
        title
      ]),
      createEl("span", { className: badgeClass, text: status.badgeText })
    ]),
    createEl("div", { className: "budget-item-metrics" }, [
      createEl("span", { text: amountSummary }),
      createEl("span", { className: pctClass, text: status.pctText })
    ]),
    createEl("div", { className: "budget-progress-track" }, [fillBar]),
    createEl("div", { className: "budget-item-foot" }, [
      createEl("span", { className: balanceClass, text: balanceText }),
      createEl("span", { className: "muted-text", text: `本月支出 ${txCount} 筆` })
    ])
  ];

  if (isTotal && !hasAnyBudget) {
    const tipText = canWrite()
      ? "尚未設定任何預算上限，可點選右上角「設定預算上限」開始管理月度支出。"
      : "此帳本尚未設定月度預算上限（目前為唯讀模式，僅可檢視當月實際支出）。";
    children.push(createEl("p", { className: "budget-empty-tip", text: tipText }));
  }

  return createEl("div", { className: `${isTotal ? "budget-total-box" : "budget-item-card"} ${statusClass}` }, children);
}

function renderBudgetSection() {
  if (!state.budgetMonth) {
    state.budgetMonth = getDefaultBudgetMonth();
  }
  const selectedMonth = state.budgetMonth;
  dom.budgetMonthInput.value = selectedMonth;

  const budget = getActiveMonthlyBudget();
  let totalSpent = 0;
  let totalExpenseCount = 0;
  const spentByCat = new Map();
  const countByCat = new Map();
  for (const cat of CATEGORIES.expense) {
    spentByCat.set(cat, 0);
    countByCat.set(cat, 0);
  }

  for (const tx of state.transactions) {
    if (tx.type !== "expense") continue;
    if (extractMonthFromDate(tx.date) !== selectedMonth) continue;
    const amt = Number(tx.amount) || 0;
    totalSpent += amt;
    totalExpenseCount += 1;
    const cat = spentByCat.has(tx.category) ? tx.category : "其他支出";
    spentByCat.set(cat, (spentByCat.get(cat) || 0) + amt);
    countByCat.set(cat, (countByCat.get(cat) || 0) + 1);
  }

  const hasAnyBudget =
    budget.totalLimit > 0 || CATEGORIES.expense.some((cat) => (budget.categories[cat] || 0) > 0);

  const totalStatus = evaluateBudgetStatus(totalSpent, budget.totalLimit);
  const overItems = [];

  if (totalStatus.level === "over") {
    overItems.push({
      name: "每月總預算",
      spent: totalSpent,
      limit: budget.totalLimit,
      overAmount: totalStatus.overAmount,
      pctText: totalStatus.pctText
    });
  }

  const catCards = CATEGORIES.expense.map((cat) => {
    const spent = spentByCat.get(cat) || 0;
    const txCount = countByCat.get(cat) || 0;
    const limit = budget.categories[cat] || 0;
    const status = evaluateBudgetStatus(spent, limit);

    if (status.level === "over") {
      overItems.push({
        name: cat,
        spent,
        limit,
        overAmount: status.overAmount,
        pctText: status.pctText
      });
    }

    return buildBudgetProgressCard({
      title: cat,
      spent,
      limit,
      status,
      txCount
    });
  });

  // 卡片最上方：超支預警橫幅
  if (overItems.length > 0) {
    dom.budgetAlertBanner.classList.remove("hidden");
    dom.budgetAlertSummary.textContent = `${selectedMonth} 共有 ${overItems.length} 個項目已達上限或超支：`;
    const alertNodes = overItems.map((item) => {
      const detail =
        item.overAmount > 0
          ? `超支 ${formatTwd(item.overAmount)}`
          : "已達預算上限（100.0%）";
      return createEl("li", {
        text: `${item.name}：實際支出 ${formatTwd(item.spent)} ／ 預算 ${formatTwd(item.limit)}（${item.pctText}，${detail}）`
      });
    });
    dom.budgetAlertList.replaceChildren(...alertNodes);
  } else {
    dom.budgetAlertBanner.classList.add("hidden");
    dom.budgetAlertSummary.textContent = "";
    dom.budgetAlertList.replaceChildren();
  }

  // 每月總預算主卡片
  const totalCard = buildBudgetProgressCard({
    title: `${selectedMonth} 每月總預算`,
    spent: totalSpent,
    limit: budget.totalLimit,
    status: totalStatus,
    txCount: totalExpenseCount,
    isTotal: true,
    hasAnyBudget
  });
  dom.budgetTotalOverview.replaceWith(totalCard);
  totalCard.id = "budgetTotalOverview";
  dom.budgetTotalOverview = totalCard;

  // 各支出分類進度網格
  dom.budgetCategoryGrid.replaceChildren(...catCards);
}

// ============================================================================
// 10C. 資產配置視覺化與投資組合再平衡試算模組（localStorage 依 ledgerId 儲存）
// ============================================================================
function getRebalanceStorageKey(ledgerId) {
  return `${REBALANCE_STORAGE_PREFIX}${ledgerId}`;
}

function sanitizeRebalanceConfig(raw) {
  const defaults = createDefaultRebalanceConfig();
  if (!raw || typeof raw !== "object") return defaults;

  const targets = {};
  for (const asset of ALLOCATION_ASSETS) {
    const val = Number(raw.targets?.[asset.key]);
    targets[asset.key] = Number.isFinite(val) && val >= 0 ? val : defaults.targets[asset.key];
  }
  const extraNum = Number(raw.extraContribution);
  const extraContribution = Number.isFinite(extraNum) && extraNum >= 0 ? extraNum : 0;

  return { targets, extraContribution };
}

function loadRebalanceConfigForLedger(ledgerId) {
  let config = createDefaultRebalanceConfig();
  if (ledgerId) {
    try {
      const saved = window.localStorage.getItem(getRebalanceStorageKey(ledgerId));
      if (saved) {
        config = sanitizeRebalanceConfig(JSON.parse(saved));
      }
    } catch (err) {
      console.warn("讀取再平衡 localStorage 設定失敗，將使用預設穩健型配置:", err);
    }
  }
  state.rebalanceConfig = config;
  syncRebalanceInputsFromState();
}

function saveRebalanceConfigForLedger(ledgerId, config) {
  if (!ledgerId) return;
  try {
    window.localStorage.setItem(getRebalanceStorageKey(ledgerId), JSON.stringify(config));
  } catch (err) {
    console.warn("儲存再平衡設定至 localStorage 失敗:", err);
  }
}

function syncRebalanceInputsFromState() {
  const { targets, extraContribution } = state.rebalanceConfig;
  for (const asset of ALLOCATION_ASSETS) {
    const input = dom.rebalanceTargetInputs[asset.key];
    if (input) {
      input.value = String(targets[asset.key] ?? 0);
    }
  }
  if (dom.rebalanceExtraInput) {
    dom.rebalanceExtraInput.value = String(extraContribution ?? 0);
  }
  updateActivePresetButtons();
}

function updateActivePresetButtons() {
  const { targets } = state.rebalanceConfig;
  dom.rebalancePresetButtons.forEach((btn) => {
    const preset = REBALANCE_PRESETS[btn.dataset.preset];
    if (!preset) return;
    const isMatch = ALLOCATION_ASSETS.every((asset) => {
      const cur = Number(targets[asset.key]);
      return Number.isFinite(cur) && Math.abs(cur - preset.targets[asset.key]) < 0.001;
    });
    btn.classList.toggle("active", isMatch);
  });
}

function applyRebalancePreset(presetKey) {
  const preset = REBALANCE_PRESETS[presetKey];
  if (!preset) return;
  state.rebalanceConfig = {
    ...state.rebalanceConfig,
    targets: { ...preset.targets }
  };
  syncRebalanceInputsFromState();
  saveRebalanceConfigForLedger(state.activeLedgerId, state.rebalanceConfig);
  renderAllocationSection();
  showToast(`已套用「${preset.label}」目標資產配置`, "success");
}

function parseRebalanceInputNumber(inputEl) {
  const raw = String(inputEl?.value ?? "").trim();
  if (raw === "") return 0;
  return Number(raw);
}

function handleRebalanceInputChange() {
  const targets = {};
  let hasInvalidTarget = false;

  for (const asset of ALLOCATION_ASSETS) {
    const val = parseRebalanceInputNumber(dom.rebalanceTargetInputs[asset.key]);
    if (!Number.isFinite(val) || val < 0 || val > 100) {
      hasInvalidTarget = true;
    }
    targets[asset.key] = val;
  }

  const extraVal = parseRebalanceInputNumber(dom.rebalanceExtraInput);
  const hasInvalidExtra = !Number.isFinite(extraVal) || extraVal < 0;

  state.rebalanceConfig = {
    targets,
    extraContribution: extraVal
  };
  updateActivePresetButtons();

  // 僅於輸入值本身合法（非負數、目標 <= 100）時寫入 localStorage，保留使用者調整中的狀態
  if (!hasInvalidTarget && !hasInvalidExtra) {
    saveRebalanceConfigForLedger(state.activeLedgerId, state.rebalanceConfig);
  }
  renderAllocationSection();
}

function computeAssetAllocation() {
  const usdRate = getUsdRate();
  const txSum = computeTxSummary();
  const rawCashTwd = txSum.balance;
  const effectiveCashTwd = Math.max(0, rawCashTwd);
  const hasNegativeCash = rawCashTwd < 0;

  const holdings = aggregateStockHoldings();
  let twStockTwd = 0;
  let usStockTwd = 0;
  for (const h of holdings) {
    if (h.market === "USD") usStockTwd += h.marketValueTwd;
    else twStockTwd += h.marketValueTwd;
  }

  const fxTwd = computeFxTotalTwd();
  const values = {
    cash: effectiveCashTwd,
    twStock: Math.max(0, twStockTwd),
    usStock: Math.max(0, usStockTwd),
    fx: Math.max(0, fxTwd)
  };
  const totalEffectiveTwd = values.cash + values.twStock + values.usStock + values.fx;

  const items = ALLOCATION_ASSETS.map((asset) => {
    const valueTwd = values[asset.key];
    const currentPct = totalEffectiveTwd > 0 ? (valueTwd / totalEffectiveTwd) * 100 : 0;
    return {
      ...asset,
      valueTwd,
      currentPct
    };
  });

  return {
    usdRate,
    rawCashTwd,
    effectiveCashTwd,
    hasNegativeCash,
    totalEffectiveTwd,
    items
  };
}

function formatAllocationPct(value, showSign = false) {
  const num = Number(value) || 0;
  const normalized = Math.abs(num) < 0.005 ? 0 : num;
  const sign = showSign && normalized > 0 ? "+" : "";
  return `${sign}${normalized.toFixed(1)}%`;
}

function renderAllocationChart(allocation) {
  const { totalEffectiveTwd, items } = allocation;

  // 若 Chart.js CDN 離線未載入 -> 顯示純文字佔比摘要
  if (typeof window.Chart === "undefined") {
    if (state.charts.allocation) {
      state.charts.allocation.destroy();
      state.charts.allocation = null;
    }
    dom.allocationOfflineNotice.classList.remove("hidden");
    dom.allocationTextFallback.classList.remove("hidden");
    dom.allocationChartCard.classList.add("hidden");

    const fallbackNodes = [
      createEl("strong", {
        text: `四大資產配置純文字摘要（有效配置總資產：${formatTwd(totalEffectiveTwd)}）`
      }),
      createEl(
        "ul",
        {},
        items.map((item) =>
          createEl("li", {
            text: `${item.label}：${formatTwd(item.valueTwd)}（佔比 ${formatAllocationPct(item.currentPct)}）`
          })
        )
      )
    ];
    dom.allocationTextFallback.replaceChildren(...fallbackNodes);
    return;
  }

  dom.allocationOfflineNotice.classList.add("hidden");
  dom.allocationTextFallback.classList.add("hidden");
  dom.allocationChartCard.classList.remove("hidden");

  if (state.charts.allocation) {
    state.charts.allocation.destroy();
    state.charts.allocation = null;
  }

  if (totalEffectiveTwd <= 0) {
    dom.allocationChartEmpty.classList.remove("hidden");
    return;
  }

  dom.allocationChartEmpty.classList.add("hidden");
  state.charts.allocation = new window.Chart(dom.allocationDoughnutCanvas, {
    type: "doughnut",
    data: {
      labels: items.map((item) => item.label),
      datasets: [
        {
          data: items.map((item) => item.valueTwd),
          backgroundColor: items.map((item) => item.color),
          borderWidth: 2,
          borderColor: "#ffffff"
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: "58%",
      plugins: {
        legend: {
          position: "bottom",
          labels: { boxWidth: 12, padding: 12 }
        },
        tooltip: {
          callbacks: {
            label(ctx) {
              const val = Number(ctx.raw) || 0;
              const pct = totalEffectiveTwd > 0 ? ((val / totalEffectiveTwd) * 100).toFixed(1) : "0.0";
              return ` ${ctx.label}：${formatTwd(val)}（佔比 ${pct}%）`;
            }
          }
        }
      }
    }
  });
}

function renderAllocationBreakdown(allocation) {
  const nodes = allocation.items.map((item) => {
    const labelText =
      item.key === "cash" && allocation.hasNegativeCash
        ? `${item.label}（負數以 0 計）`
        : item.label;

    return createEl("li", { className: "allocation-breakdown-item" }, [
      createEl("span", { className: "allocation-breakdown-label" }, [
        createEl("span", { className: `asset-dot ${item.dotClass}`, attrs: { "aria-hidden": "true" } }),
        labelText
      ]),
      createEl("strong", { className: "allocation-breakdown-val", text: formatTwd(item.valueTwd) }),
      createEl("span", {
        className: "allocation-breakdown-pct",
        text: `目前佔比 ${formatAllocationPct(item.currentPct)}`
      })
    ]);
  });
  dom.allocationBreakdownList.replaceChildren(...nodes);
}

function renderRebalanceCalculator(allocation) {
  const { targets, extraContribution } = state.rebalanceConfig;
  let targetSum = 0;
  let invalidTarget = false;

  for (const asset of ALLOCATION_ASSETS) {
    const val = Number(targets[asset.key]);
    if (!Number.isFinite(val) || val < 0 || val > 100) {
      invalidTarget = true;
    } else {
      targetSum += val;
    }
  }

  const extraNum = Number(extraContribution);
  const invalidExtra = !Number.isFinite(extraNum) || extraNum < 0;
  const sumDiff = targetSum - 100;
  const isSumValid = !invalidTarget && Math.abs(sumDiff) <= 0.001;
  const isValidAll = isSumValid && !invalidExtra;

  // 更新總和狀態列
  dom.rebalanceSumStatus.classList.remove("rebalance-status-valid", "rebalance-status-invalid");
  if (invalidTarget) {
    dom.rebalanceSumStatus.classList.add("rebalance-status-invalid");
    dom.rebalanceSumStatus.textContent = "目標佔比須介於 0% ～ 100%";
  } else if (!isSumValid) {
    dom.rebalanceSumStatus.classList.add("rebalance-status-invalid");
    const diffAbs = Math.abs(sumDiff).toFixed(1);
    const direction = sumDiff > 0 ? `超出 ${diffAbs}%` : `尚差 ${diffAbs}%`;
    dom.rebalanceSumStatus.textContent = `目標佔比總和：${targetSum.toFixed(1)}%（${direction}，須剛好為 100%）`;
  } else if (invalidExtra) {
    dom.rebalanceSumStatus.classList.add("rebalance-status-invalid");
    dom.rebalanceSumStatus.textContent = "預計追加投入金額須為大於或等於 0 的數字";
  } else {
    dom.rebalanceSumStatus.classList.add("rebalance-status-valid");
    dom.rebalanceSumStatus.textContent = "目標佔比總和：100.0%（符合配置）";
  }

  if (!isValidAll) {
    const reasonText = invalidTarget
      ? "請確認四大資產目標佔比皆為 0% 至 100% 的有效數字，修正後將自動產出再平衡建議。"
      : invalidExtra
      ? "預計追加投入金額不可為負數，請輸入 0 或正數以重新試算。"
      : `目前四項目標佔比總和為 ${targetSum.toFixed(1)}%，請調整至剛好等於 100% 後再檢視再平衡建議（避免產出錯誤操作金額）。`;

    dom.allocationTargetTotal.textContent = "-";
    dom.rebalanceInvalidNotice.textContent = reasonText;
    dom.rebalanceInvalidNotice.classList.remove("hidden");
    dom.rebalanceTableWrap.classList.add("hidden");
    dom.rebalanceZeroHint.classList.add("hidden");
    dom.rebalanceTableBody.replaceChildren();
    return;
  }

  const targetTotalTwd = allocation.totalEffectiveTwd + extraNum;
  dom.allocationTargetTotal.textContent = formatTwd(targetTotalTwd);
  dom.rebalanceInvalidNotice.classList.add("hidden");
  dom.rebalanceInvalidNotice.textContent = "";
  dom.rebalanceTableWrap.classList.remove("hidden");
  dom.rebalanceZeroHint.classList.toggle("hidden", targetTotalTwd > 0);

  const rows = allocation.items.map((item) => {
    const targetPct = Number(targets[item.key]) || 0;
    const targetValueTwd = targetTotalTwd * (targetPct / 100);
    const driftPct = item.currentPct - targetPct;
    const diffTwd = targetValueTwd - item.valueTwd;
    const roundedDiff = Math.round(diffTwd);

    let actionClass = "badge badge-rebalance-hold";
    let actionText = "維持不變";
    if (roundedDiff > 0) {
      actionClass = "badge badge-rebalance-buy";
      actionText = `建議加碼 ${formatTwd(roundedDiff, true)}`;
    } else if (roundedDiff < 0) {
      actionClass = "badge badge-rebalance-sell";
      actionText = `建議減碼 ${formatTwd(roundedDiff, true)}`;
    }

    const driftClass =
      Math.abs(driftPct) < 0.05
        ? "text-right muted-text"
        : driftPct > 0
        ? "text-right text-negative"
        : "text-right text-positive";

    const assetCell = createEl("td", {}, [
      createEl("span", { className: "rebalance-asset-cell" }, [
        createEl("span", { className: `asset-dot ${item.dotClass}`, attrs: { "aria-hidden": "true" } }),
        item.label
      ])
    ]);

    return createEl("tr", {}, [
      assetCell,
      createEl("td", { className: "text-right", text: formatTwd(item.valueTwd) }),
      createEl("td", { className: "text-right", text: formatAllocationPct(item.currentPct) }),
      createEl("td", { className: "text-right", text: formatAllocationPct(targetPct) }),
      createEl("td", { className: "text-right", text: formatTwd(targetValueTwd) }),
      createEl("td", { className: driftClass, text: formatAllocationPct(driftPct, true) }),
      createEl("td", { className: "text-right" }, [
        createEl("span", { className: actionClass, text: actionText })
      ])
    ]);
  });

  dom.rebalanceTableBody.replaceChildren(...rows);
}

function renderAllocationSection() {
  const allocation = computeAssetAllocation();
  dom.allocationEffectiveTotal.textContent = formatTwd(allocation.totalEffectiveTwd);
  dom.allocationUsdRate.textContent = allocation.usdRate.toFixed(2);

  if (allocation.hasNegativeCash) {
    dom.allocationNegCashNotice.classList.remove("hidden");
    dom.allocationNegCashText.textContent = `目前收支現金結餘為 ${formatTwd(allocation.rawCashTwd)}（負數），於資產配置圖與再平衡試算中已先以 NT$ 0 計入。`;
  } else {
    dom.allocationNegCashNotice.classList.add("hidden");
    dom.allocationNegCashText.textContent = "";
  }

  renderAllocationChart(allocation);
  renderAllocationBreakdown(allocation);
  renderRebalanceCalculator(allocation);
}

// ============================================================================
// 10D. 理財目標追蹤（雲端同步）與複利成長模擬曲線（Chart.js 折線圖）
// ============================================================================
function resolveGoalCurrentAmount(goal, snapshot) {
  if (goal.fundingMode === "netWorth") {
    return Math.max(0, Number(snapshot.netWorth) || 0);
  }
  if (goal.fundingMode === "totalAssets") {
    return Math.max(0, Number(snapshot.totalAssets) || 0);
  }
  return Math.max(0, Number(goal.manualAmount) || 0);
}

function formatGoalPct(pct, isAchieved) {
  if (!Number.isFinite(pct) || pct <= 0) return "0.0%";
  if (!isAchieved && pct >= 99.95) return "99.9%";
  return `${pct.toFixed(1)}%`;
}

function updateGoalFormFundingModeUI() {
  if (!dom.goalFundingMode) return;
  const mode = dom.goalFundingMode.value;
  const isManual = mode === "manual";
  dom.goalManualAmountGroup.classList.toggle("hidden", !isManual);
  dom.goalLinkedPreviewGroup.classList.toggle("hidden", isManual);
  dom.goalManualAmount.required = isManual;

  if (!isManual) {
    const snapshot = computeAssetSnapshot();
    const rawVal = mode === "totalAssets" ? snapshot.totalAssets : snapshot.netWorth;
    const effectiveVal = Math.max(0, Number(rawVal) || 0);
    dom.goalLinkedPreview.textContent =
      rawVal < 0 ? `${formatTwd(0)}（原值為負數，以 0 計）` : formatTwd(effectiveVal);
  }
}

function resetGoalForm() {
  if (!dom.goalForm) return;
  dom.goalEditId.value = "";
  dom.goalName.value = "";
  dom.goalTargetAmount.value = "";
  dom.goalTargetDate.value = "";
  dom.goalFundingMode.value = "netWorth";
  dom.goalManualAmount.value = "0";
  dom.goalSubmitBtn.textContent = "新增目標";
  dom.goalCancelEditBtn.classList.add("hidden");
  updateGoalFormFundingModeUI();
}

function startEditGoal(goal) {
  if (!canWrite()) return;
  dom.goalEditId.value = goal.id;
  dom.goalName.value = goal.name || "";
  dom.goalTargetAmount.value = goal.targetAmount ?? "";
  dom.goalTargetDate.value = goal.targetDate || "";
  dom.goalFundingMode.value =
    goal.fundingMode === "totalAssets" || goal.fundingMode === "manual"
      ? goal.fundingMode
      : "netWorth";
  dom.goalManualAmount.value = String(Math.max(0, Number(goal.manualAmount) || 0));
  dom.goalSubmitBtn.textContent = "儲存修改";
  dom.goalCancelEditBtn.classList.remove("hidden");
  updateGoalFormFundingModeUI();
  dom.goalForm.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

async function handleGoalSubmit(event) {
  event.preventDefault();
  if (!canWrite() || !state.activeLedgerId) {
    showToast("目前為唯讀權限，無法新增或修改理財目標", "error");
    return;
  }

  const name = dom.goalName.value.trim();
  const targetAmount = Number(dom.goalTargetAmount.value);
  const targetDate = String(dom.goalTargetDate.value || "").trim();
  const fundingMode =
    dom.goalFundingMode.value === "totalAssets" || dom.goalFundingMode.value === "manual"
      ? dom.goalFundingMode.value
      : "netWorth";
  const rawManual = dom.goalManualAmount.value.trim();
  const manualAmount = fundingMode === "manual" ? (rawManual === "" ? 0 : Number(rawManual)) : 0;

  if (!name || !Number.isFinite(targetAmount) || targetAmount <= 0) {
    showToast("請輸入目標名稱與大於 0 的目標金額", "error");
    return;
  }
  if (targetDate && !/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
    showToast("目標日期格式須為 YYYY-MM-DD", "error");
    return;
  }
  if (!Number.isFinite(manualAmount) || manualAmount < 0) {
    showToast("已累積金額須為大於或等於 0 的數字", "error");
    return;
  }

  const editId = dom.goalEditId.value;
  const payload = {
    name,
    targetAmount,
    targetDate,
    fundingMode,
    manualAmount,
    updatedAt: serverTimestamp()
  };

  try {
    if (editId) {
      await updateDoc(doc(db, "ledgers", state.activeLedgerId, "goals", editId), payload);
      showToast(`已更新理財目標「${name}」`, "success");
    } else {
      await addDoc(collection(db, "ledgers", state.activeLedgerId, "goals"), {
        ...payload,
        createdAt: serverTimestamp()
      });
      showToast(`已新增理財目標「${name}」`, "success");
    }
    resetGoalForm();
  } catch (err) {
    console.error("儲存理財目標失敗:", err);
    if (err.code === "permission-denied") {
      showToast("儲存失敗：權限不足，請確認已將最新 firestore.rules 發佈至 Firebase 後台。", "error");
    } else {
      showToast(`儲存理財目標失敗：${err.message}`, "error");
    }
  }
}

async function handleDeleteGoal(goalId, goalName) {
  if (!canWrite() || !state.activeLedgerId) return;
  if (!window.confirm(`確定要刪除理財目標「${goalName}」嗎？`)) return;
  try {
    await deleteDoc(doc(db, "ledgers", state.activeLedgerId, "goals", goalId));
    if (dom.goalEditId.value === goalId) {
      resetGoalForm();
    }
    showToast(`已刪除理財目標「${goalName}」`, "success");
  } catch (err) {
    showToast(`刪除理財目標失敗：${err.message}`, "error");
  }
}

function renderGoalsSection() {
  if (!dom.goalCardsGrid) return;

  const snapshot = computeAssetSnapshot();
  updateGoalFormFundingModeUI();

  const totalCount = state.goals.length;
  let achievedCount = 0;
  const writable = canWrite();

  if (totalCount === 0) {
    dom.goalCardsGrid.replaceChildren();
    dom.goalEmptyState.classList.remove("hidden");
  } else {
    dom.goalEmptyState.classList.add("hidden");

    const cards = state.goals.map((goal) => {
      const targetAmount = Math.max(1, Number(goal.targetAmount) || 0);
      const currentAmount = resolveGoalCurrentAmount(goal, snapshot);
      const pct = (currentAmount / targetAmount) * 100;
      const isAchieved = currentAmount >= targetAmount;
      if (isAchieved) achievedCount += 1;

      const barWidth = Math.min(100, Math.max(0, pct));
      const shortfall = Math.max(0, targetAmount - currentAmount);
      const pctText = formatGoalPct(pct, isAchieved);
      const modeLabel = GOAL_FUNDING_LABELS[goal.fundingMode] || GOAL_FUNDING_LABELS.manual;

      const metaBadges = [
        createEl("span", { className: "badge badge-goal-mode", text: modeLabel })
      ];
      if (goal.targetDate) {
        metaBadges.push(
          createEl("span", { className: "badge badge-neutral", text: `目標日 ${goal.targetDate}` })
        );
      }

      const headRightNodes = [];
      if (isAchieved) {
        headRightNodes.push(
          createEl("span", { className: "badge badge-goal-achieved", text: "已達成" })
        );
      }

      const fillBar = createEl("div", {
        className: isAchieved
          ? "goal-progress-fill goal-progress-fill-achieved"
          : "goal-progress-fill"
      });
      fillBar.style.width = `${barWidth}%`;

      const footLeftNode = isAchieved
        ? createEl("span", {
            className: "text-positive",
            text:
              currentAmount > targetAmount
                ? `已超越目標 ${formatTwd(currentAmount - targetAmount)}`
                : "已達成目標金額！"
          })
        : createEl("span", {
            className: "muted-text",
            text: `尚缺 ${formatTwd(shortfall)}`
          });

      const footChildren = [footLeftNode];
      if (writable) {
        footChildren.push(
          createEl("div", { className: "action-group write-only" }, [
            createEl("button", {
              className: "btn btn-outline btn-sm",
              text: "編輯",
              attrs: { type: "button" },
              on: { click: () => startEditGoal(goal) }
            }),
            createEl("button", {
              className: "btn btn-danger-outline btn-sm",
              text: "刪除",
              attrs: { type: "button" },
              on: { click: () => handleDeleteGoal(goal.id, goal.name || "理財目標") }
            })
          ])
        );
      }

      return createEl(
        "article",
        { className: isAchieved ? "goal-card goal-card-achieved" : "goal-card" },
        [
          createEl("div", { className: "goal-card-head" }, [
            createEl("div", { className: "goal-title-group" }, [
              createEl("span", { className: "goal-name", text: goal.name || "未命名目標" }),
              createEl("div", { className: "goal-meta-row" }, metaBadges)
            ]),
            headRightNodes.length > 0 ? createEl("div", { className: "action-group" }, headRightNodes) : null
          ]),
          createEl("div", { className: "goal-metrics-row" }, [
            createEl("span", {
              className: "goal-progress-amount",
              text: `${formatTwd(currentAmount)} / ${formatTwd(targetAmount)}`
            }),
            createEl("span", { className: "goal-pct", text: `達成率 ${pctText}` })
          ]),
          createEl("div", { className: "goal-progress-track" }, [fillBar]),
          createEl("div", { className: "goal-card-foot" }, footChildren)
        ]
      );
    });

    dom.goalCardsGrid.replaceChildren(...cards);
  }

  dom.goalsCountSummary.textContent = `${totalCount} 筆`;
  dom.goalsAchievedSummary.textContent = `${achievedCount} 筆`;

  syncCompoundGoalRefOptions();
}

function syncCompoundGoalRefOptions() {
  if (!dom.compoundGoalRefSelect) return;

  const opts = [
    createEl("option", { text: "不顯示目標線", attrs: { value: "none" } }),
    createEl("option", { text: "自訂目標金額", attrs: { value: "custom" } }),
    ...state.goals.map((g) =>
      createEl("option", {
        text: `帶入目標：${g.name}（${formatTwd(g.targetAmount)}）`,
        attrs: { value: `goal:${g.id}` }
      })
    )
  ];
  dom.compoundGoalRefSelect.replaceChildren(...opts);

  if (state.compoundGoalRef.startsWith("goal:")) {
    const goalId = state.compoundGoalRef.slice(5);
    const matched = state.goals.find((g) => g.id === goalId);
    if (matched) {
      dom.compoundGoalRefSelect.value = state.compoundGoalRef;
      dom.compoundGoalAmountInput.value = String(matched.targetAmount);
    } else {
      state.compoundGoalRef = "none";
      dom.compoundGoalRefSelect.value = "none";
      dom.compoundGoalAmountInput.value = "";
    }
  } else {
    dom.compoundGoalRefSelect.value = state.compoundGoalRef === "custom" ? "custom" : "none";
  }

  renderCompoundSimulation();
}

function resetCompoundFormDefaults() {
  if (!dom.compoundForm) return;
  dom.compoundPrincipal.value = String(DEFAULT_COMPOUND_PARAMS.principal);
  dom.compoundMonthly.value = String(DEFAULT_COMPOUND_PARAMS.monthly);
  dom.compoundAnnualRate.value = String(DEFAULT_COMPOUND_PARAMS.annualRate);
  dom.compoundYears.value = String(DEFAULT_COMPOUND_PARAMS.years);
  state.compoundGoalRef = "none";
  dom.compoundGoalAmountInput.value = "";
  syncCompoundGoalRefOptions();
}

function parseCompoundField(inputEl, fallback = 0) {
  const raw = String(inputEl?.value ?? "").trim();
  if (raw === "") return fallback;
  return Number(raw);
}

// 按月複利、期末投入公式（完整支援 0% 利率情境）
function calculateCompoundSchedule({ principal, monthly, annualRate, years }) {
  const monthlyRate = annualRate / 100 / 12;
  let balance = principal;
  let totalPrincipal = principal;
  const yearly = [
    {
      year: 0,
      balance,
      principal: totalPrincipal,
      gain: 0
    }
  ];

  for (let y = 1; y <= years; y++) {
    for (let m = 0; m < 12; m++) {
      balance = balance * (1 + monthlyRate) + monthly;
      totalPrincipal += monthly;
    }
    const rawGain = balance - totalPrincipal;
    const gain = Math.abs(rawGain) < 1e-6 ? 0 : rawGain;
    yearly.push({
      year: y,
      balance,
      principal: totalPrincipal,
      gain
    });
  }

  const finalRow = yearly[yearly.length - 1];
  return {
    yearly,
    finalBalance: finalRow.balance,
    finalPrincipal: finalRow.principal,
    finalGain: finalRow.gain
  };
}

function renderCompoundFallbackTable(yearly, targetAmount) {
  const rows = yearly.map((row) => {
    let statusText = "—";
    let statusClass = "text-right muted-text";
    if (targetAmount > 0) {
      if (row.balance >= targetAmount - 1e-6) {
        statusText = "已達標";
        statusClass = "text-right text-positive";
      } else {
        statusText = `尚缺 ${formatTwd(targetAmount - row.balance)}`;
        statusClass = "text-right muted-text";
      }
    }

    return createEl("tr", {}, [
      createEl("td", { text: `第 ${row.year} 年` }),
      createEl("td", { className: "text-right", text: formatTwd(row.principal) }),
      createEl("td", { className: "text-right text-positive", text: formatTwd(row.gain) }),
      createEl("td", { className: "text-right", text: formatTwd(row.balance) }),
      createEl("td", { className: statusClass, text: statusText })
    ]);
  });

  dom.compoundFallbackTableBody.replaceChildren(...rows);
}

function renderCompoundChart(yearly, targetAmount) {
  if (typeof window.Chart === "undefined") {
    if (state.charts.compound) {
      state.charts.compound.destroy();
      state.charts.compound = null;
    }
    dom.compoundOfflineNotice.classList.remove("hidden");
    dom.compoundChartCard.classList.add("hidden");
    dom.compoundFallbackTableWrap.classList.remove("hidden");
    renderCompoundFallbackTable(yearly, targetAmount);
    return;
  }

  dom.compoundOfflineNotice.classList.add("hidden");
  dom.compoundChartCard.classList.remove("hidden");
  dom.compoundFallbackTableWrap.classList.add("hidden");

  if (state.charts.compound) {
    state.charts.compound.destroy();
    state.charts.compound = null;
  }

  const labels = yearly.map((row) => `第 ${row.year} 年`);
  const datasets = [
    {
      label: "預估總資產（複利曲線）",
      data: yearly.map((row) => Math.round(row.balance)),
      borderColor: "#2563eb",
      backgroundColor: "rgba(37, 99, 235, 0.12)",
      borderWidth: 2.5,
      fill: true,
      tension: 0.2,
      pointRadius: yearly.length > 25 ? 2 : 3,
      pointHoverRadius: 6
    },
    {
      label: "累計投入本金（無投資基準）",
      data: yearly.map((row) => Math.round(row.principal)),
      borderColor: "#64748b",
      backgroundColor: "transparent",
      borderWidth: 2,
      fill: false,
      tension: 0.1,
      pointRadius: yearly.length > 25 ? 1.5 : 2.5,
      pointHoverRadius: 5
    }
  ];

  if (targetAmount > 0) {
    datasets.push({
      label: `目標金額參考線（${formatTwd(targetAmount)}）`,
      data: yearly.map(() => Math.round(targetAmount)),
      borderColor: "#059669",
      backgroundColor: "transparent",
      borderWidth: 2,
      borderDash: [8, 5],
      fill: false,
      pointRadius: 0,
      pointHoverRadius: 0
    });
  }

  state.charts.compound = new window.Chart(dom.compoundLineCanvas, {
    type: "line",
    data: { labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: {
        mode: "index",
        intersect: false
      },
      plugins: {
        legend: {
          position: "bottom",
          labels: { boxWidth: 14, padding: 14 }
        },
        tooltip: {
          callbacks: {
            title(items) {
              const idx = items?.[0]?.dataIndex ?? 0;
              const row = yearly[idx];
              return row ? `第 ${row.year} 年底試算` : "";
            },
            label(ctx) {
              const val = Number(ctx.raw) || 0;
              return ` ${ctx.dataset.label}：${formatTwd(val)}`;
            },
            afterBody(items) {
              const idx = items?.[0]?.dataIndex ?? 0;
              const row = yearly[idx];
              if (!row) return [];
              const lines = [` 累計複利收益：${formatTwd(row.gain)}`];
              if (targetAmount > 0) {
                if (row.balance >= targetAmount - 1e-6) {
                  lines.push(" 目標狀態：已達成目標");
                } else {
                  lines.push(` 距目標尚缺：${formatTwd(targetAmount - row.balance)}`);
                }
              }
              return lines;
            }
          }
        }
      },
      scales: {
        x: {
          ticks: {
            maxRotation: 0,
            autoSkip: true,
            maxTicksLimit: 12
          }
        },
        y: {
          beginAtZero: true,
          ticks: {
            callback(value) {
              return `NT$ ${Number(value).toLocaleString("zh-TW")}`;
            }
          }
        }
      }
    }
  });
}

function renderCompoundSimulation() {
  if (!dom.compoundForm) return;

  const principal = parseCompoundField(dom.compoundPrincipal, 0);
  const monthly = parseCompoundField(dom.compoundMonthly, 0);
  const annualRate = parseCompoundField(dom.compoundAnnualRate, 0);
  const rawYears = parseCompoundField(dom.compoundYears, NaN);
  const targetAmount = parseCompoundField(dom.compoundGoalAmountInput, 0);

  let errorMsg = "";
  if (!Number.isFinite(principal) || principal < 0) {
    errorMsg = "期初本金須為大於或等於 0 的數字。";
  } else if (!Number.isFinite(monthly) || monthly < 0) {
    errorMsg = "每月定期定額投入須為大於或等於 0 的數字。";
  } else if (!Number.isFinite(annualRate) || annualRate < 0 || annualRate > 20) {
    errorMsg = "預估年化報酬率須介於 0% ～ 20% 之間。";
  } else if (!Number.isInteger(rawYears) || rawYears < 1 || rawYears > 40) {
    errorMsg = "投資年限須為 1 ～ 40 之間的整數年。";
  } else if (!Number.isFinite(targetAmount) || targetAmount < 0) {
    errorMsg = "參考目標金額須為大於或等於 0 的數字。";
  }

  if (errorMsg) {
    dom.compoundInvalidNotice.textContent = errorMsg;
    dom.compoundInvalidNotice.classList.remove("hidden");
    dom.compoundFinalBalance.textContent = "-";
    dom.compoundTotalPrincipal.textContent = "-";
    dom.compoundTotalGain.textContent = "-";
    dom.compoundReachYear.textContent = "-";
    dom.compoundReachYear.className = "compound-stat-value";
    dom.compoundReachSub.textContent = "請修正上方參數後重新試算";
    if (state.charts.compound) {
      state.charts.compound.destroy();
      state.charts.compound = null;
    }
    dom.compoundFallbackTableBody.replaceChildren();
    return;
  }

  dom.compoundInvalidNotice.classList.add("hidden");
  dom.compoundInvalidNotice.textContent = "";

  const years = rawYears;
  const result = calculateCompoundSchedule({ principal, monthly, annualRate, years });
  const gainSharePct =
    result.finalBalance > 0 ? ((result.finalGain / result.finalBalance) * 100).toFixed(1) : "0.0";

  dom.compoundFinalBalance.textContent = formatTwd(result.finalBalance);
  dom.compoundFinalSub.textContent = `第 ${years} 年底預估總資產（年化 ${annualRate.toFixed(1)}%）`;

  dom.compoundTotalPrincipal.textContent = formatTwd(result.finalPrincipal);
  dom.compoundPrincipalSub.textContent = `期初 ${formatTwd(principal)} ＋ 每月 ${formatTwd(monthly)} × ${years * 12} 期`;

  dom.compoundTotalGain.textContent = formatTwd(result.finalGain);
  dom.compoundGainSub.textContent =
    annualRate === 0
      ? "0% 利率情境（無複利投資收益）"
      : `佔最終總資產 ${gainSharePct}%`;

  dom.compoundReachYear.className = "compound-stat-value";
  if (targetAmount > 0) {
    const reachedRow = result.yearly.find((row) => row.balance >= targetAmount - 1e-6);
    if (reachedRow) {
      dom.compoundReachYear.textContent = `第 ${reachedRow.year} 年達成`;
      dom.compoundReachYear.classList.add("text-positive");
      dom.compoundReachSub.textContent =
        reachedRow.year === 0
          ? `期初本金已達目標 ${formatTwd(targetAmount)}`
          : `該年底預估達 ${formatTwd(reachedRow.balance)}（目標 ${formatTwd(targetAmount)}）`;
    } else {
      dom.compoundReachYear.textContent = "需提高投入或延長年限";
      dom.compoundReachYear.classList.add("text-warning");
      dom.compoundReachSub.textContent = `第 ${years} 年底尚缺 ${formatTwd(targetAmount - result.finalBalance)}`;
    }
  } else {
    dom.compoundReachYear.textContent = "未設定目標";
    dom.compoundReachSub.textContent = "請選取上方理財目標或輸入自訂金額";
  }

  renderCompoundChart(result.yearly, targetAmount);
}

// ============================================================================
// 10E. AI 智慧財務健檢顧問（五維健康評分＋Gemini API 串接＋免金鑰降級）
// ============================================================================
function clampScore(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round(Math.max(0, Math.min(100, num)));
}

function getHealthGradeInfo(score) {
  if (score >= 90) {
    return {
      grade: "A+",
      className: "advisor-grade-aplus",
      title: "財務體質極佳",
      summary: "各項指標表現優異，現金流、資產配置與風險控管維持高度平衡。"
    };
  }
  if (score >= 80) {
    return {
      grade: "A",
      className: "advisor-grade-a",
      title: "財務狀況優良",
      summary: "整體財務基礎穩固，針對少數偏低維度微調即可邁向滿分配置。"
    };
  }
  if (score >= 65) {
    return {
      grade: "B",
      className: "advisor-grade-b",
      title: "財務穩健可精進",
      summary: "具備良好理財基礎，建議優先補強分數偏低的維度以提升抗風險能力。"
    };
  }
  if (score >= 50) {
    return {
      grade: "C",
      className: "advisor-grade-c",
      title: "財務結構需調整",
      summary: "部分核心指標偏弱或存在集中／超支訊號，建議近期檢視收支與配置。"
    };
  }
  return {
    grade: "D",
    className: "advisor-grade-d",
    title: "財務風險偏高",
    summary: "多項指標呈現警戒狀態，建議立即盤點現金流、負債與資產分散度。"
  };
}

function getDimensionTone(score) {
  if (score >= 80) return "good";
  if (score >= 65) return "mid";
  if (score >= 45) return "warn";
  return "danger";
}

function computeBudgetDisciplineMetrics() {
  const evaluatedMonth = getDefaultBudgetMonth();
  const budget = getActiveMonthlyBudget();
  const hasAnyBudget =
    budget.totalLimit > 0 || CATEGORIES.expense.some((cat) => (budget.categories[cat] || 0) > 0);

  let totalSpent = 0;
  const spentByCat = new Map();
  for (const cat of CATEGORIES.expense) {
    spentByCat.set(cat, 0);
  }

  for (const tx of state.transactions) {
    if (tx.type !== "expense") continue;
    if (extractMonthFromDate(tx.date) !== evaluatedMonth) continue;
    const amt = Number(tx.amount) || 0;
    totalSpent += amt;
    const cat = spentByCat.has(tx.category) ? tx.category : "其他支出";
    spentByCat.set(cat, (spentByCat.get(cat) || 0) + amt);
  }

  const overItems = [];
  const warnItems = [];
  let configuredCatCount = 0;

  const totalStatus = evaluateBudgetStatus(totalSpent, budget.totalLimit);
  if (budget.totalLimit > 0) {
    if (totalStatus.level === "over") {
      overItems.push({
        name: "每月總預算",
        spent: totalSpent,
        limit: budget.totalLimit,
        overAmount: totalStatus.overAmount,
        pct: totalStatus.pct
      });
    } else if (totalStatus.level === "warn") {
      warnItems.push({
        name: "每月總預算",
        spent: totalSpent,
        limit: budget.totalLimit,
        pct: totalStatus.pct
      });
    }
  }

  for (const cat of CATEGORIES.expense) {
    const limit = budget.categories[cat] || 0;
    if (limit <= 0) continue;
    configuredCatCount += 1;
    const spent = spentByCat.get(cat) || 0;
    const status = evaluateBudgetStatus(spent, limit);
    if (status.level === "over") {
      overItems.push({
        name: cat,
        spent,
        limit,
        overAmount: status.overAmount,
        pct: status.pct
      });
    } else if (status.level === "warn") {
      warnItems.push({
        name: cat,
        spent,
        limit,
        pct: status.pct
      });
    }
  }

  return {
    evaluatedMonth,
    hasAnyBudget,
    totalSpent,
    totalLimit: budget.totalLimit,
    totalStatus,
    configuredCatCount,
    overItems,
    warnItems
  };
}

function computeFinancialHealth() {
  const snapshot = computeAssetSnapshot();
  const allocation = computeAssetAllocation();
  const budgetMetrics = computeBudgetDisciplineMetrics();
  const { txSum, totalAssets, totalLiabilities, netWorth } = snapshot;

  // 1. 儲蓄能力（儲蓄率 = 收支現金結餘 ÷ 總收入）
  let savingsScore = 50;
  let savingsRatePct = null;
  let savingsRatioText = "尚無收支資料";
  let savingsComment = "尚未登錄收支紀錄，新增收支後將自動計算真實儲蓄率。";
  let savingsAlert = "";

  if (txSum.totalIncome <= 0 && txSum.totalExpense > 0) {
    savingsScore = 15;
    savingsRatioText = "僅有支出無收入";
    savingsComment = `累計支出 ${formatTwd(txSum.totalExpense)} 且尚無收入紀錄，現金結餘為負。`;
    savingsAlert = "現金流赤字";
  } else if (txSum.totalIncome > 0) {
    savingsRatePct = (txSum.balance / txSum.totalIncome) * 100;
    savingsRatioText = `儲蓄率 ${savingsRatePct.toFixed(1)}%`;
    if (savingsRatePct >= 35) {
      savingsScore = 100;
      savingsComment = "儲蓄率表現優異（≥35%），具備充裕資金可投入長期複利。";
    } else if (savingsRatePct >= 20) {
      savingsScore = clampScore(80 + ((savingsRatePct - 20) / 15) * 20);
      savingsComment = "儲蓄率達健康水準（20%～35%），可持續維持穩定存蓄紀律。";
    } else if (savingsRatePct >= 10) {
      savingsScore = clampScore(60 + ((savingsRatePct - 10) / 10) * 20);
      savingsComment = "儲蓄率尚可，建議檢視非必要支出以朝 20% 以上目標邁進。";
    } else if (savingsRatePct >= 0) {
      savingsScore = clampScore(40 + (savingsRatePct / 10) * 20);
      savingsComment = "儲蓄率偏低（低於 10%），緊急預備金與投資資金累積較慢。";
      savingsAlert = "儲蓄率偏低";
    } else {
      savingsScore = clampScore(Math.max(10, 40 + savingsRatePct * 0.6));
      savingsComment = `目前入不敷出（結餘 ${formatTwd(txSum.balance)}），需優先檢討支出結構。`;
      savingsAlert = "儲蓄率為負";
    }
  }

  // 2. 負債控管（負債比 = 總負債 ÷ 總資產）
  let debtScore = 100;
  let debtRatioPct = 0;
  let debtRatioText = "負債比 0.0%";
  let debtComment = "目前無任何負債項目，財務槓桿風險極低。";
  let debtAlert = "";

  if (totalLiabilities > 0) {
    if (totalAssets <= 0) {
      debtScore = 10;
      debtRatioPct = null;
      debtRatioText = "總資產 ≤ 0（高槓桿警戒）";
      debtComment = `總負債 ${formatTwd(totalLiabilities)} 高於現有資產，建議優先擬定償債計畫。`;
      debtAlert = "負債警戒";
    } else {
      debtRatioPct = (totalLiabilities / totalAssets) * 100;
      debtRatioText = `負債比 ${debtRatioPct.toFixed(1)}%`;
      if (debtRatioPct <= 10) {
        debtScore = clampScore(90 + ((10 - debtRatioPct) / 10) * 10);
        debtComment = "負債比低於 10%，償債壓力輕微且財務結構穩健。";
      } else if (debtRatioPct <= 30) {
        debtScore = clampScore(72 + ((30 - debtRatioPct) / 20) * 18);
        debtComment = "負債比處於可控區間（10%～30%），留意分期與貸款利率成本。";
      } else if (debtRatioPct <= 50) {
        debtScore = clampScore(50 + ((50 - debtRatioPct) / 20) * 22);
        debtComment = "負債比略高（30%～50%），建議避免再增加非必要分期負債。";
        debtAlert = "負債比略高";
      } else if (debtRatioPct <= 80) {
        debtScore = clampScore(25 + ((80 - debtRatioPct) / 30) * 25);
        debtComment = "負債比偏高（50%～80%），應優先清償高利率負債以降低風險。";
        debtAlert = "負債比偏高";
      } else {
        debtScore = clampScore(Math.max(10, 25 - (debtRatioPct - 80) * 0.3));
        debtComment = "負債比超過 80%，淨資產緩衝極薄，務必立即啟動減債計畫。";
        debtAlert = "高負債警戒";
      }
    }
  }

  // 3. 投資佈局（投資資產佔比 = (台股 + 美股 + 外幣) ÷ 有效總資產）
  const assetValueMap = Object.fromEntries(allocation.items.map((item) => [item.key, item.valueTwd]));
  const investedAssetsTwd =
    (assetValueMap.twStock || 0) + (assetValueMap.usStock || 0) + (assetValueMap.fx || 0);
  const investDenominator = allocation.totalEffectiveTwd;

  let investScore = 45;
  let investRatioPct = null;
  let investRatioText = "尚無正向資產";
  let investComment = "尚未建立正向資產，建議先累積緊急預備金再逐步投入市場。";
  let investAlert = "";

  if (investDenominator > 0) {
    investRatioPct = (investedAssetsTwd / investDenominator) * 100;
    investRatioText = `投資資產佔比 ${investRatioPct.toFixed(1)}%`;
    if (investRatioPct === 0) {
      investScore = 30;
      investComment = "資產全數停泊於現金，長期易受通膨稀釋購買力，可考慮定期定額佈局。";
      investAlert = "尚未配置投資";
    } else if (investRatioPct < 25) {
      investScore = clampScore(35 + (investRatioPct / 25) * 27);
      investComment = "投資資產比重偏低（<25%），保留預備金後可逐步拉高生產性資產。";
    } else if (investRatioPct < 50) {
      investScore = clampScore(62 + ((investRatioPct - 25) / 25) * 28);
      investComment = "已展開多元投資佈局，仍有空間將多餘現金轉為長期複利部位。";
    } else if (investRatioPct <= 80) {
      investScore = clampScore(90 + (1 - Math.abs(investRatioPct - 65) / 15) * 10);
      investComment = "投資資產佔比位於黃金成長區間（50%～80%），兼顧成長與流動性。";
    } else if (investRatioPct <= 95) {
      investScore = clampScore(80 + ((95 - investRatioPct) / 15) * 10);
      investComment = "投資積極度高，建議確認是否保留足額 3～6 個月緊急預備金。";
    } else {
      investScore = 72;
      investComment = "投資佔比超過 95%，現金緩衝極低，遇到突發支出恐被迫變現資產。";
      investAlert = "現金緩衝偏低";
    }
  }

  // 4. 風險分散度（檢視現金／台股／美股／外幣四大類單一最高佔比）
  let divScore = 50;
  let maxAssetItem = null;
  let divRatioText = "尚無資產可評估";
  let divComment = "尚無正向資產部位，新增多類資產後將自動評估集中度風險。";
  let divAlert = "";

  if (allocation.totalEffectiveTwd > 0) {
    maxAssetItem = allocation.items.reduce(
      (best, item) => (!best || item.currentPct > best.currentPct ? item : best),
      null
    );
    const maxShare = maxAssetItem ? maxAssetItem.currentPct : 0;
    const maxLabel = maxAssetItem ? maxAssetItem.shortLabel : "-";
    divRatioText = `最高單一佔比：${maxLabel} ${maxShare.toFixed(1)}%`;

    if (maxShare <= 40) {
      divScore = clampScore(90 + ((40 - maxShare) / 15) * 10);
      divComment = `四大資產配置相當均衡（最高 ${maxLabel} 僅佔 ${maxShare.toFixed(1)}%），分散效果佳。`;
    } else if (maxShare <= 55) {
      divScore = clampScore(75 + ((55 - maxShare) / 15) * 15);
      divComment = `分散度良好，${maxLabel} 為主力部位（${maxShare.toFixed(1)}%），風險尚屬可控。`;
    } else if (maxShare <= 70) {
      divScore = clampScore(55 + ((70 - maxShare) / 15) * 20);
      divComment = `部位略為集中於「${maxLabel}」（${maxShare.toFixed(1)}%），建議逐步分散至其他類別。`;
      divAlert = "集中度略高";
    } else if (maxShare <= 85) {
      divScore = clampScore(32 + ((85 - maxShare) / 15) * 23);
      divComment = `單一類別「${maxLabel}」佔比達 ${maxShare.toFixed(1)}%，波動風險偏高，建議再平衡。`;
      divAlert = "集中度過高警示";
    } else {
      divScore = clampScore(Math.max(15, 32 - (maxShare - 85) * 1.1));
      divComment = `資產高度集中於「${maxLabel}」（${maxShare.toFixed(1)}%），缺乏跨市場保護傘。`;
      divAlert = "高度集中警示";
    }
  }

  // 5. 預算執行紀律（比對最新有支出月份的預算設定與是否超支）
  let budgetScore = 60;
  let budgetRatioText = `${budgetMetrics.evaluatedMonth} 尚未設定預算`;
  let budgetComment = "尚未設定月度預算上限（中性基準分 60），建議前往「月度預算」設定上限以強化支出紀律。";
  let budgetAlert = "尚未設定預算";

  if (budgetMetrics.hasAnyBudget) {
    budgetAlert = "";
    let penalty = 0;
    const totalOver = budgetMetrics.totalLimit > 0 && budgetMetrics.totalStatus.level === "over";
    const totalWarn = budgetMetrics.totalLimit > 0 && budgetMetrics.totalStatus.level === "warn";

    if (totalOver) {
      const overPct = Math.max(0, (budgetMetrics.totalStatus.pct || 100) - 100);
      penalty += 25 + Math.min(25, overPct * 0.5);
    } else if (totalWarn) {
      penalty += 10;
    }

    const catOverCount = budgetMetrics.overItems.filter((item) => item.name !== "每月總預算").length;
    const catWarnCount = budgetMetrics.warnItems.filter((item) => item.name !== "每月總預算").length;
    penalty += Math.min(45, catOverCount * 12) + Math.min(16, catWarnCount * 4);
    budgetScore = clampScore(Math.max(15, 100 - penalty));

    if (budgetMetrics.totalLimit > 0) {
      budgetRatioText = `${budgetMetrics.evaluatedMonth} 總預算執行 ${budgetMetrics.totalStatus.pct.toFixed(1)}%`;
    } else {
      budgetRatioText = `${budgetMetrics.evaluatedMonth} 追蹤 ${budgetMetrics.configuredCatCount} 類預算`;
    }

    if (budgetMetrics.overItems.length > 0) {
      const names = budgetMetrics.overItems.slice(0, 3).map((i) => i.name).join("、");
      budgetComment = `${budgetMetrics.evaluatedMonth} 共 ${budgetMetrics.overItems.length} 項超支或達上限（${names}），需控管消費節奏。`;
      budgetAlert = `${budgetMetrics.overItems.length} 項預算超支`;
    } else if (budgetMetrics.warnItems.length > 0) {
      const names = budgetMetrics.warnItems.slice(0, 3).map((i) => i.name).join("、");
      budgetComment = `${budgetMetrics.evaluatedMonth} 未超支，但 ${names} 已達預算 80% 以上，請留意月底開銷。`;
      budgetAlert = "接近預算上限";
    } else {
      budgetComment = `${budgetMetrics.evaluatedMonth} 所有已設預算項目皆在安全範圍內，支出紀律表現優異。`;
    }
  }

  const dimensions = [
    {
      key: "savings",
      label: "儲蓄能力",
      shortLabel: "儲蓄能力",
      score: savingsScore,
      ratioText: savingsRatioText,
      comment: savingsComment,
      alert: savingsAlert,
      tone: getDimensionTone(savingsScore)
    },
    {
      key: "debt",
      label: "負債控管",
      shortLabel: "負債控管",
      score: debtScore,
      ratioText: debtRatioText,
      comment: debtComment,
      alert: debtAlert,
      tone: getDimensionTone(debtScore)
    },
    {
      key: "investing",
      label: "投資佈局",
      shortLabel: "投資佈局",
      score: investScore,
      ratioText: investRatioText,
      comment: investComment,
      alert: investAlert,
      tone: getDimensionTone(investScore)
    },
    {
      key: "diversification",
      label: "風險分散度",
      shortLabel: "風險分散",
      score: divScore,
      ratioText: divRatioText,
      comment: divComment,
      alert: divAlert,
      tone: getDimensionTone(divScore)
    },
    {
      key: "budget",
      label: "預算執行紀律",
      shortLabel: "預算紀律",
      score: budgetScore,
      ratioText: budgetRatioText,
      comment: budgetComment,
      alert: budgetAlert,
      tone: getDimensionTone(budgetScore)
    }
  ];

  const overallScore = clampScore(
    dimensions.reduce((sum, d) => sum + d.score, 0) / dimensions.length
  );
  const gradeInfo = getHealthGradeInfo(overallScore);

  return {
    overallScore,
    gradeInfo,
    dimensions,
    snapshot,
    allocation,
    budgetMetrics,
    metrics: {
      savingsRatePct,
      debtRatioPct,
      investAssetsTwd: investedAssetsTwd,
      investRatioPct,
      maxAssetItem,
      netWorth
    }
  };
}

function renderAdvisorRadarChart(health) {
  if (!dom.advisorRadarCanvas) return;

  if (typeof window.Chart === "undefined") {
    if (state.charts.advisorRadar) {
      state.charts.advisorRadar.destroy();
      state.charts.advisorRadar = null;
    }
    dom.advisorRadarOfflineNotice.classList.remove("hidden");
    dom.advisorRadarFallback.classList.remove("hidden");
    dom.advisorRadarCard.classList.add("hidden");

    const rows = health.dimensions.map((dim) => {
      const fill = createEl("div", { className: `advisor-bar-fill advisor-fill-${dim.tone}` });
      fill.style.width = `${dim.score}%`;
      return createEl("div", { className: "advisor-bar-row" }, [
        createEl("div", { className: "advisor-bar-head" }, [
          createEl("span", { text: `${dim.label}（${dim.ratioText}）` }),
          createEl("span", { text: `${dim.score} / 100` })
        ]),
        createEl("div", { className: "advisor-bar-track" }, [fill])
      ]);
    });
    dom.advisorRadarFallback.replaceChildren(...rows);
    return;
  }

  dom.advisorRadarOfflineNotice.classList.add("hidden");
  dom.advisorRadarFallback.classList.add("hidden");
  dom.advisorRadarCard.classList.remove("hidden");

  if (state.charts.advisorRadar) {
    state.charts.advisorRadar.destroy();
    state.charts.advisorRadar = null;
  }

  const labels = health.dimensions.map((d) => d.shortLabel);
  const scores = health.dimensions.map((d) => d.score);

  state.charts.advisorRadar = new window.Chart(dom.advisorRadarCanvas, {
    type: "radar",
    data: {
      labels,
      datasets: [
        {
          label: "財務健康評分",
          data: scores,
          fill: true,
          backgroundColor: "rgba(37, 99, 235, 0.18)",
          borderColor: "#2563eb",
          borderWidth: 2.5,
          pointBackgroundColor: "#2563eb",
          pointBorderColor: "#ffffff",
          pointBorderWidth: 2,
          pointRadius: 4,
          pointHoverRadius: 6
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label(ctx) {
              const dim = health.dimensions[ctx.dataIndex];
              if (!dim) return ` ${ctx.raw} 分`;
              return ` ${dim.label}：${dim.score} 分（${dim.ratioText}）`;
            }
          }
        }
      },
      scales: {
        r: {
          min: 0,
          max: 100,
          ticks: {
            stepSize: 20,
            backdropColor: "transparent",
            color: "#64748b",
            font: { size: 11 }
          },
          grid: {
            color: "#e2e8f0"
          },
          angleLines: {
            color: "#e2e8f0"
          },
          pointLabels: {
            color: "#1e293b",
            font: { size: 12, weight: "600" }
          }
        }
      }
    }
  });
}

function renderAdvisorDimensionsList(health) {
  if (!dom.advisorDimensionsList) return;

  const cards = health.dimensions.map((dim) => {
    const scoreBadgeClass =
      dim.tone === "good"
        ? "badge badge-income"
        : dim.tone === "mid"
        ? "badge badge-twd"
        : dim.tone === "warn"
        ? "badge badge-viewer"
        : "badge badge-expense";

    const nameNodes = [createEl("span", { text: dim.label })];
    if (dim.alert) {
      nameNodes.push(
        createEl("span", {
          className: dim.tone === "danger" ? "badge badge-expense" : "badge badge-viewer",
          text: dim.alert
        })
      );
    }

    return createEl("article", { className: `advisor-dim-card advisor-dim-card-${dim.tone}` }, [
      createEl("div", { className: "advisor-dim-top" }, [
        createEl("div", { className: "advisor-dim-name" }, nameNodes),
        createEl("div", { className: "advisor-dim-right" }, [
          createEl("span", { className: "advisor-dim-ratio", text: dim.ratioText }),
          createEl("span", { className: scoreBadgeClass, text: `${dim.score} 分` })
        ])
      ]),
      createEl("p", { className: "advisor-dim-comment", text: dim.comment })
    ]);
  });

  dom.advisorDimensionsList.replaceChildren(...cards);
}

function renderAdvisorHealth() {
  if (!dom.advisorSection) return;
  const health = computeFinancialHealth();
  state.advisorLastHealth = health;

  const { overallScore, gradeInfo } = health;
  dom.advisorTotalScoreChip.textContent = `${overallScore} / 100`;
  dom.advisorGradeChip.className = `badge advisor-grade-badge ${gradeInfo.className}`;
  dom.advisorGradeChip.textContent = `等級 ${gradeInfo.grade}`;

  dom.advisorScoreValue.textContent = String(overallScore);
  dom.advisorScoreTitle.textContent = gradeInfo.title;
  dom.advisorGradeBadge.className = `badge advisor-grade-badge ${gradeInfo.className}`;
  dom.advisorGradeBadge.textContent = `等級 ${gradeInfo.grade}`;
  dom.advisorScoreSummary.textContent = gradeInfo.summary;

  renderAdvisorRadarChart(health);
  renderAdvisorDimensionsList(health);
}

// Gemini API Key 本機儲存（嚴禁寫入 Firestore）
function loadSavedGeminiApiKey() {
  if (!dom.advisorApiKeyInput) return;
  try {
    const saved = window.localStorage.getItem(GEMINI_API_KEY_STORAGE) || "";
    dom.advisorApiKeyInput.value = saved;
    updateAdvisorKeyStatusUI(Boolean(saved));
  } catch (err) {
    console.warn("讀取本機 Gemini API Key 失敗:", err);
    updateAdvisorKeyStatusUI(false);
  }
}

function updateAdvisorKeyStatusUI(isStoredLocally) {
  if (!dom.advisorKeyStatus) return;
  dom.advisorKeyStatus.classList.remove("text-positive", "muted-text");
  if (isStoredLocally) {
    dom.advisorKeyStatus.classList.add("text-positive");
    dom.advisorKeyStatus.textContent = "已儲存至本機瀏覽器 localStorage（僅本機可用，未同步至雲端）";
  } else {
    dom.advisorKeyStatus.classList.add("muted-text");
    dom.advisorKeyStatus.textContent = "目前本機未儲存金鑰（可直接輸入單次使用，或留空以本地定量模式診斷）";
  }
}

function handleSaveGeminiKey() {
  const key = String(dom.advisorApiKeyInput?.value || "").trim();
  if (!key) {
    showToast("請先輸入 Gemini API Key 再點選儲存至本機", "error");
    return;
  }
  try {
    window.localStorage.setItem(GEMINI_API_KEY_STORAGE, key);
    updateAdvisorKeyStatusUI(true);
    showToast("已將 Gemini API Key 儲存至本機瀏覽器（不會寫入雲端）", "success");
  } catch (err) {
    showToast("無法寫入本機瀏覽器儲存空間，可改為直接單次診斷使用", "error");
  }
}

function handleClearGeminiKey() {
  try {
    window.localStorage.removeItem(GEMINI_API_KEY_STORAGE);
  } catch (err) {
    console.warn("清除 localStorage 金鑰失敗:", err);
  }
  if (dom.advisorApiKeyInput) {
    dom.advisorApiKeyInput.value = "";
  }
  updateAdvisorKeyStatusUI(false);
  showToast("已清除本機儲存與輸入框中的 Gemini API Key", "success");
}

function setAdvisorStatusNotice(message, variant = "info") {
  if (!dom.advisorStatusNotice) return;
  if (!message) {
    dom.advisorStatusNotice.classList.add("hidden");
    dom.advisorStatusNotice.textContent = "";
    return;
  }
  dom.advisorStatusNotice.className = `alert-banner alert-${variant}`;
  dom.advisorStatusNotice.textContent = message;
  dom.advisorStatusNotice.classList.remove("hidden");
}

function setAdvisorLoadingState(isLoading) {
  state.advisorLoading = Boolean(isLoading);
  if (!dom.advisorRunBtn) return;
  dom.advisorRunBtn.disabled = state.advisorLoading;
  dom.advisorRunBtn.textContent = state.advisorLoading
    ? "AI 財務診斷分析中（最多等待 20 秒）…"
    : "開始 AI 智慧診斷";
}

function resetAdvisorDiagnosticState() {
  state.advisorRequestId += 1;
  if (state.advisorAbortController) {
    state.advisorAbortController.abort();
    state.advisorAbortController = null;
  }
  setAdvisorLoadingState(false);
  state.advisorLastReportText = "";
  setAdvisorStatusNotice("");
  if (dom.advisorResultCard) {
    dom.advisorResultCard.classList.add("hidden");
  }
  if (dom.advisorResultBody) {
    dom.advisorResultBody.replaceChildren();
  }
  if (dom.advisorResultPlaceholder) {
    dom.advisorResultPlaceholder.classList.remove("hidden");
  }
}

// 建立完全去識別化的彙總財務 JSON（嚴格排除 Email、真實姓名與任何個資）
function buildDeidentifiedFinancialSummary(health) {
  const { snapshot, allocation, budgetMetrics, dimensions, overallScore, gradeInfo, metrics } = health;
  const goalsSummary = state.goals.map((goal) => {
    const targetAmount = Math.max(1, Math.round(Number(goal.targetAmount) || 0));
    const currentAmount = Math.round(resolveGoalCurrentAmount(goal, snapshot));
    const progressPct = Number(((currentAmount / targetAmount) * 100).toFixed(1));
    return {
      goalName: String(goal.name || "理財目標").slice(0, 50),
      fundingMode: GOAL_FUNDING_LABELS[goal.fundingMode] || "手動累積金額",
      currentAmountTwd: currentAmount,
      targetAmountTwd: targetAmount,
      shortfallTwd: Math.max(0, targetAmount - currentAmount),
      progressPct,
      targetDate: goal.targetDate || "未設定"
    };
  });

  return {
    currency: "TWD",
    usdExchangeRate: Number(snapshot.usdRate.toFixed(2)),
    cashflow: {
      totalIncomeTwd: Math.round(snapshot.txSum.totalIncome),
      totalExpenseTwd: Math.round(snapshot.txSum.totalExpense),
      cashBalanceTwd: Math.round(snapshot.txSum.balance),
      savingsRatePct:
        metrics.savingsRatePct === null ? null : Number(metrics.savingsRatePct.toFixed(1))
    },
    assets: {
      totalAssetsTwd: Math.round(snapshot.totalAssets),
      effectiveAllocationTotalTwd: Math.round(allocation.totalEffectiveTwd),
      breakdown: allocation.items.map((item) => ({
        category: item.label,
        valueTwd: Math.round(item.valueTwd),
        sharePct: Number(item.currentPct.toFixed(1))
      })),
      investmentAssetsTwd: Math.round(metrics.investAssetsTwd),
      investmentRatioPct:
        metrics.investRatioPct === null ? null : Number(metrics.investRatioPct.toFixed(1))
    },
    liabilities: {
      totalLiabilitiesTwd: Math.round(snapshot.totalLiabilities),
      itemCount: state.liabilities.length,
      debtToAssetPct:
        metrics.debtRatioPct === null ? null : Number(metrics.debtRatioPct.toFixed(1))
    },
    netWorthTwd: Math.round(snapshot.netWorth),
    budget: {
      evaluatedMonth: budgetMetrics.evaluatedMonth,
      hasBudgetConfigured: budgetMetrics.hasAnyBudget,
      monthlyTotalSpentTwd: Math.round(budgetMetrics.totalSpent),
      monthlyTotalLimitTwd: Math.round(budgetMetrics.totalLimit),
      overBudgetItems: budgetMetrics.overItems.map((item) => ({
        name: item.name,
        spentTwd: Math.round(item.spent),
        limitTwd: Math.round(item.limit),
        overAmountTwd: Math.round(item.overAmount)
      }))
    },
    goals: goalsSummary,
    healthEvaluation: {
      overallScore,
      grade: gradeInfo.grade,
      dimensions: dimensions.map((d) => ({
        name: d.label,
        score: d.score,
        ratio: d.ratioText,
        alert: d.alert || "正常"
      }))
    }
  };
}

async function callGeminiAdvisor(apiKey, model, userQuestion, summary) {
  const safeModel = GEMINI_ALLOWED_MODELS.includes(model) ? model : "gemini-2.5-flash";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(safeModel)}:generateContent`;

  const systemText = [
    "你是一位專業且務實的個人財務健檢顧問，請一律使用繁體中文（台灣用語）與新台幣（NT$）回覆。",
    "請根據使用者提供的去識別化財務彙總數據與提問，輸出結構清晰、具體可執行的財務健檢建議。",
    "回覆必須嚴格包含以下三個主標題段落（不可省略）：",
    "1. 現況亮點",
    "2. 潛在風險警訊",
    "3. 具體三步驟改善行動計畫",
    "每段請條列 2～3 點（第 3 段必須為明確的步驟一、步驟二、步驟三），並引用實際台幣金額與比率數據。請勿使用 HTML 標籤或 Markdown 表格，僅使用純文字標題與條列清單。"
  ].join("\n");

  const promptText = [
    `使用者提問：${userQuestion}`,
    "",
    "以下是去識別化之個人財務彙總數據（單位：TWD）：",
    JSON.stringify(summary, null, 2)
  ].join("\n");

  const controller = new AbortController();
  state.advisorAbortController = controller;
  let timedOut = false;
  const timeoutId = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, GEMINI_TIMEOUT_MS);

  try {
    const response = await window.fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemText }]
        },
        contents: [
          {
            role: "user",
            parts: [{ text: promptText }]
          }
        ],
        generationConfig: {
          temperature: 0.4,
          maxOutputTokens: 1600
        }
      }),
      signal: controller.signal
    });

    if (!response.ok) {
      let detail = "";
      try {
        const errJson = await response.json();
        detail = errJson?.error?.message ? `（${errJson.error.message}）` : "";
      } catch {
        detail = "";
      }

      if (response.status === 400 || response.status === 401 || response.status === 403) {
        throw new Error(`Gemini API 金鑰無效或無存取權限（HTTP ${response.status}）${detail}`);
      }
      if (response.status === 429) {
        throw new Error(`Gemini API 呼叫額度不足或觸發頻率限制（HTTP 429）${detail}`);
      }
      throw new Error(`Gemini API 服務回應異常（HTTP ${response.status}）${detail}`);
    }

    const data = await response.json();
    const parts = data?.candidates?.[0]?.content?.parts;
    const text = Array.isArray(parts)
      ? parts.map((p) => (typeof p?.text === "string" ? p.text : "")).join("\n").trim()
      : "";

    if (!text) {
      throw new Error("Gemini API 未回傳可讀取的文字建議內容");
    }

    return { text, model: safeModel };
  } catch (err) {
    if (err?.name === "AbortError") {
      if (timedOut) {
        throw new Error("Gemini API 請求逾時（超過 20 秒未回應）");
      }
      const cancelledErr = new Error("請求已取消");
      cancelledErr.isCancelled = true;
      throw cancelledErr;
    }
    if (err instanceof TypeError) {
      throw new Error("無法連線至 Gemini API（請檢查網路連線或瀏覽器連線環境）");
    }
    throw err;
  } finally {
    window.clearTimeout(timeoutId);
    if (state.advisorAbortController === controller) {
      state.advisorAbortController = null;
    }
  }
}

// 免金鑰降級模式：依實際五維分數與台幣金額動態產生結構化三段式診斷報告
function generateLocalDiagnosticReport(health, summary, userQuestion) {
  const { overallScore, gradeInfo, dimensions, snapshot, allocation, budgetMetrics, metrics } = health;
  const { txSum, totalAssets, totalLiabilities, netWorth } = snapshot;

  const sortedByHigh = [...dimensions].sort((a, b) => b.score - a.score);
  const sortedByLow = [...dimensions].sort((a, b) => a.score - b.score);
  const topDim = sortedByHigh[0];
  const lowDim1 = sortedByLow[0];
  const lowDim2 = sortedByLow[1];

  const isFocusConcentration = /集中|分散|風險|配置/.test(userQuestion);
  const isFocusGoals = /目標|複利|達成|加速/.test(userQuestion);

  // 1. 現況亮點
  const highlights = [];
  highlights.push(
    `綜合財務健康評分為 **${overallScore} / 100 分（等級 ${gradeInfo.grade}・${gradeInfo.title}）**，目前總資產 ${formatTwd(totalAssets)}、總負債 ${formatTwd(totalLiabilities)}、淨資產 ${formatTwd(netWorth)}。`
  );
  if (topDim) {
    highlights.push(
      `表現最佳維度為「**${topDim.label}**」（${topDim.score} 分，${topDim.ratioText}）：${topDim.comment}`
    );
  }
  if (totalLiabilities <= 0) {
    highlights.push("目前維持零負債狀態，無額外利息支出壓力，有助將每期結餘全數轉化為資產累積。");
  } else if (txSum.balance > 0) {
    highlights.push(
      `收支維持正向現金流，累積結餘 ${formatTwd(txSum.balance)}（總收入 ${formatTwd(txSum.totalIncome)}、總支出 ${formatTwd(txSum.totalExpense)}）。`
    );
  } else if (metrics.investAssetsTwd > 0) {
    highlights.push(
      `已建立 ${formatTwd(metrics.investAssetsTwd)} 的投資與外幣部位，開始運用市場複利效果。`
    );
  }

  if (summary.goals.length > 0) {
    const achievedCount = summary.goals.filter((g) => g.progressPct >= 100).length;
    const leadingGoal = [...summary.goals].sort((a, b) => b.progressPct - a.progressPct)[0];
    highlights.push(
      `已設定 ${summary.goals.length} 筆理財目標（已達成 ${achievedCount} 筆），進度最領先為「${leadingGoal.goalName}」（${leadingGoal.progressPct}%，已累積 ${formatTwd(leadingGoal.currentAmountTwd)}）。`
    );
  }

  // 2. 潛在風險警訊
  const risks = [];
  if (metrics.maxAssetItem && metrics.maxAssetItem.currentPct > 55) {
    risks.push(
      `**資產集中度偏高**：單一類別「${metrics.maxAssetItem.label}」金額達 ${formatTwd(metrics.maxAssetItem.valueTwd)}，佔有效配置資產 **${metrics.maxAssetItem.currentPct.toFixed(1)}%**，若該市場或幣別劇烈波動將直接衝擊整體淨值。`
    );
  }
  if (txSum.balance < 0) {
    risks.push(
      `**現金流呈負值**：目前收支現金結餘為 ${formatTwd(txSum.balance)}，入不敷出將侵蝕既有儲蓄並阻礙資產累積。`
    );
  } else if (metrics.savingsRatePct !== null && metrics.savingsRatePct < 15) {
    risks.push(
      `**儲蓄動能偏弱**：目前儲蓄率僅 ${metrics.savingsRatePct.toFixed(1)}%（結餘 ${formatTwd(txSum.balance)}），建議至少拉升至 20% 以上以強化長期複利速度。`
    );
  }
  if (totalLiabilities > 0 && (metrics.debtRatioPct === null || metrics.debtRatioPct >= 30)) {
    const ratioLabel =
      metrics.debtRatioPct === null ? "資產低於負債" : `負債比達 ${metrics.debtRatioPct.toFixed(1)}%`;
    risks.push(
      `**負債槓桿風險**：總負債達 ${formatTwd(totalLiabilities)}（${ratioLabel}），遇利率變動或收入波動時較易產生現金流壓力。`
    );
  }
  if (!budgetMetrics.hasAnyBudget) {
    risks.push(
      `**缺乏月度預算控管**：${budgetMetrics.evaluatedMonth} 尚未設定總預算或分類上限（本月已支出 ${formatTwd(budgetMetrics.totalSpent)}），難以提前偵測消費膨脹。`
    );
  } else if (budgetMetrics.overItems.length > 0) {
    const overText = budgetMetrics.overItems
      .slice(0, 3)
      .map((i) => `${i.name}（超支 ${formatTwd(i.overAmount)}）`)
      .join("、");
    risks.push(
      `**預算執行超支**：${budgetMetrics.evaluatedMonth} 共 ${budgetMetrics.overItems.length} 個項目達上限或超支：${overText}。`
    );
  }
  if (risks.length === 0) {
    risks.push(
      `目前未出現重大財務紅燈，但相對較弱的維度為「**${lowDim1.label}**」（${lowDim1.score} 分，${lowDim1.ratioText}）與「**${lowDim2.label}**」（${lowDim2.score} 分），建議持續追蹤避免長期偏離。`
    );
  }

  // 3. 具體三步驟改善行動計畫
  const steps = [];

  if (isFocusConcentration && metrics.maxAssetItem && allocation.totalEffectiveTwd > 0) {
    const excessPct = Math.max(0, metrics.maxAssetItem.currentPct - 45);
    const shiftTwd = Math.round(allocation.totalEffectiveTwd * (excessPct / 100));
    const underItems = allocation.items
      .filter((i) => i.key !== metrics.maxAssetItem.key)
      .sort((a, b) => a.currentPct - b.currentPct);
    const targetCat = underItems[0]?.label || "其他低比重資產";
    steps.push(
      `**步驟一（降低單一集中度）**：目前「${metrics.maxAssetItem.label}」佔比 ${metrics.maxAssetItem.currentPct.toFixed(1)}%，${
        shiftTwd > 0
          ? `建議透過「資產配置與再平衡」模組，將約 ${formatTwd(shiftTwd)} 的新增資金或部位逐步分散至「${targetCat}」，將單一類別比重壓回 45% 以下。`
          : "建議維持各類資產單一佔比不超過 45%，定期檢視偏離幅度。"
      }`
    );
  } else if (isFocusGoals && summary.goals.length > 0) {
    const pendingGoal =
      summary.goals.find((g) => g.shortfallTwd > 0) || summary.goals[0];
    const monthlyFor3Yr = Math.round(pendingGoal.shortfallTwd / 36);
    steps.push(
      `**步驟一（鎖定核心理財目標缺口）**：針對「${pendingGoal.goalName}」（目前達成率 ${pendingGoal.progressPct}%，尚缺 ${formatTwd(pendingGoal.shortfallTwd)}），若計畫 3 年內補齊，每月約需定期定額投入 ${formatTwd(monthlyFor3Yr)}，建議至「複利成長模擬」試算不同年化報酬率下的提早達標年數。`
    );
  } else if (!budgetMetrics.hasAnyBudget) {
    const suggestedBudget = Math.max(
      15000,
      Math.round((budgetMetrics.totalSpent || txSum.totalExpense || 20000) * 0.9 / 1000) * 1000
    );
    steps.push(
      `**步驟一（建立月度預算防線）**：立即於「月度預算與超支預警」設定每月總預算上限約 ${formatTwd(suggestedBudget)} 與前三大支出分類上限，將預算紀律由 60 分提升至 85 分以上。`
    );
  } else if (budgetMetrics.overItems.length > 0) {
    const topOver = budgetMetrics.overItems[0];
    steps.push(
      `**步驟一（止血超支分類）**：優先針對 ${budgetMetrics.evaluatedMonth} 超支的「${topOver.name}」（實際 ${formatTwd(topOver.spent)}／上限 ${formatTwd(topOver.limit)}），下月先縮減至少 ${formatTwd(Math.max(1000, topOver.overAmount))} 的彈性開銷並每周檢視進度條。`
    );
  } else {
    const targetSaveDelta = Math.max(
      3000,
      Math.round(Math.max(0, txSum.totalIncome * 0.25 - txSum.balance) / 500) * 500
    );
    steps.push(
      `**步驟一（優化現金流與儲蓄率）**：以提升儲蓄能力為起點，建議透過固定薪資入帳日自動轉存機制，每月固定提撥約 ${formatTwd(targetSaveDelta)} 作為專屬儲蓄與投資資金。`
    );
  }

  // Step 2: 資產配置／負債控管
  if (totalLiabilities > 0 && (metrics.debtRatioPct === null || metrics.debtRatioPct >= 30)) {
    const paydownTarget = Math.round(totalLiabilities * 0.2);
    steps.push(
      `**步驟二（加速降低負債比）**：目前總負債 ${formatTwd(totalLiabilities)}，建議優先清償利率最高之分期或貸款，設定未來 6～12 個月先償還 ${formatTwd(paydownTarget)}（總負債的 20%），同步停止新增非必要分期。`
    );
  } else if (metrics.investRatioPct !== null && metrics.investRatioPct < 50 && allocation.totalEffectiveTwd > 0) {
    const neededInvestTwd = Math.round(allocation.totalEffectiveTwd * 0.5 - metrics.investAssetsTwd);
    steps.push(
      `**步驟二（強化投資佈局與再平衡）**：目前投資資產佔比為 ${metrics.investRatioPct.toFixed(1)}%，保留 3～6 個月生活預備金後，可分批將約 ${formatTwd(Math.max(10000, neededInvestTwd))} 投入台股、美股或外幣資產，並以再平衡試算器控管權重。`
    );
  } else if (metrics.maxAssetItem && metrics.maxAssetItem.currentPct > 55 && allocation.totalEffectiveTwd > 0) {
    const targetTrimTwd = Math.round(
      allocation.totalEffectiveTwd * ((metrics.maxAssetItem.currentPct - 50) / 100)
    );
    steps.push(
      `**步驟二（執行跨資產分散再平衡）**：針對佔比達 ${metrics.maxAssetItem.currentPct.toFixed(1)}% 的「${metrics.maxAssetItem.label}」，建議透過後續新增資金優先補齊低權重部位（約 ${formatTwd(Math.max(5000, targetTrimTwd))}），逐步降低單一部位曝險。`
    );
  } else {
    steps.push(
      `**步驟二（維持紀律再平衡）**：目前負債控管（${dimensions[1].score} 分）與配置狀態穩健，建議每季至「資產配置與再平衡」檢視一次，當任一資產偏離目標超過 ±5% 時再調整。`
    );
  }

  // Step 3: 長期目標與複利追蹤
  if (summary.goals.length > 0) {
    const unfinished = summary.goals.filter((g) => g.shortfallTwd > 0);
    if (unfinished.length > 0) {
      const totalGap = unfinished.reduce((s, g) => s + g.shortfallTwd, 0);
      steps.push(
        `**步驟三（複利模擬加速達標）**：目前尚有 ${unfinished.length} 筆未完成目標（合計缺口 ${formatTwd(totalGap)}），建議至「理財目標與複利模擬」帶入目前淨資產 ${formatTwd(Math.max(0, netWorth))} 與目標參考線，以年化 6%～8% 規劃定期定額金額並每季覆盤。`
      );
    } else {
      steps.push(
        `**步驟三（設定下一階段財務里程碑）**：您現有 ${summary.goals.length} 筆理財目標皆已達成，建議新增退休金或被動收入目標，持續透過複利模擬曲線放大長期淨資產。`
      );
    }
  } else {
    steps.push(
      `**步驟三（建立可量化的理財目標）**：建議至「理財目標與複利模擬」新增至少 1 筆具體目標（如緊急預備金或第一桶金）並連動淨資產，搭配按月複利曲線明確掌握達標年限。`
    );
  }

  return [
    `（診斷主題：${userQuestion}）`,
    "",
    "1. 現況亮點",
    ...highlights.map((item) => `- ${item}`),
    "",
    "2. 潛在風險警訊",
    ...risks.map((item) => `- ${item}`),
    "",
    "3. 具體三步驟改善行動計畫",
    ...steps.map((item) => `- ${item}`)
  ].join("\n");
}

// 安全純文字解析與 DOM 建構（全程嚴禁 innerHTML，徹底防範 XSS）
function appendInlineFormattedText(parent, text) {
  const source = String(text || "");
  const parts = source.split(/(\*\*[^*]+\*\*)/g);
  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      parent.appendChild(createEl("strong", { text: part.slice(2, -2) }));
    } else {
      parent.appendChild(document.createTextNode(part));
    }
  }
}

function renderAdvisorReportBody(container, rawText) {
  const lines = String(rawText || "").replace(/\r\n/g, "\n").split("\n");
  const fragment = document.createDocumentFragment();
  let currentList = null;

  const flushList = () => {
    if (currentList) {
      fragment.appendChild(currentList);
      currentList = null;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushList();
      continue;
    }

    // 偵測主標題（例如 "1. 現況亮點"、"## 1. 現況亮點"、"### ..."、"**1. 現況亮點**"）
    const cleanedHeading = line.replace(/^#{1,6}\s*/, "").replace(/^\*\*(.+)\*\*$/, "$1").trim();
    const isMainHeading =
      /^#{1,6}\s+/.test(line) ||
      /^[1-3][.、]\s*(現況亮點|潛在風險警訊|具體三步驟改善行動計畫|改善行動計畫|風險警訊)/.test(
        cleanedHeading
      ) ||
      /^[一二三]、\s*/.test(cleanedHeading);

    if (isMainHeading) {
      flushList();
      fragment.appendChild(createEl("h4", { className: "advisor-report-heading", text: cleanedHeading }));
      continue;
    }

    // 偵測項目符號或步驟清單
    const bulletMatch = line.match(/^[-*•]\s+(.+)$/);
    const orderedMatch = line.match(/^(\d+)[.)、]\s+(.+)$/);
    if (bulletMatch || orderedMatch) {
      const listTag = bulletMatch ? "ul" : "ol";
      if (!currentList || currentList.tagName.toLowerCase() !== listTag) {
        flushList();
        currentList = createEl(listTag, { className: "advisor-report-list" });
      }
      const li = createEl("li");
      appendInlineFormattedText(li, bulletMatch ? bulletMatch[1] : orderedMatch[2]);
      currentList.appendChild(li);
      continue;
    }

    flushList();
    const p = createEl("p", { className: "advisor-report-para" });
    appendInlineFormattedText(p, line);
    fragment.appendChild(p);
  }

  flushList();
  container.replaceChildren(fragment);
}

function buildCopyableReportText({ modeLabel, timestamp, health, reportBody }) {
  const dimLines = health.dimensions.map(
    (d) => `- ${d.label}：${d.score} 分（${d.ratioText}）`
  );
  const cleanBody = String(reportBody || "").replace(/\*\*/g, "");
  return [
    "【個人金融與資產管理系統｜AI 智慧財務健檢報告】",
    `診斷模式：${modeLabel}`,
    `產生時間：${timestamp}`,
    `綜合財務健康評分：${health.overallScore} / 100（等級 ${health.gradeInfo.grade}・${health.gradeInfo.title}）`,
    "",
    "【五維評分明細】",
    ...dimLines,
    "",
    "【財務顧問診斷內容】",
    cleanBody
  ].join("\n");
}

function displayAdvisorResult({ mode, modelName, reportText, health }) {
  const now = new Date();
  const timestamp = now.toLocaleString("zh-TW", { hour12: false });
  const isGemini = mode === "gemini";
  const modeLabel = isGemini
    ? `Gemini AI 即時生成（${modelName}）`
    : "本地定量診斷模式";

  dom.advisorResultBadge.className = isGemini
    ? "badge badge-advisor-gemini"
    : "badge badge-advisor-local";
  dom.advisorResultBadge.textContent = modeLabel;
  dom.advisorResultTime.textContent = `產生時間：${timestamp}`;

  renderAdvisorReportBody(dom.advisorResultBody, reportText);
  state.advisorLastReportText = buildCopyableReportText({
    modeLabel,
    timestamp,
    health,
    reportBody: reportText
  });

  dom.advisorResultPlaceholder.classList.add("hidden");
  dom.advisorResultCard.classList.remove("hidden");
}

async function handleRunAdvisorDiagnostic(event) {
  event.preventDefault();
  if (state.advisorLoading) return;

  const health = computeFinancialHealth();
  state.advisorLastHealth = health;
  const summary = buildDeidentifiedFinancialSummary(health);

  const userQuestion =
    String(dom.advisorPromptInput?.value || "").trim() || ADVISOR_DEFAULT_PROMPT;
  const apiKey = String(dom.advisorApiKeyInput?.value || "").trim();
  const selectedModel = GEMINI_ALLOWED_MODELS.includes(dom.advisorModelSelect?.value)
    ? dom.advisorModelSelect.value
    : "gemini-2.5-flash";

  // 情境 A：未輸入 API Key -> 直接進入免金鑰本地定量診斷模式
  if (!apiKey) {
    setAdvisorStatusNotice(
      "未填入 Gemini API Key，已自動啟用「本地定量診斷模式」，依據目前帳本五維指標與具體金額產生報告。",
      "info"
    );
    const localText = generateLocalDiagnosticReport(health, summary, userQuestion);
    displayAdvisorResult({
      mode: "local",
      modelName: "",
      reportText: localText,
      health
    });
    showToast("已完成本地定量財務健檢報告", "success");
    return;
  }

  // 情境 B：已輸入 API Key -> 呼叫官方 Gemini REST API，失敗時自動降級本地模式
  const requestId = ++state.advisorRequestId;
  setAdvisorLoadingState(true);
  setAdvisorStatusNotice(
    `正在傳送去識別化財務摘要至 Google Gemini（${selectedModel}）進行診斷…`,
    "info"
  );

  try {
    const result = await callGeminiAdvisor(apiKey, selectedModel, userQuestion, summary);
    if (requestId !== state.advisorRequestId || !state.user) return;
    setAdvisorStatusNotice("");
    displayAdvisorResult({
      mode: "gemini",
      modelName: result.model,
      reportText: result.text,
      health
    });
    showToast(`Gemini AI（${result.model}）已完成財務健檢報告`, "success");
  } catch (err) {
    if (requestId !== state.advisorRequestId || err?.isCancelled || !state.user) return;
    const reason = err?.message || "未知錯誤";
    setAdvisorStatusNotice(
      `Gemini API 呼叫失敗：${reason}。系統已自動切換「本地定量診斷模式」為您產出三段式報告。`,
      "warning"
    );
    const fallbackText = generateLocalDiagnosticReport(health, summary, userQuestion);
    displayAdvisorResult({
      mode: "local",
      modelName: "",
      reportText: fallbackText,
      health
    });
    showToast("Gemini 連線失敗，已自動切換本地定量診斷模式");
  } finally {
    if (requestId === state.advisorRequestId) {
      setAdvisorLoadingState(false);
    }
  }
}

async function handleCopyAdvisorReport() {
  const text = state.advisorLastReportText;
  if (!text) {
    showToast("目前尚無可複製的健檢報告", "error");
    return;
  }

  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      await navigator.clipboard.writeText(text);
    } else {
      const tempArea = createEl("textarea", {
        attrs: { readonly: "true", "aria-hidden": "true" }
      });
      tempArea.value = text;
      tempArea.style.position = "fixed";
      tempArea.style.opacity = "0";
      document.body.appendChild(tempArea);
      tempArea.select();
      document.execCommand("copy");
      tempArea.remove();
    }
    showToast("已複製完整財務健檢報告至剪貼簿", "success");
  } catch (err) {
    showToast("複製失敗，請手動選取報告文字複製", "error");
  }
}

// ============================================================================
// 11. 股票管理模組（台股 TWD / 美股 USD 分批買入與彙總）
// ============================================================================
function syncUsdRateUI() {
  const rate = getUsdRate();
  dom.usdRateInput.value = String(rate);
  dom.overviewUsdRate.textContent = rate.toFixed(2);
}

async function handleSaveUsdRate(event) {
  event.preventDefault();
  if (!canWrite() || !state.activeLedgerId) {
    showToast("目前為唯讀權限，無法修改匯率", "error");
    return;
  }
  const rate = Number(dom.usdRateInput.value);
  if (!Number.isFinite(rate) || rate <= 0) {
    showToast("請輸入大於 0 的美元匯率", "error");
    return;
  }
  try {
    await updateDoc(doc(db, "ledgers", state.activeLedgerId), {
      usdRate: rate,
      updatedAt: serverTimestamp()
    });
    showToast(`已更新美股換算匯率為 1 USD = ${rate} TWD`, "success");
  } catch (err) {
    showToast(`更新匯率失敗：${err.message}`, "error");
  }
}

async function handleAddStockLot(event) {
  event.preventDefault();
  if (!canWrite() || !state.activeLedgerId) {
    showToast("目前為唯讀權限，無法新增股票紀錄", "error");
    return;
  }

  const market = dom.stockMarket.value === "USD" ? "USD" : "TWD";
  const symbol = dom.stockSymbol.value.trim().toUpperCase();
  const name = dom.stockName.value.trim();
  const buyDate = dom.stockBuyDate.value;
  const shares = Number(dom.stockShares.value);
  const buyPrice = Number(dom.stockBuyPrice.value);
  const currentPrice = Number(dom.stockCurrentPrice.value);

  if (
    !symbol ||
    !name ||
    !buyDate ||
    !Number.isFinite(shares) ||
    shares <= 0 ||
    !Number.isFinite(buyPrice) ||
    buyPrice <= 0 ||
    !Number.isFinite(currentPrice) ||
    currentPrice < 0
  ) {
    showToast("請確認股票欄位填寫正確（股數與買入單價須大於 0）", "error");
    return;
  }

  try {
    const batch = writeBatch(db);
    const lotsCol = collection(db, "ledgers", state.activeLedgerId, "stockLots");
    const newLotRef = doc(lotsCol);

    batch.set(newLotRef, {
      market,
      symbol,
      name,
      buyDate,
      shares,
      buyPrice,
      currentPrice,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    // 同步更新同市場同代號既有批次的目前市價，保持彙總一致
    for (const lot of state.stockLots) {
      if (lot.market === market && String(lot.symbol || "").toUpperCase() === symbol) {
        batch.update(doc(db, "ledgers", state.activeLedgerId, "stockLots", lot.id), {
          currentPrice,
          updatedAt: serverTimestamp()
        });
      }
    }

    await batch.commit();

    dom.stockSymbol.value = "";
    dom.stockName.value = "";
    dom.stockShares.value = "";
    dom.stockBuyPrice.value = "";
    dom.stockCurrentPrice.value = "";
    dom.stockBuyDate.value = getTodayDateString();
    showToast(`已新增 ${symbol} ${name} 買入批次`, "success");
  } catch (err) {
    console.error("新增股票批次失敗:", err);
    showToast(`新增失敗：${err.message}`, "error");
  }
}

async function handleUpdateStockPrice(holding, newPrice) {
  if (!canWrite() || !state.activeLedgerId) return;
  if (!Number.isFinite(newPrice) || newPrice < 0) {
    showToast("請輸入有效的目前市價（須大於等於 0）", "error");
    return;
  }

  try {
    const batch = writeBatch(db);
    for (const lot of holding.lots) {
      batch.update(doc(db, "ledgers", state.activeLedgerId, "stockLots", lot.id), {
        currentPrice: newPrice,
        updatedAt: serverTimestamp()
      });
    }
    await batch.commit();
    showToast(`已更新 ${holding.symbol} 目前市價為 ${formatCurrency(newPrice, holding.market, 2)}`, "success");
  } catch (err) {
    showToast(`更新市價失敗：${err.message}`, "error");
  }
}

async function handleDeleteStockLot(lotId, symbol) {
  if (!canWrite() || !state.activeLedgerId) return;
  if (!window.confirm(`確定要刪除 ${symbol} 的這筆買入明細嗎？`)) return;
  try {
    await deleteDoc(doc(db, "ledgers", state.activeLedgerId, "stockLots", lotId));
    showToast("已刪除單筆買入明細", "success");
  } catch (err) {
    showToast(`刪除失敗：${err.message}`, "error");
  }
}

function renderStocks() {
  const holdings = aggregateStockHoldings();
  const totalCostTwd = holdings.reduce((s, h) => s + h.totalCostTwd, 0);
  const totalValueTwd = holdings.reduce((s, h) => s + h.marketValueTwd, 0);
  const totalPnlTwd = totalValueTwd - totalCostTwd;
  const totalReturnPct = totalCostTwd > 0 ? (totalPnlTwd / totalCostTwd) * 100 : 0;

  dom.stockTotalCostTwd.textContent = formatTwd(totalCostTwd);
  dom.stockTotalValueTwd.textContent = formatTwd(totalValueTwd);
  dom.stockTotalPnlTwd.textContent = `${formatTwd(totalPnlTwd, true)} (${formatPercent(totalReturnPct)})`;
  dom.stockTotalPnlChip.className = "chip";
  if (totalPnlTwd > 0) dom.stockTotalPnlChip.classList.add("chip-income");
  else if (totalPnlTwd < 0) dom.stockTotalPnlChip.classList.add("chip-expense");

  if (holdings.length === 0) {
    dom.stockHoldingsContainer.replaceChildren();
    dom.stockEmptyState.classList.remove("hidden");
    return;
  }

  dom.stockEmptyState.classList.add("hidden");
  const writable = canWrite();
  const usdRate = getUsdRate();

  const cards = holdings.map((h) => {
    const isUsd = h.market === "USD";
    const isExpanded = state.expandedHoldings.has(h.key);
    const pnlClass = h.pnlNative > 0 ? "text-positive" : h.pnlNative < 0 ? "text-negative" : "";

    const marketBadge = createEl("span", {
      className: isUsd ? "badge badge-usd" : "badge badge-twd",
      text: isUsd ? "美股 USD" : "台股 TWD"
    });

    const toggleBtn = createEl("button", {
      className: "btn btn-outline btn-sm",
      text: isExpanded ? `收合明細 (${h.lots.length} 筆)` : `展開買入明細 (${h.lots.length} 筆)`,
      attrs: { type: "button" },
      on: {
        click: () => {
          if (state.expandedHoldings.has(h.key)) state.expandedHoldings.delete(h.key);
          else state.expandedHoldings.add(h.key);
          renderStocks();
        }
      }
    });

    const rightControls = [toggleBtn];
    if (writable) {
      const priceInput = createEl("input", {
        className: "form-control input-sm",
        attrs: {
          type: "number",
          min: "0",
          step: "any",
          value: String(h.currentPrice),
          "aria-label": `${h.symbol} 目前市價`
        }
      });
      const updateBtn = createEl("button", {
        className: "btn btn-outline btn-sm",
        text: "更新市價",
        attrs: { type: "button" },
        on: { click: () => handleUpdateStockPrice(h, Number(priceInput.value)) }
      });
      rightControls.unshift(
        createEl("div", { className: "price-update-row" }, [priceInput, updateBtn])
      );
    }

    const topRow = createEl("div", { className: "holding-top" }, [
      createEl("div", { className: "holding-title" }, [
        marketBadge,
        createEl("span", { className: "holding-symbol", text: h.symbol }),
        createEl("span", { className: "holding-name", text: h.name })
      ]),
      createEl("div", { className: "action-group" }, rightControls)
    ]);

    const metricsGrid = createEl("div", { className: "holding-metrics" }, [
      createEl("div", { className: "metric-box" }, [
        createEl("span", { text: "總股數" }),
        createEl("strong", { text: `${formatNumber(h.totalShares)} 股` }),
        createEl("small", { text: `共 ${h.lots.length} 批次` })
      ]),
      createEl("div", { className: "metric-box" }, [
        createEl("span", { text: "加權平均成本" }),
        createEl("strong", { text: formatCurrency(h.avgCostNative, h.market, 2) }),
        createEl("small", { text: `目前市價 ${formatCurrency(h.currentPrice, h.market, 2)}` })
      ]),
      createEl("div", { className: "metric-box" }, [
        createEl("span", { text: "總成本" }),
        createEl("strong", { text: formatCurrency(h.totalCostNative, h.market, 2) }),
        isUsd ? createEl("small", { text: `約 ${formatTwd(h.totalCostTwd)}` }) : null
      ]),
      createEl("div", { className: "metric-box" }, [
        createEl("span", { text: "目前市值" }),
        createEl("strong", { text: formatCurrency(h.marketValueNative, h.market, 2) }),
        isUsd
          ? createEl("small", { text: `約 ${formatTwd(h.marketValueTwd)} (匯率 ${usdRate})` })
          : createEl("small", { text: formatTwd(h.marketValueTwd) })
      ]),
      createEl("div", { className: "metric-box" }, [
        createEl("span", { text: "未實現損益 / 報酬率" }),
        createEl("strong", {
          className: pnlClass,
          text: `${formatCurrency(h.pnlNative, h.market, 2, true)} (${formatPercent(h.returnPct)})`
        }),
        isUsd
          ? createEl("small", {
              className: pnlClass,
              text: `台幣損益 ${formatTwd(h.pnlTwd, true)}`
            })
          : null
      ])
    ]);

    const cardChildren = [
      createEl("div", { className: "holding-summary" }, [topRow, metricsGrid])
    ];

    if (isExpanded) {
      const lotRows = h.lots.map((lot) => {
        const lotCost = (Number(lot.shares) || 0) * (Number(lot.buyPrice) || 0);
        const actionTd = createEl("td", { className: "text-right write-col" });
        if (writable) {
          actionTd.appendChild(
            createEl("button", {
              className: "btn btn-danger-outline btn-sm",
              text: "刪除此筆",
              attrs: { type: "button" },
              on: { click: () => handleDeleteStockLot(lot.id, h.symbol) }
            })
          );
        }
        return createEl("tr", {}, [
          createEl("td", { text: lot.buyDate || "-" }),
          createEl("td", { className: "text-right", text: formatNumber(lot.shares) }),
          createEl("td", { className: "text-right", text: formatCurrency(lot.buyPrice, h.market, 2) }),
          createEl("td", { className: "text-right", text: formatCurrency(lotCost, h.market, 2) }),
          actionTd
        ]);
      });

      const lotsTable = createEl("table", { className: "data-table compact-table" }, [
        createEl("thead", {}, [
          createEl("tr", {}, [
            createEl("th", { text: "買入日期" }),
            createEl("th", { className: "text-right", text: "股數" }),
            createEl("th", { className: "text-right", text: "買入單價（原幣）" }),
            createEl("th", { className: "text-right", text: "批次總成本（原幣）" }),
            createEl("th", { className: "text-right write-col", text: "操作" })
          ])
        ]),
        createEl("tbody", {}, lotRows)
      ]);

      cardChildren.push(
        createEl("div", { className: "holding-lots-panel" }, [
          createEl("div", { className: "table-wrap" }, [lotsTable])
        ])
      );
    }

    return createEl("article", { className: "holding-card" }, cardChildren);
  });

  dom.stockHoldingsContainer.replaceChildren(...cards);
}

// ============================================================================
// 12. 外幣資產管理模組（多幣別與自訂匯率即時試算）
// ============================================================================
function updateFxPreview() {
  const amount = Number(dom.fxAmount.value) || 0;
  const rate = Number(dom.fxRate.value) || 0;
  const twd = amount > 0 && rate > 0 ? amount * rate : 0;
  dom.fxPreviewTwd.textContent = formatTwd(twd);
}

function resetFxForm() {
  dom.fxEditId.value = "";
  dom.fxCurrency.value = "USD";
  dom.fxAmount.value = "";
  dom.fxRate.value = String(DEFAULT_FX_RATES.USD);
  dom.fxNote.value = "";
  dom.fxSubmitBtn.textContent = "新增外幣";
  dom.fxCancelEditBtn.classList.add("hidden");
  updateFxPreview();
}

function startEditFx(fx) {
  if (!canWrite()) return;
  dom.fxEditId.value = fx.id;
  dom.fxCurrency.value = fx.currency || "USD";
  dom.fxAmount.value = fx.amount ?? "";
  dom.fxRate.value = fx.rate ?? DEFAULT_FX_RATES[fx.currency] ?? 1;
  dom.fxNote.value = fx.note || "";
  dom.fxSubmitBtn.textContent = "儲存修改";
  dom.fxCancelEditBtn.classList.remove("hidden");
  updateFxPreview();
  dom.fxForm.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

async function handleFxSubmit(event) {
  event.preventDefault();
  if (!canWrite() || !state.activeLedgerId) {
    showToast("目前為唯讀權限，無法修改外幣部位", "error");
    return;
  }

  const currency = dom.fxCurrency.value;
  const amount = Number(dom.fxAmount.value);
  const rate = Number(dom.fxRate.value);
  const note = dom.fxNote.value.trim();

  if (!currency || !Number.isFinite(amount) || amount <= 0 || !Number.isFinite(rate) || rate <= 0) {
    showToast("請輸入有效的持有金額與參考匯率（皆須大於 0）", "error");
    return;
  }

  const editId = dom.fxEditId.value;
  const payload = {
    currency,
    amount,
    rate,
    note,
    updatedAt: serverTimestamp()
  };

  try {
    if (editId) {
      await updateDoc(doc(db, "ledgers", state.activeLedgerId, "fxHoldings", editId), payload);
      showToast("已更新外幣部位", "success");
    } else {
      await addDoc(collection(db, "ledgers", state.activeLedgerId, "fxHoldings"), {
        ...payload,
        createdAt: serverTimestamp()
      });
      showToast(`已新增 ${currency} 外幣部位`, "success");
    }
    resetFxForm();
  } catch (err) {
    showToast(`儲存外幣部位失敗：${err.message}`, "error");
  }
}

async function handleDeleteFx(fxId) {
  if (!canWrite() || !state.activeLedgerId) return;
  if (!window.confirm("確定要刪除此筆外幣部位嗎？")) return;
  try {
    await deleteDoc(doc(db, "ledgers", state.activeLedgerId, "fxHoldings", fxId));
    if (dom.fxEditId.value === fxId) resetFxForm();
    showToast("已刪除外幣部位", "success");
  } catch (err) {
    showToast(`刪除失敗：${err.message}`, "error");
  }
}

function renderFxHoldings() {
  const totalTwd = computeFxTotalTwd();
  dom.fxTotalTwd.textContent = formatTwd(totalTwd);

  if (state.fxHoldings.length === 0) {
    dom.fxTableBody.replaceChildren();
    dom.fxEmptyState.classList.remove("hidden");
    return;
  }

  dom.fxEmptyState.classList.add("hidden");
  const writable = canWrite();

  const rows = state.fxHoldings.map((fx) => {
    const twdValue = (Number(fx.amount) || 0) * (Number(fx.rate) || 0);
    const actionTd = createEl("td", { className: "text-right write-col" });
    if (writable) {
      actionTd.appendChild(
        createEl("div", { className: "action-group" }, [
          createEl("button", {
            className: "btn btn-outline btn-sm",
            text: "編輯／改匯率",
            attrs: { type: "button" },
            on: { click: () => startEditFx(fx) }
          }),
          createEl("button", {
            className: "btn btn-danger-outline btn-sm",
            text: "刪除",
            attrs: { type: "button" },
            on: { click: () => handleDeleteFx(fx.id) }
          })
        ])
      );
    }

    return createEl("tr", {}, [
      createEl("td", {}, [
        createEl("strong", { text: FX_LABELS[fx.currency] || fx.currency })
      ]),
      createEl("td", { className: "text-right", text: formatCurrency(fx.amount, fx.currency, 2) }),
      createEl("td", { className: "text-right", text: formatNumber(fx.rate, 4) }),
      createEl("td", { className: "text-right text-positive", text: formatTwd(twdValue) }),
      createEl("td", { className: "muted-text", text: fx.note || "-" }),
      actionTd
    ]);
  });

  dom.fxTableBody.replaceChildren(...rows);
}

// ============================================================================
// 13. 分期試算與負債管理模組
// ============================================================================
function calculateInstallment({ principal, months, annualRate, method }) {
  if (!Number.isFinite(principal) || principal <= 0 || !Number.isInteger(months) || months < 1 || !Number.isFinite(annualRate) || annualRate < 0) {
    return null;
  }

  const monthlyRate = annualRate / 100 / 12;
  const schedule = [];
  let remaining = principal;
  let totalInterest = 0;
  let totalPayment = 0;

  if (method === "equal-principal") {
    const basePrincipal = principal / months;
    for (let i = 1; i <= months; i++) {
      const interest = remaining * monthlyRate;
      const principalPaid = i === months ? remaining : basePrincipal;
      const payment = principalPaid + interest;
      remaining = Math.max(0, remaining - principalPaid);
      totalInterest += interest;
      totalPayment += payment;
      schedule.push({
        period: i,
        payment,
        principalPaid,
        interest,
        remaining
      });
    }
  } else {
    // equal-payment（本息平均攤還）
    const fixedPayment =
      monthlyRate === 0
        ? principal / months
        : (principal * (monthlyRate * Math.pow(1 + monthlyRate, months))) /
          (Math.pow(1 + monthlyRate, months) - 1);

    for (let i = 1; i <= months; i++) {
      const interest = remaining * monthlyRate;
      const principalPaid = i === months ? remaining : fixedPayment - interest;
      const payment = principalPaid + interest;
      remaining = Math.max(0, remaining - principalPaid);
      totalInterest += interest;
      totalPayment += payment;
      schedule.push({
        period: i,
        payment,
        principalPaid,
        interest,
        remaining
      });
    }
  }

  return {
    principal,
    months,
    annualRate,
    method,
    firstPayment: schedule[0]?.payment || 0,
    lastPayment: schedule[schedule.length - 1]?.payment || 0,
    totalInterest,
    totalPayment,
    schedule
  };
}

function renderInstallmentCalculation() {
  const principal = Number(dom.instPrincipal.value);
  const months = Math.floor(Number(dom.instMonths.value));
  const annualRate = Number(dom.instRate.value);
  const method = dom.instMethod.value === "equal-principal" ? "equal-principal" : "equal-payment";

  const result = calculateInstallment({ principal, months, annualRate, method });
  state.lastInstallmentResult = result;

  if (!result) {
    dom.instMonthlyPayment.textContent = "NT$ 0";
    dom.instTotalInterest.textContent = "NT$ 0";
    dom.instTotalPayment.textContent = "NT$ 0";
    dom.amortizationTableBody.replaceChildren();
    return;
  }

  if (method === "equal-principal") {
    dom.instMonthlyLabel.textContent = "每期應付（首期 ～ 末期）";
    dom.instMonthlyPayment.textContent = `${formatTwd(result.firstPayment)} ～ ${formatTwd(result.lastPayment)}`;
  } else {
    dom.instMonthlyLabel.textContent = "每期應付金額（固定）";
    dom.instMonthlyPayment.textContent = formatTwd(result.firstPayment);
  }

  dom.instTotalInterest.textContent = formatTwd(result.totalInterest);
  dom.instTotalPayment.textContent = formatTwd(result.totalPayment);

  const rows = result.schedule.map((row) =>
    createEl("tr", {}, [
      createEl("td", { text: `第 ${row.period} 期` }),
      createEl("td", { className: "text-right", text: formatTwd(row.payment) }),
      createEl("td", { className: "text-right", text: formatTwd(row.principalPaid) }),
      createEl("td", { className: "text-right", text: formatTwd(row.interest) }),
      createEl("td", { className: "text-right", text: formatTwd(row.remaining) })
    ])
  );
  dom.amortizationTableBody.replaceChildren(...rows);
}

async function handleAddInstallmentAsLiability() {
  if (!canWrite() || !state.activeLedgerId) {
    showToast("目前為唯讀權限，無法加入負債項目", "error");
    return;
  }
  const result = state.lastInstallmentResult;
  if (!result || result.totalPayment <= 0) {
    showToast("請先輸入有效的分期金額與期數進行試算", "error");
    return;
  }

  const name = dom.instName.value.trim() || `分期項目（${result.months} 期）`;
  const methodLabel = result.method === "equal-principal" ? "本金平均攤還" : "本息平均攤還";
  const roundedTotalPayment = Math.round(result.totalPayment);
  const roundedInterest = Math.round(result.totalInterest);
  const note = `本金 ${formatTwd(result.principal)}｜總利息 ${formatTwd(roundedInterest)}｜${result.months}期 年利率${result.annualRate}%（${methodLabel}）`;

  try {
    await addDoc(collection(db, "ledgers", state.activeLedgerId, "liabilities"), {
      name,
      amount: roundedTotalPayment,
      source: "installment",
      note,
      meta: {
        principal: result.principal,
        months: result.months,
        annualRate: result.annualRate,
        method: result.method,
        totalInterest: roundedInterest,
        totalPayment: roundedTotalPayment
      },
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    showToast(`已將「${name}」以總還款金額 ${formatTwd(roundedTotalPayment)} 加入總負債`, "success");
  } catch (err) {
    showToast(`加入負債失敗：${err.message}`, "error");
  }
}

async function handleAddManualLiability(event) {
  event.preventDefault();
  if (!canWrite() || !state.activeLedgerId) {
    showToast("目前為唯讀權限，無法新增負債", "error");
    return;
  }

  const name = dom.liabName.value.trim();
  const amount = Number(dom.liabAmount.value);
  const note = dom.liabNote.value.trim();

  if (!name || !Number.isFinite(amount) || amount <= 0) {
    showToast("請填寫負債名稱與大於 0 的金額", "error");
    return;
  }

  try {
    await addDoc(collection(db, "ledgers", state.activeLedgerId, "liabilities"), {
      name,
      amount,
      source: "manual",
      note,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    dom.liabName.value = "";
    dom.liabAmount.value = "";
    dom.liabNote.value = "";
    showToast(`已新增負債項目「${name}」`, "success");
  } catch (err) {
    showToast(`新增負債失敗：${err.message}`, "error");
  }
}

async function handleDeleteLiability(liabilityId, name) {
  if (!canWrite() || !state.activeLedgerId) return;
  if (!window.confirm(`確定要刪除負債項目「${name}」嗎？`)) return;
  try {
    await deleteDoc(doc(db, "ledgers", state.activeLedgerId, "liabilities", liabilityId));
    showToast("已刪除負債項目", "success");
  } catch (err) {
    showToast(`刪除負債失敗：${err.message}`, "error");
  }
}

function renderLiabilities() {
  const total = computeLiabilitiesTotal();
  dom.liabTotalDisplay.textContent = formatTwd(total);

  if (state.liabilities.length === 0) {
    dom.liabilityTableBody.replaceChildren();
    dom.liabilityEmptyState.classList.remove("hidden");
    return;
  }

  dom.liabilityEmptyState.classList.add("hidden");
  const writable = canWrite();

  const rows = state.liabilities.map((liab) => {
    const isInst = liab.source === "installment";
    const sourceBadge = createEl("span", {
      className: isInst ? "badge badge-usd" : "badge badge-neutral",
      text: isInst ? "分期試算" : "手動新增"
    });

    const noteBlock = createEl("div", {}, [
      sourceBadge,
      liab.note ? createEl("div", { className: "muted-text", text: liab.note }) : null
    ]);

    const actionTd = createEl("td", { className: "text-right write-col" });
    if (writable) {
      actionTd.appendChild(
        createEl("button", {
          className: "btn btn-danger-outline btn-sm",
          text: "刪除",
          attrs: { type: "button" },
          on: { click: () => handleDeleteLiability(liab.id, liab.name) }
        })
      );
    }

    return createEl("tr", {}, [
      createEl("td", {}, [createEl("strong", { text: liab.name || "-" })]),
      createEl("td", {}, [noteBlock]),
      createEl("td", { className: "text-right text-negative", text: formatTwd(liab.amount) }),
      actionTd
    ]);
  });

  dom.liabilityTableBody.replaceChildren(...rows);
}

// ============================================================================
// 14. 模組切換、表單重設與事件綁定
// ============================================================================
function resetEditForms() {
  resetTxForm();
  resetFxForm();
  resetGoalForm();
}

function switchModuleTab(moduleKey) {
  dom.tabButtons.forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.module === moduleKey);
  });
  dom.moduleSections.forEach((sec) => {
    const show = moduleKey === "all" || sec.dataset.moduleSection === moduleKey;
    sec.classList.toggle("hidden", !show);
  });
  if (moduleKey === "all" || moduleKey === "advisor") {
    renderAdvisorHealth();
  }
  if (moduleKey === "all" || moduleKey === "transactions") {
    renderCharts();
  }
  if (moduleKey === "all" || moduleKey === "allocation") {
    renderAllocationSection();
  }
  if (moduleKey === "all" || moduleKey === "goals") {
    renderCompoundSimulation();
  }
}

function renderUserHeader(user) {
  if (!user) {
    dom.topbarAdvisorJumpBtn.classList.add("hidden");
    dom.topbarGoalsJumpBtn.classList.add("hidden");
    dom.userInfoBox.classList.add("hidden");
    dom.signOutBtn.classList.add("hidden");
    dom.headerSignInBtn.classList.remove("hidden");
    return;
  }

  dom.topbarAdvisorJumpBtn.classList.remove("hidden");
  dom.topbarGoalsJumpBtn.classList.remove("hidden");
  dom.userInfoBox.classList.remove("hidden");
  dom.signOutBtn.classList.remove("hidden");
  dom.headerSignInBtn.classList.add("hidden");

  const name = user.displayName || user.email || "使用者";
  dom.userName.textContent = name;
  dom.userEmail.textContent = user.email || "";

  dom.userAvatar.replaceChildren();
  if (user.photoURL) {
    const img = createEl("img", {
      attrs: { src: user.photoURL, alt: name, referrerpolicy: "no-referrer" }
    });
    img.addEventListener("error", () => {
      dom.userAvatar.textContent = name.charAt(0).toUpperCase();
    });
    dom.userAvatar.appendChild(img);
  } else {
    dom.userAvatar.textContent = name.charAt(0).toUpperCase();
  }
}

function bindEvents() {
  // 登入／登出與頂部導覽跳轉
  dom.headerSignInBtn.addEventListener("click", handleGoogleSignIn);
  dom.heroSignInBtn.addEventListener("click", handleGoogleSignIn);
  dom.signOutBtn.addEventListener("click", handleSignOut);
  dom.topbarAdvisorJumpBtn.addEventListener("click", () => {
    if (dom.advisorSection.classList.contains("hidden")) {
      switchModuleTab("advisor");
    }
    dom.advisorSection.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  dom.topbarGoalsJumpBtn.addEventListener("click", () => {
    if (dom.goalsSection.classList.contains("hidden")) {
      switchModuleTab("goals");
    }
    dom.goalsSection.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  // 帳本切換與權限管理
  dom.ledgerSelect.addEventListener("change", () => {
    const nextId = dom.ledgerSelect.value;
    if (!nextId || nextId === state.activeLedgerId) return;
    state.activeLedgerId = nextId;
    const activeLedger = getActiveLedger();
    state.activeRole = getRoleForLedger(activeLedger);
    state.budgetMonthUserSelected = false;
    setBudgetEditOpen(false);
    loadRebalanceConfigForLedger(nextId);
    resetEditForms();
    resetAdvisorDiagnosticState();
    renderLedgerPanel();
    applyPermissionUI();
    subscribeActiveLedgerData(nextId);
    renderAllocationSection();
    renderAdvisorHealth();
  });
  dom.shareForm.addEventListener("submit", handleShareSubmit);

  // 模組切換
  dom.tabButtons.forEach((btn) => {
    btn.addEventListener("click", () => switchModuleTab(btn.dataset.module));
  });

  // AI 智慧財務健檢顧問
  dom.advisorSaveKeyBtn.addEventListener("click", handleSaveGeminiKey);
  dom.advisorClearKeyBtn.addEventListener("click", handleClearGeminiKey);
  dom.advisorQuickChips.forEach((chip) => {
    chip.addEventListener("click", () => {
      const prompt = chip.dataset.prompt || ADVISOR_DEFAULT_PROMPT;
      dom.advisorPromptInput.value = prompt;
      dom.advisorQuickChips.forEach((btn) => btn.classList.toggle("active", btn === chip));
    });
  });
  dom.advisorPromptInput.addEventListener("input", () => {
    const val = dom.advisorPromptInput.value.trim();
    dom.advisorQuickChips.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.prompt === val);
    });
  });
  dom.advisorForm.addEventListener("submit", handleRunAdvisorDiagnostic);
  dom.advisorCopyBtn.addEventListener("click", handleCopyAdvisorReport);

  // 資產配置與投資組合再平衡
  dom.rebalancePresetButtons.forEach((btn) => {
    btn.addEventListener("click", () => applyRebalancePreset(btn.dataset.preset));
  });
  dom.rebalanceForm.addEventListener("submit", (e) => e.preventDefault());
  dom.rebalanceForm.addEventListener("input", handleRebalanceInputChange);
  dom.rebalanceForm.addEventListener("change", handleRebalanceInputChange);

  // 理財目標追蹤與複利成長模擬
  dom.goalFundingMode.addEventListener("change", updateGoalFormFundingModeUI);
  dom.goalForm.addEventListener("submit", handleGoalSubmit);
  dom.goalCancelEditBtn.addEventListener("click", resetGoalForm);

  dom.fillPrincipalNetWorthBtn.addEventListener("click", () => {
    const netWorth = Math.round(Math.max(0, computeAssetSnapshot().netWorth));
    dom.compoundPrincipal.value = String(netWorth);
    renderCompoundSimulation();
    showToast(`已帶入目前淨資產 ${formatTwd(netWorth)} 為期初本金`);
  });
  dom.fillPrincipalTotalAssetsBtn.addEventListener("click", () => {
    const totalAssets = Math.round(Math.max(0, computeAssetSnapshot().totalAssets));
    dom.compoundPrincipal.value = String(totalAssets);
    renderCompoundSimulation();
    showToast(`已帶入目前總資產 ${formatTwd(totalAssets)} 為期初本金`);
  });
  dom.compoundGoalRefSelect.addEventListener("change", () => {
    const val = dom.compoundGoalRefSelect.value;
    state.compoundGoalRef = val;
    if (val === "none") {
      dom.compoundGoalAmountInput.value = "";
    } else if (val.startsWith("goal:")) {
      const goalId = val.slice(5);
      const matched = state.goals.find((g) => g.id === goalId);
      if (matched) {
        dom.compoundGoalAmountInput.value = String(matched.targetAmount);
      }
    } else if (val === "custom") {
      dom.compoundGoalAmountInput.focus();
    }
    renderCompoundSimulation();
  });
  dom.compoundGoalAmountInput.addEventListener("input", () => {
    const raw = dom.compoundGoalAmountInput.value.trim();
    if (raw === "") {
      if (state.compoundGoalRef.startsWith("goal:")) {
        state.compoundGoalRef = "none";
        dom.compoundGoalRefSelect.value = "none";
      }
    } else if (state.compoundGoalRef !== "custom") {
      state.compoundGoalRef = "custom";
      dom.compoundGoalRefSelect.value = "custom";
    }
    renderCompoundSimulation();
  });
  dom.compoundForm.addEventListener("submit", (e) => e.preventDefault());
  dom.compoundForm.addEventListener("input", (e) => {
    if (e.target === dom.compoundGoalAmountInput) return;
    renderCompoundSimulation();
  });
  dom.compoundForm.addEventListener("change", (e) => {
    if (e.target === dom.compoundGoalRefSelect || e.target === dom.compoundGoalAmountInput) return;
    renderCompoundSimulation();
  });

  // 收支記錄
  dom.txType.addEventListener("change", () => populateTxCategorySelect(dom.txType.value));
  dom.txForm.addEventListener("submit", handleTxSubmit);
  dom.txCancelEditBtn.addEventListener("click", resetTxForm);
  dom.txFilterType.addEventListener("change", renderTransactions);
  dom.txFilterCategory.addEventListener("change", renderTransactions);
  dom.txSearchInput.addEventListener("input", renderTransactions);

  // 月度預算與超支預警
  dom.budgetMonthInput.addEventListener("change", () => {
    const val = extractMonthFromDate(dom.budgetMonthInput.value);
    if (val) {
      state.budgetMonth = val;
      state.budgetMonthUserSelected = true;
    } else {
      state.budgetMonthUserSelected = false;
      state.budgetMonth = getDefaultBudgetMonth();
    }
    renderBudgetSection();
  });
  dom.toggleBudgetEditBtn.addEventListener("click", () => {
    if (!canWrite()) return;
    setBudgetEditOpen(!state.budgetEditOpen);
  });
  dom.cancelBudgetEditBtn.addEventListener("click", () => setBudgetEditOpen(false));
  dom.budgetForm.addEventListener("submit", handleSaveBudget);

  // 股票管理
  dom.usdRateForm.addEventListener("submit", handleSaveUsdRate);
  dom.stockLotForm.addEventListener("submit", handleAddStockLot);

  // 外幣資產
  dom.fxCurrency.addEventListener("change", () => {
    if (!dom.fxEditId.value) {
      const preset = DEFAULT_FX_RATES[dom.fxCurrency.value];
      if (preset) dom.fxRate.value = String(preset);
    }
    updateFxPreview();
  });
  dom.fxAmount.addEventListener("input", updateFxPreview);
  dom.fxRate.addEventListener("input", updateFxPreview);
  dom.fxForm.addEventListener("submit", handleFxSubmit);
  dom.fxCancelEditBtn.addEventListener("click", resetFxForm);

  // 分期試算與負債
  dom.installmentForm.addEventListener("input", renderInstallmentCalculation);
  dom.installmentForm.addEventListener("change", renderInstallmentCalculation);
  dom.addInstallmentLiabilityBtn.addEventListener("click", handleAddInstallmentAsLiability);
  dom.toggleScheduleBtn.addEventListener("click", () => {
    const isHidden = dom.scheduleWrap.classList.toggle("hidden");
    dom.toggleScheduleBtn.textContent = isHidden ? "展開逐期攤還明細表" : "收合逐期攤還明細表";
  });
  dom.liabilityForm.addEventListener("submit", handleAddManualLiability);
}

// ============================================================================
// 15. 啟動初始化
// ============================================================================
function init() {
  populateTxCategorySelect("expense");
  populateTxFilterCategories();
  buildBudgetCategoryInputs();
  state.budgetMonth = getCurrentMonthString();
  dom.txDate.value = getTodayDateString();
  dom.stockBuyDate.value = getTodayDateString();
  dom.fxRate.value = String(DEFAULT_FX_RATES.USD);
  updateFxPreview();
  renderInstallmentCalculation();
  syncRebalanceInputsFromState();
  renderAllocationSection();
  resetGoalForm();
  resetCompoundFormDefaults();
  renderGoalsSection();
  loadSavedGeminiApiKey();
  renderAdvisorHealth();
  bindEvents();

  onAuthStateChanged(auth, async (user) => {
    dom.loadingState.classList.add("hidden");
    renderUserHeader(user);

    if (!user) {
      cleanupLedgerListeners();
      destroyCharts();
      resetAdvisorDiagnosticState();
      state.user = null;
      state.userEmail = "";
      state.ledgers = [];
      state.activeLedgerId = null;
      state.transactions = [];
      state.stockLots = [];
      state.fxHoldings = [];
      state.liabilities = [];
      state.goals = [];
      state.compoundGoalRef = "none";
      state.budgetMonth = getCurrentMonthString();
      state.budgetMonthUserSelected = false;
      state.budgetEditOpen = false;
      state.rebalanceConfig = createDefaultRebalanceConfig();
      syncRebalanceInputsFromState();
      resetGoalForm();
      resetCompoundFormDefaults();
      renderGoalsSection();
      renderAdvisorHealth();
      dom.budgetForm.classList.add("hidden");
      document.body.classList.remove("is-readonly");
      dom.appContent.classList.add("hidden");
      dom.authGate.classList.remove("hidden");
      return;
    }

    state.user = user;
    state.userEmail = normalizeEmail(user.email);
    dom.authGate.classList.add("hidden");
    dom.appContent.classList.remove("hidden");

    try {
      await ensurePersonalLedger(user);
      subscribeUserLedgers(user);
    } catch (err) {
      console.error("初始化個人帳本失敗:", err);
      showToast("初始化帳本失敗，請確認已將 firestore.rules 發佈至 Firebase Console。", "error");
    }
  });
}

init();
