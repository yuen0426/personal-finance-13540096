import {
  REBALANCE_PRESETS,
  aggregateStockHoldings,
  calculateCompoundSchedule,
  calculateInstallment,
  calculateRebalancePlan,
  computeAssetAllocation,
  computeAssetSnapshot,
  computeFinancialHealth,
  computeFxItemTwd,
  computeFxTotalTwd,
  computeTxSummary,
  evaluateBudgetStatus,
  evaluateMonthlyBudgetReport
} from "./finance-core.js";

// ============================================================================
// 1. 零依賴輕量瀏覽器單元測試框架（describe / test / expect）
// ============================================================================
const registeredSuites = [];
let activeSuite = null;
let activeAssertions = null;

function nowMs() {
  if (typeof performance !== "undefined" && typeof performance.now === "function") {
    return performance.now();
  }
  return Date.now();
}

function formatValue(val) {
  if (val === null) return "null";
  if (val === undefined) return "undefined";
  if (typeof val === "number") {
    if (Number.isNaN(val)) return "NaN";
    if (!Number.isFinite(val)) return String(val);
    return Number.isInteger(val) ? String(val) : String(Number(val.toFixed(4)));
  }
  if (typeof val === "string") return `"${val}"`;
  if (typeof val === "boolean") return String(val);
  try {
    return JSON.stringify(val);
  } catch {
    return String(val);
  }
}

function isDeepEqual(a, b) {
  if (a === b) return true;
  if (typeof a === "number" && typeof b === "number" && Number.isNaN(a) && Number.isNaN(b)) {
    return true;
  }
  if (!a || !b || typeof a !== "object" || typeof b !== "object") {
    return false;
  }
  if (Array.isArray(a) !== Array.isArray(b)) {
    return false;
  }
  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!isDeepEqual(a[i], b[i])) return false;
    }
    return true;
  }
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (!Object.prototype.hasOwnProperty.call(b, key)) return false;
    if (!isDeepEqual(a[key], b[key])) return false;
  }
  return true;
}

export function describe(suiteName, defineFn) {
  const suite = {
    name: suiteName,
    tests: []
  };
  registeredSuites.push(suite);
  const prevSuite = activeSuite;
  activeSuite = suite;
  try {
    defineFn();
  } finally {
    activeSuite = prevSuite;
  }
}

export function test(testName, runFn) {
  if (!activeSuite) {
    throw new Error("test() 必須在 describe() 區塊內呼叫");
  }
  activeSuite.tests.push({
    name: testName,
    runFn
  });
}

export function expect(actual, label = "") {
  const recordCheck = (passed, matcher, expectedDesc, actualDesc = formatValue(actual)) => {
    const entry = {
      label: label || matcher,
      matcher,
      actual: actualDesc,
      expected: expectedDesc,
      passed
    };
    if (activeAssertions) {
      activeAssertions.push(entry);
    }
    if (!passed) {
      const prefix = label ? `[${label}] ` : "";
      throw new Error(
        `${prefix}預期 (${matcher}) ${expectedDesc}，實際值為 ${actualDesc}`
      );
    }
  };

  return {
    toBe(expected) {
      const passed =
        actual === expected ||
        (typeof actual === "number" &&
          typeof expected === "number" &&
          Number.isNaN(actual) &&
          Number.isNaN(expected));
      recordCheck(passed, "toBe", formatValue(expected));
    },

    toBeCloseTo(expected, numDigits = 2) {
      const tolerance = Math.pow(10, -numDigits) / 2;
      const passed =
        typeof actual === "number" &&
        typeof expected === "number" &&
        Number.isFinite(actual) &&
        Number.isFinite(expected) &&
        Math.abs(actual - expected) < tolerance;
      recordCheck(passed, `toBeCloseTo(±${tolerance})`, `${formatValue(expected)}（小數 ${numDigits} 位）`);
    },

    toEqual(expected) {
      const passed = isDeepEqual(actual, expected);
      recordCheck(passed, "toEqual", formatValue(expected));
    },

    toBeTruthy() {
      const passed = Boolean(actual);
      recordCheck(passed, "toBeTruthy", "truthy（真值）");
    }
  };
}

// ============================================================================
// 2. 八大財務核心模組單元測試案例（共 25 筆）
// ============================================================================

// --- 群組 1：收支統計與資產總覽 ---
describe("1. 收支統計與資產總覽（現金流、總資產、總負債與淨資產）", () => {
  test("[正常情境] 彙總收支結餘、台美股、外幣與負債計算總資產與淨資產", () => {
    const snapshot = computeAssetSnapshot({
      transactions: [
        { type: "income", amount: 85000, date: "2026-10-05", category: "薪資" },
        { type: "income", amount: 15000, date: "2026-10-12", category: "獎金" },
        { type: "expense", amount: 22000, date: "2026-10-08", category: "居住房租" },
        { type: "expense", amount: 8000, date: "2026-10-15", category: "餐飲" }
      ],
      stockLots: [
        { market: "TWD", symbol: "2330", name: "台積電", shares: 100, buyPrice: 900, currentPrice: 1000 },
        { market: "USD", symbol: "AAPL", name: "Apple", shares: 10, buyPrice: 200, currentPrice: 220 }
      ],
      fxHoldings: [
        { currency: "USD", amount: 1000, rate: 32.5 },
        { currency: "JPY", amount: 100000, rate: 0.21 }
      ],
      liabilities: [
        { name: "筆電分期", amount: 36000 },
        { name: "學貸", amount: 64000 }
      ],
      usdRate: 32.5
    });

    // 現金結餘 = 100,000 - 30,000 = 70,000
    // 股票市值 = 100,000 + (2,200 * 32.5 = 71,500) = 171,500
    // 外幣市值 = 32,500 + 21,000 = 53,500
    // 總資產 = 295,000；總負債 = 100,000；淨資產 = 195,000
    expect(snapshot.txSum, "收支彙總").toEqual({
      totalIncome: 100000,
      totalExpense: 30000,
      balance: 70000
    });
    expect(snapshot.stockValueTwd, "股票總市值(TWD)").toBe(171500);
    expect(snapshot.fxValueTwd, "外幣總市值(TWD)").toBe(53500);
    expect(snapshot.totalAssets, "總資產").toBe(295000);
    expect(snapshot.totalLiabilities, "總負債").toBe(100000);
    expect(snapshot.netWorth, "淨資產").toBe(195000);
  });

  test("[邊界異常] 支出大於收入產生負現金結餘並正確計入淨資產", () => {
    const txSum = computeTxSummary([
      { type: "income", amount: 18000 },
      { type: "expense", amount: 32000 }
    ]);
    const snapshot = computeAssetSnapshot({
      transactions: [
        { type: "income", amount: 18000 },
        { type: "expense", amount: 32000 }
      ],
      fxHoldings: [{ currency: "USD", amount: 1000, rate: 32 }],
      liabilities: [{ name: "信用卡分期", amount: 10000 }]
    });

    expect(txSum.balance, "負現金結餘").toBe(-14000);
    expect(snapshot.totalAssets, "總資產(含負現金)").toBe(18000);
    expect(snapshot.netWorth, "淨資產").toBe(8000);
  });

  test("[邊界異常] 空帳本（所有資產與負債清單皆空）回傳全 0 且無 NaN", () => {
    const snapshot = computeAssetSnapshot({
      transactions: [],
      stockLots: [],
      fxHoldings: [],
      liabilities: []
    });

    expect(snapshot.txSum.balance, "現金結餘").toBe(0);
    expect(snapshot.stockValueTwd, "股票市值").toBe(0);
    expect(snapshot.fxValueTwd, "外幣市值").toBe(0);
    expect(snapshot.totalAssets, "總資產").toBe(0);
    expect(snapshot.totalLiabilities, "總負債").toBe(0);
    expect(snapshot.netWorth, "淨資產").toBe(0);
    expect(snapshot.stockReturnPct, "股票報酬率").toBe(0);
  });
});

// --- 群組 2：股票分批買入彙總 ---
describe("2. 股票分批買入彙總（台股 TWD、美股 USD 匯率換算與加權均價）", () => {
  test("[期末基準] 台股 0050 分兩批買入（650@93 與 175@86）均價、總成本與損益", () => {
    const holdings = aggregateStockHoldings(
      [
        {
          market: "TWD",
          symbol: "0050",
          name: "元大台灣50",
          shares: 650,
          buyPrice: 93,
          currentPrice: 95,
          createdAt: 1000
        },
        {
          market: "TWD",
          symbol: "0050",
          name: "元大台灣50",
          shares: 175,
          buyPrice: 86,
          currentPrice: 95,
          createdAt: 2000
        }
      ],
      32.5
    );

    expect(holdings.length, "彙總標的數").toBe(1);
    const h = holdings[0];
    // 總股數 = 650 + 175 = 825
    // 總成本 = 650*93 + 175*86 = 60,450 + 15,050 = 75,500
    // 加權均價 = 75,500 / 825 = 91.51515...
    // 市值 = 825 * 95 = 78,375；損益 = +2,875；報酬率 = +3.8079%
    expect(h.totalShares, "總股數").toBe(825);
    expect(h.totalCostNative, "總成本(TWD)").toBe(75500);
    expect(h.avgCostNative, "加權平均成本").toBeCloseTo(91.52, 2);
    expect(h.marketValueTwd, "目前市值(TWD)").toBe(78375);
    expect(h.pnlTwd, "未實現損益(TWD)").toBe(2875);
    expect(h.returnPct, "報酬率(%)").toBeCloseTo(3.81, 2);
  });

  test("[正常情境] 美股 AAPL 分批買入並以匯率 32.5 換算台幣成本、市值與損益", () => {
    const holdings = aggregateStockHoldings(
      [
        { market: "USD", symbol: "aapl", name: "Apple", shares: 10, buyPrice: 180, currentPrice: 200, updatedAt: 100 },
        { market: "USD", symbol: "AAPL", name: "Apple", shares: 5, buyPrice: 210, currentPrice: 220, updatedAt: 200 }
      ],
      32.5
    );

    expect(holdings.length, "彙總標的數").toBe(1);
    const h = holdings[0];
    // 總股數 = 15；總成本 = 1,800 + 1,050 = 2,850 USD -> 均價 190 USD
    // 最新市價取 updatedAt 較新者 220 USD -> 原幣市值 3,300 USD -> 原幣損益 +450 USD
    // 台幣成本 = 92,625；台幣市值 = 107,250；台幣損益 = +14,625
    expect(h.totalShares, "總股數").toBe(15);
    expect(h.avgCostNative, "加權平均成本(USD)").toBe(190);
    expect(h.currentPrice, "最新市價(USD)").toBe(220);
    expect(h.totalCostTwd, "總成本(TWD)").toBe(92625);
    expect(h.marketValueTwd, "總市值(TWD)").toBe(107250);
    expect(h.pnlTwd, "未實現損益(TWD)").toBe(14625);
    expect(h.returnPct, "報酬率(%)").toBeCloseTo(15.79, 2);
  });

  test("[邊界異常] 空持倉清單與同代號跨市場（TWD vs USD）各自獨立計算", () => {
    expect(aggregateStockHoldings([], 32.5), "空持倉結果").toEqual([]);

    const mixed = aggregateStockHoldings(
      [
        { market: "TWD", symbol: "TSM", name: "台股測試", shares: 10, buyPrice: 100, currentPrice: 120 },
        { market: "USD", symbol: "TSM", name: "TSMC ADR", shares: 10, buyPrice: 100, currentPrice: 120 }
      ],
      32
    );
    expect(mixed.length, "跨市場獨立標的數").toBe(2);
    expect(mixed[0].market, "依台幣市值排序第一筆市場").toBe("USD");
    expect(mixed[0].marketValueTwd, "USD 標的台幣市值").toBe(38400);
    expect(mixed[1].marketValueTwd, "TWD 標的台幣市值").toBe(1200);
  });
});

// --- 群組 3：外幣部位台幣市值換算與加總 ---
describe("3. 外幣部位台幣市值換算與加總", () => {
  test("[正常情境] 多幣別（USD / JPY / EUR）依自訂匯率換算台幣並精確加總", () => {
    const fxList = [
      { currency: "USD", amount: 1500, rate: 32.5 }, // 48,750
      { currency: "JPY", amount: 200000, rate: 0.21 }, // 42,000
      { currency: "EUR", amount: 500, rate: 35.2 } // 17,600
    ];

    expect(computeFxItemTwd(fxList[0]), "USD 台幣市值").toBe(48750);
    expect(computeFxItemTwd(fxList[1]), "JPY 台幣市值").toBe(42000);
    expect(computeFxTotalTwd(fxList), "外幣總市值(TWD)").toBe(108350);
  });

  test("[邊界異常] 空外幣清單與 0／負數／異常匯率安全歸零", () => {
    expect(computeFxTotalTwd([]), "空外幣清單加總").toBe(0);
    expect(
      computeFxTotalTwd([
        { currency: "USD", amount: 100, rate: 0 },
        { currency: "JPY", amount: -5000, rate: 0.21 },
        { currency: "EUR", amount: "abc", rate: 35 }
      ]),
      "異常部位防呆結果"
    ).toBe(0);
  });
});

// --- 群組 4：分期攤還試算 ---
describe("4. 分期攤還試算（本息平均、本金平均與 0% 無息分期）", () => {
  test("[期末基準] 36,000 元 12 期年利率 3% 本息平均攤還（月付、總利息與末期餘額）", () => {
    const res = calculateInstallment({
      principal: 36000,
      months: 12,
      annualRate: 3,
      method: "equal-payment"
    });

    expect(res, "試算結果存在").toBeTruthy();
    expect(res.schedule.length, "攤還期數").toBe(12);
    expect(res.firstPayment, "每期固定應付").toBeCloseTo(3048.97, 2);
    expect(res.lastPayment, "末期應付").toBeCloseTo(3048.97, 2);
    expect(res.totalInterest, "總利息").toBeCloseTo(587.68, 2);
    expect(res.totalPayment, "總還款金額").toBeCloseTo(36587.68, 2);
    expect(res.schedule[11].remaining, "末期剩餘本金").toBeCloseTo(0, 2);
  });

  test("[正常情境] 36,000 元 12 期年利率 3% 本金平均攤還（本金固定、月付逐期遞減）", () => {
    const res = calculateInstallment({
      principal: 36000,
      months: 12,
      annualRate: 3,
      method: "equal-principal"
    });

    expect(res, "試算結果存在").toBeTruthy();
    // 每期償還本金 = 3,000；首期利息 = 36,000 * 0.25% = 90 -> 首期應付 3,090
    // 末期利息 = 3,000 * 0.25% = 7.5 -> 末期應付 3,007.5；總利息 = (90 + 7.5) * 12 / 2 = 585
    expect(res.schedule[0].principalPaid, "首期償還本金").toBe(3000);
    expect(res.firstPayment, "首期應付").toBeCloseTo(3090, 2);
    expect(res.lastPayment, "末期應付").toBeCloseTo(3007.5, 2);
    expect(res.firstPayment > res.lastPayment, "首期高於末期").toBeTruthy();
    expect(res.totalInterest, "總利息").toBeCloseTo(585, 2);
    expect(res.totalPayment, "總還款金額").toBeCloseTo(36585, 2);
    expect(res.schedule[11].remaining, "末期剩餘本金").toBeCloseTo(0, 2);
  });

  test("[邊界異常] 0% 無息分期（總利息為 0、總還款等於本金）", () => {
    const res = calculateInstallment({
      principal: 24000,
      months: 12,
      annualRate: 0,
      method: "equal-payment"
    });

    expect(res, "無息試算結果存在").toBeTruthy();
    expect(res.firstPayment, "每期應付").toBe(2000);
    expect(res.totalInterest, "總利息").toBe(0);
    expect(res.totalPayment, "總還款金額").toBe(24000);
    expect(res.schedule[11].remaining, "末期剩餘本金").toBe(0);
  });

  test("[邊界異常] 負本金、0 期或負利率等異常參數攔截回傳 null", () => {
    expect(
      calculateInstallment({ principal: -1000, months: 12, annualRate: 3, method: "equal-payment" }),
      "負本金攔截"
    ).toBe(null);
    expect(
      calculateInstallment({ principal: 36000, months: 0, annualRate: 3, method: "equal-payment" }),
      "0 期攔截"
    ).toBe(null);
    expect(
      calculateInstallment({ principal: 36000, months: 12, annualRate: -1, method: "equal-payment" }),
      "負利率攔截"
    ).toBe(null);
  });
});

// --- 群組 5：月度分類預算執行率與三色燈號／超支預警 ---
describe("5. 月度分類預算執行率與三色燈號／超支預警判斷", () => {
  test("[正常＋邊界] 三色燈號判定（<80% 安全、80%–99.9% 接近上限、≥100% 超支）", () => {
    const safe = evaluateBudgetStatus(7990, 10000);
    const warnBoundary = evaluateBudgetStatus(8000, 10000);
    const warnNearFull = evaluateBudgetStatus(9996, 10000); // 99.96% 不得誤進位為 100.0%
    const exactFull = evaluateBudgetStatus(10000, 10000);
    const over = evaluateBudgetStatus(12500, 10000);

    expect(safe.level, "79.9% 燈號").toBe("safe");
    expect(warnBoundary.level, "80.0% 燈號").toBe("warn");
    expect(warnNearFull.level, "99.96% 燈號").toBe("warn");
    expect(warnNearFull.pctText, "99.96% 顯示文字").toBe("99.9%");
    expect(exactFull.level, "100% 燈號").toBe("over");
    expect(exactFull.badgeText, "100% 標籤").toBe("已達上限");
    expect(over.level, "125% 燈號").toBe("over");
    expect(over.badgeText, "125% 標籤").toBe("已超支");
    expect(over.overAmount, "超支金額").toBe(2500);
  });

  test("[正常情境] 月度報表隔離指定月份支出並產出超支與接近上限清單", () => {
    const report = evaluateMonthlyBudgetReport({
      month: "2026-10",
      monthlyBudget: {
        totalLimit: 15000,
        categories: {
          餐飲: 6000,
          交通: 2000,
          娛樂: 3000
        }
      },
      transactions: [
        { type: "expense", date: "2026-10-03", category: "餐飲", amount: 7200 }, // 120% 超支
        { type: "expense", date: "2026-10-09", category: "交通", amount: 1700 }, // 85% 接近上限
        { type: "expense", date: "2026-10-15", category: "娛樂", amount: 1500 }, // 50% 安全
        { type: "expense", date: "2026-09-20", category: "餐飲", amount: 9000 }, // 他月應排除
        { type: "income", date: "2026-10-01", category: "薪資", amount: 50000 } // 收入應排除
      ]
    });

    expect(report.totalSpent, "2026-10 總支出").toBe(10400);
    expect(report.totalStatus.level, "總預算狀態").toBe("safe");
    expect(report.overItems.length, "超支項目數").toBe(1);
    expect(report.overItems[0].name, "超支分類名稱").toBe("餐飲");
    expect(report.overItems[0].overAmount, "餐飲超支金額").toBe(1200);
    expect(report.warnItems.length, "接近上限項目數").toBe(1);
    expect(report.warnItems[0].name, "接近上限分類").toBe("交通");
  });

  test("[邊界異常] 預算上限為 0 或未設定時回傳 unset 且不產生 NaN", () => {
    const unset = evaluateBudgetStatus(5000, 0);
    expect(unset.level, "未設預算狀態").toBe("unset");
    expect(unset.pct, "未設預算百分比").toBe(null);
    expect(unset.overAmount, "未設預算超支額").toBe(0);
  });
});

// --- 群組 6：投資組合再平衡試算 ---
describe("6. 投資組合再平衡試算（100% 檢核、偏離幅度與加減碼金額）", () => {
  test("[正常情境] 穩健型配置（20/30/30/20）搭配追加 100,000 元計算偏離與建議金額", () => {
    const allocation = computeAssetAllocation({
      transactions: [{ type: "income", amount: 100000 }], // cash 100k (25%)
      stockLots: [
        { market: "TWD", symbol: "0050", shares: 2000, buyPrice: 100, currentPrice: 100 }, // twStock 200k (50%)
        { market: "USD", symbol: "VOO", shares: 20, buyPrice: 100, currentPrice: 100 } // usStock 60k (15%, @30)
      ],
      fxHoldings: [{ currency: "USD", amount: 1000, rate: 40 }], // fx 40k (10%)
      usdRate: 30
    });
    // 有效總資產 = 400,000；追加投入 = 100,000 -> 目標總額 = 500,000
    // 目標金額：cash 100k (0), twStock 150k (-50k), usStock 150k (+90k), fx 100k (+60k)
    const plan = calculateRebalancePlan({
      allocation,
      targets: REBALANCE_PRESETS.balanced.targets,
      extraContribution: 100000
    });

    expect(plan.isValid, "配置合法").toBe(true);
    expect(plan.targetTotalTwd, "目標總資產").toBe(500000);
    const byKey = Object.fromEntries(plan.rows.map((r) => [r.key, r]));
    expect(byKey.cash.action, "現金建議動作").toBe("hold");
    expect(byKey.cash.roundedDiff, "現金調整額").toBe(0);
    expect(byKey.twStock.driftPct, "台股偏離幅度(%)").toBeCloseTo(20, 1);
    expect(byKey.twStock.action, "台股建議動作").toBe("sell");
    expect(byKey.twStock.roundedDiff, "台股建議減碼").toBe(-50000);
    expect(byKey.usStock.action, "美股建議動作").toBe("buy");
    expect(byKey.usStock.roundedDiff, "美股建議加碼").toBe(90000);
    expect(byKey.fx.roundedDiff, "外幣建議加碼").toBe(60000);
  });

  test("[邊界異常] 目標佔比總和非 100%（95% 與 110%）攔截並拒絕試算", () => {
    const allocation = computeAssetAllocation({
      transactions: [{ type: "income", amount: 100000 }]
    });

    const underPlan = calculateRebalancePlan({
      allocation,
      targets: { cash: 20, twStock: 30, usStock: 25, fx: 20 }, // 總和 95%
      extraContribution: 0
    });
    const overPlan = calculateRebalancePlan({
      allocation,
      targets: { cash: 30, twStock: 30, usStock: 30, fx: 20 }, // 總和 110%
      extraContribution: 0
    });

    expect(underPlan.isValid, "總和 95% 應攔截").toBe(false);
    expect(underPlan.errorType, "95% 錯誤型別").toBe("sum-mismatch");
    expect(underPlan.rows.length, "攔截時不輸出建議列").toBe(0);
    expect(overPlan.isValid, "總和 110% 應攔截").toBe(false);
    expect(overPlan.errorType, "110% 錯誤型別").toBe("sum-mismatch");
  });

  test("[邊界異常] 負現金結餘於配置中以 0 計入並標記 hasNegativeCash", () => {
    const allocation = computeAssetAllocation({
      transactions: [
        { type: "income", amount: 10000 },
        { type: "expense", amount: 25000 }
      ],
      stockLots: [
        { market: "TWD", symbol: "0050", shares: 1000, buyPrice: 100, currentPrice: 100 }
      ]
    });

    expect(allocation.hasNegativeCash, "標記負現金結餘").toBe(true);
    expect(allocation.rawCashTwd, "原始現金結餘").toBe(-15000);
    expect(allocation.effectiveCashTwd, "有效現金計入值").toBe(0);
    expect(allocation.totalEffectiveTwd, "有效配置總資產").toBe(100000);
  });

  test("[邊界異常] 空資產清單且追加投入 0 時回傳合法結果且全數維持不變", () => {
    const allocation = computeAssetAllocation({});
    const plan = calculateRebalancePlan({
      allocation,
      targets: REBALANCE_PRESETS.balanced.targets,
      extraContribution: 0
    });

    expect(plan.isValid, "空資產合法計算").toBe(true);
    expect(plan.targetTotalTwd, "目標總額").toBe(0);
    expect(plan.rows.every((r) => r.action === "hold" && r.roundedDiff === 0), "全數維持不變").toBe(true);
  });
});

// --- 群組 7：按月複利成長模擬曲線 ---
describe("7. 按月複利成長模擬曲線（有息複利、0% 線性成長與達標年數）", () => {
  test("[正常情境] 期初 100,000、月投 10,000、年化 6%、10 年按月複利與達標推算", () => {
    const res = calculateCompoundSchedule({
      principal: 100000,
      monthly: 10000,
      annualRate: 6,
      years: 10,
      targetAmount: 1000000
    });

    // 100000 * (1.005)^120 + 10000 * (((1.005)^120 - 1) / 0.005)
    // = 181,939.67 + 1,638,793.47 = 1,820,733.14
    // 投入本金 = 100,000 + 1,200,000 = 1,300,000；複利收益 = 520,733.14
    // 第 5 年底約 832,585；第 6 年底約 1,007,293 -> 第 6 年達成 100 萬目標
    expect(res, "複利模擬結果存在").toBeTruthy();
    expect(res.yearly.length, "年度點位數(含第0年)").toBe(11);
    expect(res.finalPrincipal, "累計投入總本金").toBe(1300000);
    expect(res.finalBalance, "第 10 年底預估總資產").toBeCloseTo(1820733.14, 2);
    expect(res.finalGain, "累計複利總收益").toBeCloseTo(520733.14, 2);
    expect(res.yearly[5].balance < 1000000, "第 5 年底尚未破百萬").toBeTruthy();
    expect(res.yearly[6].balance >= 1000000, "第 6 年底正式破百萬").toBeTruthy();
    expect(res.reachYear, "100 萬目標達標年數").toBe(6);
  });

  test("[邊界異常] 0% 利率線性成長（複利收益精確為 0）", () => {
    const res = calculateCompoundSchedule({
      principal: 50000,
      monthly: 10000,
      annualRate: 0,
      years: 5,
      targetAmount: 500000
    });

    expect(res, "0% 利率結果存在").toBeTruthy();
    expect(res.finalPrincipal, "累計投入本金").toBe(650000);
    expect(res.finalBalance, "最終總資產").toBe(650000);
    expect(res.finalGain, "累計複利收益").toBe(0);
    expect(res.reachYear, "50 萬達標年數").toBe(4);
  });

  test("[邊界異常] 期初即達標（第 0 年）與年限內無法達標（reachYear 為 null）", () => {
    const instant = calculateCompoundSchedule({
      principal: 1200000,
      monthly: 10000,
      annualRate: 5,
      years: 10,
      targetAmount: 1000000
    });
    const unreachable = calculateCompoundSchedule({
      principal: 0,
      monthly: 5000,
      annualRate: 4,
      years: 5,
      targetAmount: 5000000
    });

    expect(instant.reachYear, "期初即達標年數").toBe(0);
    expect(unreachable.reachYear, "年限內未達標").toBe(null);
    expect(unreachable.shortfall > 4000000, "未達標尚缺金額").toBeTruthy();
  });
});

// --- 群組 8：五維財務健康評分引擎 ---
describe("8. 五維財務健康評分引擎（儲蓄、負債、投資、分散度、預算與等級）", () => {
  test("[正常情境] 高儲蓄、零負債、均衡配置與安全預算獲得 A+ 評級", () => {
    const health = computeFinancialHealth({
      evaluatedMonth: "2026-10",
      transactions: [
        { type: "income", date: "2026-10-05", category: "薪資", amount: 150000 },
        { type: "expense", date: "2026-10-10", category: "餐飲", amount: 12000 },
        { type: "expense", date: "2026-10-12", category: "居住房租", amount: 18000 }
      ], // 現金結餘 120k (24%)，儲蓄率 80% -> 100 分
      stockLots: [
        { market: "TWD", symbol: "0050", shares: 1500, buyPrice: 90, currentPrice: 100 }, // 150k (30%)
        { market: "USD", symbol: "VOO", shares: 50, buyPrice: 90, currentPrice: 100 } // 150k (30%, @30)
      ],
      fxHoldings: [{ currency: "USD", amount: 2500, rate: 32 }], // 80k (16%)
      liabilities: [], // 負債比 0% -> 100 分
      monthlyBudget: {
        totalLimit: 50000,
        categories: { 餐飲: 20000, 居住房租: 25000 }
      },
      usdRate: 30
    });

    expect(health.dimensions.length, "五大維度數量").toBe(5);
    expect(health.overallScore >= 90, "綜合總分 ≥ 90").toBeTruthy();
    expect(health.gradeInfo.grade, "綜合等級").toBe("A+");
    const dimMap = Object.fromEntries(health.dimensions.map((d) => [d.key, d]));
    expect(dimMap.savings.score, "儲蓄能力分數").toBe(100);
    expect(dimMap.debt.score, "負債控管分數").toBe(100);
    expect(dimMap.budget.score, "預算紀律分數").toBe(100);
  });

  test("[邊界異常] 收支赤字、高負債、單一集中與多項預算超支觸發 D 級與風險警訊", () => {
    const health = computeFinancialHealth({
      evaluatedMonth: "2026-10",
      transactions: [
        { type: "income", date: "2026-10-01", category: "薪資", amount: 30000 },
        { type: "expense", date: "2026-10-08", category: "餐飲", amount: 25000 },
        { type: "expense", date: "2026-10-15", category: "娛樂", amount: 20000 }
      ], // 結餘 -15k (赤字)
      stockLots: [
        { market: "TWD", symbol: "2330", shares: 100, buyPrice: 900, currentPrice: 1000 } // 單一資產 100%
      ],
      fxHoldings: [],
      liabilities: [{ name: "高額貸款", amount: 120000 }], // 總資產 85k < 負債 120k -> 負債比 > 141%
      monthlyBudget: {
        totalLimit: 25000,
        categories: { 餐飲: 10000, 娛樂: 5000 }
      },
      usdRate: 32.5
    });

    const dimMap = Object.fromEntries(health.dimensions.map((d) => [d.key, d]));
    expect(health.gradeInfo.grade, "高風險綜合等級").toBe("D");
    expect(health.overallScore < 50, "綜合總分 < 50").toBeTruthy();
    expect(dimMap.savings.alert, "儲蓄警訊").toBeTruthy();
    expect(dimMap.debt.alert, "負債警訊").toBeTruthy();
    expect(dimMap.diversification.alert, "集中度警訊").toBeTruthy();
    expect(dimMap.budget.alert, "預算超支警訊").toBeTruthy();
  });

  test("[邊界異常] 空帳本（無收支、無資產、未設預算）回傳穩定中性基準評分", () => {
    const health = computeFinancialHealth({
      evaluatedMonth: "2026-10",
      transactions: [],
      stockLots: [],
      fxHoldings: [],
      liabilities: [],
      monthlyBudget: null
    });

    // 預設分：savings 50, debt 100, investing 45, diversification 50, budget 60 -> 平均 61 (等級 C)
    expect(health.overallScore, "空帳本基準總分").toBe(61);
    expect(health.gradeInfo.grade, "空帳本基準等級").toBe("C");
    expect(
      health.dimensions.every((d) => Number.isFinite(d.score) && d.score >= 0 && d.score <= 100),
      "所有維度分數合法"
    ).toBe(true);
  });
});

// ============================================================================
// 3. 測試執行器核心（供瀏覽器 UI 與 CLI 共同呼叫）
// ============================================================================
export function runAllTests() {
  const startTotal = nowMs();
  let totalTests = 0;
  let passedTests = 0;
  let failedTests = 0;

  const suiteResults = registeredSuites.map((suite) => {
    const suiteStart = nowMs();
    let suitePassed = 0;
    let suiteFailed = 0;

    const cases = suite.tests.map((testItem) => {
      totalTests += 1;
      const checks = [];
      activeAssertions = checks;
      const caseStart = nowMs();
      let passed = true;
      let errorMessage = "";

      try {
        testItem.runFn();
        if (checks.length === 0) {
          throw new Error("此測試案例未執行任何 expect() 斷言");
        }
      } catch (err) {
        passed = false;
        errorMessage = err instanceof Error ? err.message : String(err);
      } finally {
        activeAssertions = null;
      }

      const durationMs = nowMs() - caseStart;
      if (passed) {
        passedTests += 1;
        suitePassed += 1;
      } else {
        failedTests += 1;
        suiteFailed += 1;
      }

      return {
        name: testItem.name,
        passed,
        durationMs,
        checks,
        errorMessage
      };
    });

    return {
      name: suite.name,
      durationMs: nowMs() - suiteStart,
      total: cases.length,
      passed: suitePassed,
      failed: suiteFailed,
      cases
    };
  });

  const totalDurationMs = nowMs() - startTotal;
  const passRate = totalTests > 0 ? (passedTests / totalTests) * 100 : 0;

  return {
    totalSuites: suiteResults.length,
    totalTests,
    passedTests,
    failedTests,
    passRate,
    totalDurationMs,
    ranAt: new Date(),
    suites: suiteResults
  };
}

// ============================================================================
// 4. 瀏覽器儀表板渲染（全程使用安全 DOM API，嚴禁 innerHTML）
// ============================================================================
function createEl(tag, options = {}, children = []) {
  const node = document.createElement(tag);
  if (options.className) node.className = options.className;
  if (options.text !== undefined) node.textContent = String(options.text);
  if (options.attrs) {
    for (const [k, v] of Object.entries(options.attrs)) {
      if (v !== undefined && v !== null) node.setAttribute(k, String(v));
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

function formatMs(ms) {
  return `${ms < 0.01 ? "<0.01" : ms.toFixed(2)} ms`;
}

function initTestRunnerUI() {
  const dom = {
    totalCount: document.getElementById("testTotalCount"),
    totalSub: document.getElementById("testTotalSub"),
    passCount: document.getElementById("testPassCount"),
    passSub: document.getElementById("testPassSub"),
    failCount: document.getElementById("testFailCount"),
    failSub: document.getElementById("testFailSub"),
    passRate: document.getElementById("testPassRate"),
    duration: document.getElementById("testDuration"),
    statusBanner: document.getElementById("testStatusBanner"),
    rerunBtn: document.getElementById("rerunTestsBtn"),
    filterButtons: Array.from(document.querySelectorAll(".test-filter-btn")),
    suitesContainer: document.getElementById("testSuitesContainer"),
    emptyFilterHint: document.getElementById("testEmptyFilterHint"),
    lastRunTime: document.getElementById("testLastRunTime")
  };

  if (!dom.suitesContainer) return;

  let currentFilter = "all"; // 'all' | 'pass' | 'fail'
  let latestReport = null;

  function renderSummary(report) {
    dom.totalCount.textContent = String(report.totalTests);
    dom.totalSub.textContent = `涵蓋 ${report.totalSuites} 大財務核心模組`;

    dom.passCount.textContent = String(report.passedTests);
    dom.passSub.textContent =
      report.passedTests === report.totalTests ? "全部斷言皆驗證通過" : `共 ${report.passedTests} 項通過`;

    dom.failCount.textContent = String(report.failedTests);
    dom.failSub.textContent =
      report.failedTests === 0 ? "零錯誤・核心運算正常" : `請檢視下方 ${report.failedTests} 筆失敗明細`;

    dom.passRate.textContent = `${report.passRate.toFixed(1)}%`;
    dom.duration.textContent = `總執行耗時：${formatMs(report.totalDurationMs)}`;

    if (dom.lastRunTime) {
      dom.lastRunTime.textContent = `最後執行時間：${report.ranAt.toLocaleString("zh-TW", { hour12: false })}`;
    }

    if (dom.statusBanner) {
      dom.statusBanner.classList.remove("alert-info", "alert-danger", "test-banner-pass");
      if (report.failedTests === 0) {
        dom.statusBanner.classList.add("test-banner-pass");
        dom.statusBanner.textContent = `全部通過：${report.passedTests} / ${report.totalTests} 個財務核心單元測試皆 PASS（總耗時 ${formatMs(report.totalDurationMs)}）。`;
      } else {
        dom.statusBanner.classList.add("alert-danger");
        dom.statusBanner.textContent = `偵測到 ${report.failedTests} 個測試案例未通過（通過率 ${report.passRate.toFixed(1)}%），請展開下方紅字項目核對實際值與預期值。`;
      }
    }
  }

  function renderSuites() {
    if (!latestReport) return;

    const suiteCards = [];
    let visibleCaseCount = 0;

    for (const suite of latestReport.suites) {
      const filteredCases = suite.cases.filter((c) => {
        if (currentFilter === "pass") return c.passed;
        if (currentFilter === "fail") return !c.passed;
        return true;
      });

      if (filteredCases.length === 0) continue;
      visibleCaseCount += filteredCases.length;

      const caseNodes = filteredCases.map((c) => {
        const badge = createEl("span", {
          className: c.passed ? "badge badge-test-pass" : "badge badge-test-fail",
          text: c.passed ? "PASS" : "FAIL"
        });

        const checksSummary = c.checks.map((chk) => {
          const checkText = `${chk.label}：實際 ${chk.actual} ／ 預期 ${chk.expected}`;
          return createEl("li", {
            className: chk.passed ? "test-check-item test-check-pass" : "test-check-item test-check-fail",
            text: checkText
          });
        });

        const bodyChildren = [
          createEl("div", { className: "test-case-top" }, [
            createEl("div", { className: "test-case-title-wrap" }, [
              badge,
              createEl("span", { className: "test-case-name", text: c.name })
            ]),
            createEl("span", {
              className: "test-case-meta",
              text: `${c.checks.length} 項斷言・${formatMs(c.durationMs)}`
            })
          ])
        ];

        if (!c.passed && c.errorMessage) {
          bodyChildren.push(
            createEl("div", {
              className: "test-error-box",
              text: `失敗原因：${c.errorMessage}`
            })
          );
        }

        if (checksSummary.length > 0) {
          bodyChildren.push(createEl("ul", { className: "test-checks-list" }, checksSummary));
        }

        return createEl(
          "article",
          {
            className: c.passed ? "test-case-row test-case-pass" : "test-case-row test-case-fail"
          },
          bodyChildren
        );
      });

      const suiteBadge = createEl("span", {
        className: suite.failed === 0 ? "badge badge-test-pass" : "badge badge-test-fail",
        text: `${suite.passed} / ${suite.total} PASS`
      });

      const suiteCard = createEl("section", { className: "card test-suite-card" }, [
        createEl("div", { className: "test-suite-head" }, [
          createEl("h3", { className: "test-suite-title", text: suite.name }),
          createEl("div", { className: "test-suite-stats" }, [
            suiteBadge,
            createEl("span", { className: "muted-text", text: formatMs(suite.durationMs) })
          ])
        ]),
        createEl("div", { className: "test-case-list" }, caseNodes)
      ]);

      suiteCards.push(suiteCard);
    }

    dom.suitesContainer.replaceChildren(...suiteCards);

    if (dom.emptyFilterHint) {
      if (visibleCaseCount === 0) {
        dom.emptyFilterHint.classList.remove("hidden");
        dom.emptyFilterHint.textContent =
          currentFilter === "fail"
            ? "目前沒有失敗的測試案例（全部 100% PASS）。"
            : "目前篩選條件下沒有可顯示的測試案例。";
      } else {
        dom.emptyFilterHint.classList.add("hidden");
      }
    }
  }

  function executeAndRender() {
    latestReport = runAllTests();
    renderSummary(latestReport);
    renderSuites();
  }

  dom.filterButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      currentFilter = btn.dataset.filter || "all";
      dom.filterButtons.forEach((b) => b.classList.toggle("active", b === btn));
      renderSuites();
    });
  });

  if (dom.rerunBtn) {
    dom.rerunBtn.addEventListener("click", executeAndRender);
  }

  // 頁面載入即自動執行全部測試
  executeAndRender();
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initTestRunnerUI);
  } else {
    initTestRunnerUI();
  }
}
