// ============================================================================
// 個人金融與資產管理系統 — 純財務核心計算模組（零 DOM、零 Firebase 依賴）
// 供 app.js 線上即時運算與 tests.js 自動化單元測試共同匯入使用
// ============================================================================

export const CATEGORIES = {
  income: ["薪資", "獎金", "投資股息", "其他收入"],
  expense: ["餐飲", "交通", "服飾", "娛樂", "禮物", "居住房租", "日用", "其他支出"]
};

export const DEFAULT_USD_RATE = 32.5;

export const ALLOCATION_ASSETS = [
  { key: "cash", label: "收支現金結餘", shortLabel: "現金", color: "#10b981", dotClass: "asset-dot-cash" },
  { key: "twStock", label: "台股", shortLabel: "台股", color: "#2563eb", dotClass: "asset-dot-tw" },
  { key: "usStock", label: "美股", shortLabel: "美股", color: "#8b5cf6", dotClass: "asset-dot-us" },
  { key: "fx", label: "外幣部位", shortLabel: "外幣", color: "#f59e0b", dotClass: "asset-dot-fx" }
];

export const REBALANCE_PRESETS = {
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

// ============================================================================
// 基礎共用純工具函式
// ============================================================================
export function extractMonthFromDate(dateStr) {
  const text = String(dateStr || "").trim();
  return /^\d{4}-\d{2}/.test(text) ? text.slice(0, 7) : null;
}

export function formatTwd(value, showSign = false) {
  const num = Number(value) || 0;
  const absFormatted = Math.round(Math.abs(num)).toLocaleString("zh-TW");
  if (num < 0) return `-NT$ ${absFormatted}`;
  if (showSign && num > 0) return `+NT$ ${absFormatted}`;
  return `NT$ ${absFormatted}`;
}

export function formatBudgetPct(pct) {
  if (pct === null || pct === undefined || !Number.isFinite(pct)) return "-";
  if (pct < 100 && pct >= 99.95) return "99.9%";
  return `${pct.toFixed(1)}%`;
}

export function clampScore(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round(Math.max(0, Math.min(100, num)));
}

export function resolveGoalCurrentAmount(goal, snapshot) {
  if (goal?.fundingMode === "netWorth") {
    return Math.max(0, Number(snapshot?.netWorth) || 0);
  }
  if (goal?.fundingMode === "totalAssets") {
    return Math.max(0, Number(snapshot?.totalAssets) || 0);
  }
  return Math.max(0, Number(goal?.manualAmount) || 0);
}

function resolvePositiveUsdRate(usdRate) {
  const rate = Number(usdRate);
  return Number.isFinite(rate) && rate > 0 ? rate : DEFAULT_USD_RATE;
}

function resolveTimestampMs(value) {
  if (value && typeof value.toMillis === "function") {
    return value.toMillis();
  }
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
}

// ============================================================================
// 模組 1：收支統計與資產總覽
// ============================================================================
export function computeTxSummary(transactions = []) {
  let totalIncome = 0;
  let totalExpense = 0;
  for (const tx of Array.isArray(transactions) ? transactions : []) {
    const amount = Number(tx?.amount) || 0;
    if (tx?.type === "income") totalIncome += amount;
    else if (tx?.type === "expense") totalExpense += amount;
  }
  return {
    totalIncome,
    totalExpense,
    balance: totalIncome - totalExpense
  };
}

export function computeLiabilitiesTotal(liabilities = []) {
  return (Array.isArray(liabilities) ? liabilities : []).reduce(
    (sum, item) => sum + (Number(item?.amount) || 0),
    0
  );
}

// ============================================================================
// 模組 2：股票分批買入彙總（台股 TWD / 美股 USD）
// ============================================================================
export function aggregateStockHoldings(stockLots = [], usdRate = DEFAULT_USD_RATE) {
  const effectiveUsdRate = resolvePositiveUsdRate(usdRate);
  const map = new Map();

  for (const lot of Array.isArray(stockLots) ? stockLots : []) {
    const market = lot?.market === "USD" ? "USD" : "TWD";
    const symbol = String(lot?.symbol || "").trim().toUpperCase();
    if (!symbol) continue;
    const key = `${market}::${symbol}`;

    if (!map.has(key)) {
      map.set(key, {
        key,
        market,
        symbol,
        name: lot?.name || symbol,
        lots: [],
        totalShares: 0,
        totalCostNative: 0,
        currentPrice: Number(lot?.currentPrice) || 0,
        latestUpdateMs: -1
      });
    }

    const entry = map.get(key);
    const shares = Number(lot?.shares) || 0;
    const buyPrice = Number(lot?.buyPrice) || 0;
    const curPrice = Number(lot?.currentPrice);
    const updatedMs =
      resolveTimestampMs(lot?.updatedAt) || resolveTimestampMs(lot?.createdAt) || 0;

    entry.lots.push(lot);
    entry.totalShares += shares;
    entry.totalCostNative += shares * buyPrice;

    if (updatedMs >= entry.latestUpdateMs && Number.isFinite(curPrice)) {
      entry.latestUpdateMs = updatedMs;
      entry.currentPrice = curPrice;
      if (lot?.name) entry.name = lot.name;
    }
  }

  const holdings = Array.from(map.values()).map((h) => {
    const avgCostNative = h.totalShares > 0 ? h.totalCostNative / h.totalShares : 0;
    const marketValueNative = h.totalShares * h.currentPrice;
    const pnlNative = marketValueNative - h.totalCostNative;
    const returnPct = h.totalCostNative > 0 ? (pnlNative / h.totalCostNative) * 100 : 0;
    const fxFactor = h.market === "USD" ? effectiveUsdRate : 1;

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

// ============================================================================
// 模組 3：外幣部位台幣市值換算與加總
// ============================================================================
export function computeFxItemTwd(item) {
  const amount = Number(item?.amount);
  const rate = Number(item?.rate);
  if (!Number.isFinite(amount) || !Number.isFinite(rate) || amount <= 0 || rate <= 0) {
    return 0;
  }
  return amount * rate;
}

export function computeFxTotalTwd(fxHoldings = []) {
  return (Array.isArray(fxHoldings) ? fxHoldings : []).reduce(
    (sum, item) => sum + computeFxItemTwd(item),
    0
  );
}

// 資產總覽完整彙總（整合模組 1、2、3 與負債）
export function computeAssetSnapshot({
  transactions = [],
  stockLots = [],
  fxHoldings = [],
  liabilities = [],
  usdRate = DEFAULT_USD_RATE
} = {}) {
  const effectiveUsdRate = resolvePositiveUsdRate(usdRate);
  const txSum = computeTxSummary(transactions);
  const holdings = aggregateStockHoldings(stockLots, effectiveUsdRate);
  const stockCostTwd = holdings.reduce((s, h) => s + h.totalCostTwd, 0);
  const stockValueTwd = holdings.reduce((s, h) => s + h.marketValueTwd, 0);
  const stockPnlTwd = stockValueTwd - stockCostTwd;
  const stockReturnPct = stockCostTwd > 0 ? (stockPnlTwd / stockCostTwd) * 100 : 0;

  const fxValueTwd = computeFxTotalTwd(fxHoldings);
  const totalAssets = txSum.balance + stockValueTwd + fxValueTwd;
  const totalLiabilities = computeLiabilitiesTotal(liabilities);
  const netWorth = totalAssets - totalLiabilities;

  return {
    usdRate: effectiveUsdRate,
    txSum,
    holdings,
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

// ============================================================================
// 模組 4：分期攤還試算（本息平均攤還、本金平均攤還、0% 無息分期）
// ============================================================================
export function calculateInstallment({
  principal,
  months,
  annualRate,
  method = "equal-payment"
} = {}) {
  if (
    !Number.isFinite(principal) ||
    principal <= 0 ||
    !Number.isInteger(months) ||
    months < 1 ||
    !Number.isFinite(annualRate) ||
    annualRate < 0
  ) {
    return null;
  }

  const normalizedMethod =
    method === "equal-principal" ? "equal-principal" : "equal-payment";
  const monthlyRate = annualRate / 100 / 12;
  const schedule = [];
  let remaining = principal;
  let totalInterest = 0;
  let totalPayment = 0;

  if (normalizedMethod === "equal-principal") {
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
    method: normalizedMethod,
    firstPayment: schedule[0]?.payment || 0,
    lastPayment: schedule[schedule.length - 1]?.payment || 0,
    totalInterest,
    totalPayment,
    schedule
  };
}

// ============================================================================
// 模組 5：月度分類預算執行率與三色燈號／超支預警判斷
// ============================================================================
export function normalizeMonthlyBudget(rawBudget) {
  const totalNum = Number(rawBudget?.totalLimit);
  const totalLimit = Number.isFinite(totalNum) && totalNum > 0 ? totalNum : 0;

  const categories = {};
  const rawCats =
    rawBudget?.categories && typeof rawBudget.categories === "object"
      ? rawBudget.categories
      : {};
  for (const cat of CATEGORIES.expense) {
    const val = Number(rawCats[cat]);
    categories[cat] = Number.isFinite(val) && val > 0 ? val : 0;
  }
  return { totalLimit, categories };
}

export function getLatestExpenseMonth(transactions = [], fallbackMonth = "") {
  let latestMonth = "";
  for (const tx of Array.isArray(transactions) ? transactions : []) {
    if (tx?.type !== "expense") continue;
    const month = extractMonthFromDate(tx.date);
    if (month && month > latestMonth) {
      latestMonth = month;
    }
  }
  return latestMonth || fallbackMonth;
}

export function evaluateBudgetStatus(spent, limit) {
  const safeSpent = Number.isFinite(Number(spent)) ? Math.max(0, Number(spent)) : 0;
  const safeLimit = Number(limit);

  if (!(Number.isFinite(safeLimit) && safeLimit > 0)) {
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

  const pct = (safeSpent / safeLimit) * 100;
  const barWidth = Math.min(Math.max(pct, 0), 100);
  const remaining = safeLimit - safeSpent;
  const overAmount = Math.max(0, safeSpent - safeLimit);

  let level = "safe";
  let badgeText = "安全";
  if (pct >= 100) {
    level = "over";
    badgeText = safeSpent > safeLimit ? "已超支" : "已達上限";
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

export function evaluateMonthlyBudgetReport({
  transactions = [],
  monthlyBudget = null,
  month = ""
} = {}) {
  const budget = normalizeMonthlyBudget(monthlyBudget);
  const selectedMonth = extractMonthFromDate(month) || getLatestExpenseMonth(transactions, "");

  let totalSpent = 0;
  let totalExpenseCount = 0;
  const spentByCat = new Map();
  const countByCat = new Map();
  for (const cat of CATEGORIES.expense) {
    spentByCat.set(cat, 0);
    countByCat.set(cat, 0);
  }

  for (const tx of Array.isArray(transactions) ? transactions : []) {
    if (tx?.type !== "expense") continue;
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
  const warnItems = [];

  if (budget.totalLimit > 0) {
    if (totalStatus.level === "over") {
      overItems.push({
        name: "每月總預算",
        spent: totalSpent,
        limit: budget.totalLimit,
        overAmount: totalStatus.overAmount,
        pct: totalStatus.pct,
        pctText: totalStatus.pctText
      });
    } else if (totalStatus.level === "warn") {
      warnItems.push({
        name: "每月總預算",
        spent: totalSpent,
        limit: budget.totalLimit,
        pct: totalStatus.pct,
        pctText: totalStatus.pctText
      });
    }
  }

  let configuredCatCount = 0;
  const categoryResults = CATEGORIES.expense.map((cat) => {
    const spent = spentByCat.get(cat) || 0;
    const txCount = countByCat.get(cat) || 0;
    const limit = budget.categories[cat] || 0;
    if (limit > 0) configuredCatCount += 1;
    const status = evaluateBudgetStatus(spent, limit);

    if (status.level === "over") {
      overItems.push({
        name: cat,
        spent,
        limit,
        overAmount: status.overAmount,
        pct: status.pct,
        pctText: status.pctText
      });
    } else if (status.level === "warn") {
      warnItems.push({
        name: cat,
        spent,
        limit,
        pct: status.pct,
        pctText: status.pctText
      });
    }

    return {
      category: cat,
      spent,
      txCount,
      limit,
      status
    };
  });

  return {
    month: selectedMonth,
    budget,
    hasAnyBudget,
    configuredCatCount,
    totalSpent,
    totalExpenseCount,
    totalStatus,
    categoryResults,
    overItems,
    warnItems
  };
}

// ============================================================================
// 模組 6：資產配置與投資組合再平衡試算
// ============================================================================
export function computeAssetAllocation({
  transactions = [],
  stockLots = [],
  fxHoldings = [],
  usdRate = DEFAULT_USD_RATE
} = {}) {
  const effectiveUsdRate = resolvePositiveUsdRate(usdRate);
  const txSum = computeTxSummary(transactions);
  const rawCashTwd = txSum.balance;
  const effectiveCashTwd = Math.max(0, rawCashTwd);
  const hasNegativeCash = rawCashTwd < 0;

  const holdings = aggregateStockHoldings(stockLots, effectiveUsdRate);
  let twStockTwd = 0;
  let usStockTwd = 0;
  for (const h of holdings) {
    if (h.market === "USD") usStockTwd += h.marketValueTwd;
    else twStockTwd += h.marketValueTwd;
  }

  const fxTwd = computeFxTotalTwd(fxHoldings);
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
    usdRate: effectiveUsdRate,
    rawCashTwd,
    effectiveCashTwd,
    hasNegativeCash,
    totalEffectiveTwd,
    items
  };
}

export function calculateRebalancePlan({
  allocation,
  targets = {},
  extraContribution = 0
} = {}) {
  let targetSum = 0;
  let invalidTarget = false;

  for (const asset of ALLOCATION_ASSETS) {
    const val = Number(targets?.[asset.key]);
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
  const isValid = isSumValid && !invalidExtra;

  let statusText = "目標佔比總和：100.0%（符合配置）";
  let reasonText = "";
  let errorType = null;

  if (invalidTarget) {
    errorType = "invalid-target";
    statusText = "目標佔比須介於 0% ～ 100%";
    reasonText = "請確認四大資產目標佔比皆為 0% 至 100% 的有效數字，修正後將自動產出再平衡建議。";
  } else if (!isSumValid) {
    errorType = "sum-mismatch";
    const diffAbs = Math.abs(sumDiff).toFixed(1);
    const direction = sumDiff > 0 ? `超出 ${diffAbs}%` : `尚差 ${diffAbs}%`;
    statusText = `目標佔比總和：${targetSum.toFixed(1)}%（${direction}，須剛好為 100%）`;
    reasonText = `目前四項目標佔比總和為 ${targetSum.toFixed(1)}%，請調整至剛好等於 100% 後再檢視再平衡建議（避免產出錯誤操作金額）。`;
  } else if (invalidExtra) {
    errorType = "invalid-extra";
    statusText = "預計追加投入金額須為大於或等於 0 的數字";
    reasonText = "預計追加投入金額不可為負數，請輸入 0 或正數以重新試算。";
  }

  if (!isValid) {
    return {
      isValid: false,
      errorType,
      targetSum,
      sumDiff,
      statusText,
      reasonText,
      targetTotalTwd: null,
      rows: []
    };
  }

  const totalEffectiveTwd = Number(allocation?.totalEffectiveTwd) || 0;
  const targetTotalTwd = totalEffectiveTwd + extraNum;
  const items = Array.isArray(allocation?.items) ? allocation.items : [];

  const rows = items.map((item) => {
    const targetPct = Number(targets?.[item.key]) || 0;
    const targetValueTwd = targetTotalTwd * (targetPct / 100);
    const driftPct = item.currentPct - targetPct;
    const diffTwd = targetValueTwd - item.valueTwd;
    const roundedDiff = Math.round(diffTwd);
    const action = roundedDiff > 0 ? "buy" : roundedDiff < 0 ? "sell" : "hold";

    return {
      ...item,
      targetPct,
      targetValueTwd,
      driftPct,
      diffTwd,
      roundedDiff,
      action
    };
  });

  return {
    isValid: true,
    errorType: null,
    targetSum,
    sumDiff: 0,
    statusText,
    reasonText: "",
    targetTotalTwd,
    rows
  };
}

// ============================================================================
// 模組 7：按月複利成長模擬曲線（期末投入、支援 0% 利率與達標年數推算）
// ============================================================================
export function calculateCompoundSchedule({
  principal,
  monthly,
  annualRate,
  years,
  targetAmount = 0
} = {}) {
  if (
    !Number.isFinite(principal) ||
    principal < 0 ||
    !Number.isFinite(monthly) ||
    monthly < 0 ||
    !Number.isFinite(annualRate) ||
    annualRate < 0 ||
    annualRate > 20 ||
    !Number.isInteger(years) ||
    years < 1 ||
    years > 40 ||
    !Number.isFinite(targetAmount) ||
    targetAmount < 0
  ) {
    return null;
  }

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
  const reachRow =
    targetAmount > 0
      ? yearly.find((row) => row.balance >= targetAmount - 1e-6) || null
      : null;

  return {
    yearly,
    finalBalance: finalRow.balance,
    finalPrincipal: finalRow.principal,
    finalGain: finalRow.gain,
    reachYear: reachRow ? reachRow.year : null,
    reachRow,
    shortfall: targetAmount > 0 ? Math.max(0, targetAmount - finalRow.balance) : 0
  };
}

// ============================================================================
// 模組 8：五維財務健康評分引擎
// ============================================================================
export function getHealthGradeInfo(score) {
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

export function getDimensionTone(score) {
  if (score >= 80) return "good";
  if (score >= 65) return "mid";
  if (score >= 45) return "warn";
  return "danger";
}

export function computeBudgetDisciplineMetrics({
  transactions = [],
  monthlyBudget = null,
  evaluatedMonth = "",
  fallbackMonth = ""
} = {}) {
  const month =
    extractMonthFromDate(evaluatedMonth) ||
    getLatestExpenseMonth(transactions, fallbackMonth);
  const report = evaluateMonthlyBudgetReport({
    transactions,
    monthlyBudget,
    month
  });

  return {
    evaluatedMonth: report.month || fallbackMonth,
    hasAnyBudget: report.hasAnyBudget,
    totalSpent: report.totalSpent,
    totalLimit: report.budget.totalLimit,
    totalStatus: report.totalStatus,
    configuredCatCount: report.configuredCatCount,
    overItems: report.overItems,
    warnItems: report.warnItems
  };
}

export function computeFinancialHealth({
  transactions = [],
  stockLots = [],
  fxHoldings = [],
  liabilities = [],
  monthlyBudget = null,
  usdRate = DEFAULT_USD_RATE,
  evaluatedMonth = "",
  fallbackMonth = ""
} = {}) {
  const snapshot = computeAssetSnapshot({
    transactions,
    stockLots,
    fxHoldings,
    liabilities,
    usdRate
  });
  const allocation = computeAssetAllocation({
    transactions,
    stockLots,
    fxHoldings,
    usdRate
  });
  const budgetMetrics = computeBudgetDisciplineMetrics({
    transactions,
    monthlyBudget,
    evaluatedMonth,
    fallbackMonth
  });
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
