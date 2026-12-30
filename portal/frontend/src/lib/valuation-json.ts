// Detection, labels and number formatting for the value-investing data files
// (inputs_*, validation_*, dcf_*, dcf_output_*, ri_*, ri_output_*, ledger_*)
// that the valuation skills write. Pure functions only; the React view lives in
// components/library/ValuationView.tsx. Anything this file does not recognise
// still renders through the generic fallback there, so a new field never hides.

export type ValuationKind =
  | "inputs"
  | "validation"
  | "dcf"
  | "dcf_output"
  | "ri_input"
  | "ri_output"
  | "ledger"
  | "ledger_input";

export type Obj = Record<string, unknown>;

export function isObj(v: unknown): v is Obj {
  return v != null && typeof v === "object" && !Array.isArray(v);
}
export function isNum(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}
function has(o: Obj, ...keys: string[]): boolean {
  return keys.every((k) => k in o);
}

/** A residual-income engine result (the object ri_engine prints). */
export function isRiEngine(v: unknown): boolean {
  return isObj(v) && "value_per_share" in v && ("fade_ladder" in v || "split" in v) && isObj(v.inputs);
}

/** Recognise one of the skill's data files from its shape (filename is only a tie-breaker). */
export function detectValuation(data: unknown, name = ""): ValuationKind | null {
  if (!isObj(data)) return null;
  const n = name.toLowerCase();
  if (Array.isArray(data.checks) && has(data, "summary", "status")) return "validation";
  if (isObj(data.meta) && "statements" in data && ("provenance" in data || "shares" in data)) return "inputs";
  if (isObj(data.data_gate) && Array.isArray(data.scenarios)) return "dcf_output";
  if (Array.isArray(data.scenarios) && "owner_earnings" in data && "treasury" in data) return "dcf";
  if (isObj(data.scores) && ("valuation_hooks" in data || "me1" in data)) return "ledger";
  if (isObj(data.annual) && Array.isArray(data.years) && ("alignment" in data || "candor" in data || "buybacks" in data)) return "ledger_input";
  if (isRiEngine(data) || isRiEngine(data.ri_output) || Object.values(data).some(isRiEngine)) return "ri_output";
  if (has(data, "bvps", "roe", "payout") && "fade_years" in data) return "ri_input";
  // Weak shapes: fall back on the filename prefix.
  if (/^ri_output|ri_output_/.test(n) && ("fair_value" in data || "value_per_share" in data)) return "ri_output";
  return null;
}

export const KIND_LABEL: Record<ValuationKind, { en: string; zh: string }> = {
  inputs: { en: "Data inputs", zh: "数据输入" },
  validation: { en: "Validation report", zh: "数据校验" },
  dcf: { en: "DCF assumptions", zh: "DCF 假设" },
  dcf_output: { en: "DCF valuation", zh: "DCF 估值结果" },
  ri_input: { en: "Residual-income assumptions", zh: "剩余收益假设" },
  ri_output: { en: "Residual-income valuation", zh: "剩余收益估值结果" },
  ledger: { en: "Management ledger", zh: "管理层账本" },
  ledger_input: { en: "Management ledger inputs", zh: "管理层账本输入" },
};

// ---- labels ---------------------------------------------------------------

type L = [string, string];
const LABELS: Record<string, L> = {
  // common
  ticker: ["Ticker", "代码"], status: ["Status", "状态"], price: ["Price", "股价"], currency: ["Currency", "货币"],
  unit: ["Unit", "单位"], date: ["Date", "日期"], method: ["Method", "方法"], warnings: ["Warnings", "警告"],
  notes: ["Notes", "备注"], note: ["Note", "备注"], source: ["Source", "来源"], sources: ["Sources", "资料来源"],
  basis: ["Basis", "依据"], reason: ["Reason", "理由"], value: ["Value", "数值"], label: ["Label", "项目"],
  amount: ["Amount", "金额"], name: ["Name", "名称"], period: ["Period", "期间"], url: ["Link", "链接"],
  validation: ["Validation file", "校验文件"], cyclical: ["Cyclical", "周期性"], r: ["Discount rate r", "折现率 r"],
  // meta
  meta: ["Company & scope", "公司与范围"], listing: ["Listing", "上市地"], analysis_date: ["Analysis date", "分析日期"],
  fiscal_year_end: ["Fiscal year end", "财年结束"], scope: ["Scope", "范围"], ads_ratio: ["ADS ratio", "ADS 比率"],
  is_depositary: ["Depositary receipt", "存托凭证"], compounder_candidate: ["Compounder candidate", "复利股候选"],
  accounting_standard: ["Accounting standard", "会计准则"], moat_score: ["Moat score", "护城河得分"],
  moat_score_files_only: ["Moat score (files only)", "护城河得分（仅文件）"], moat_trend: ["Moat trend", "护城河趋势"],
  moat_scored_on: ["Moat scored on", "护城河评分日"], moat_evidence_cutoff: ["Moat evidence cutoff", "护城河证据截止"],
  eq_score: ["Earnings-quality score", "盈利质量得分"], eq_gate_fired: ["EQ gate fired", "盈利质量闸门触发"],
  cash_flow_currency: ["Cash-flow currency", "现金流货币"], moat: ["Moat", "护城河"],
  // sources
  id: ["ID", "编号"], tier: ["Tier", "层级"], annual: ["Annual", "年度"], doc: ["Document", "文件"], retrieved: ["Retrieved", "获取日期"],
  // shares
  shares: ["Share count", "股本"], classes: ["Share classes", "股份类别"], count: ["Count", "数量"],
  period_end_count: ["Period-end count", "期末股数"], period_end_date: ["Period-end date", "期末日期"],
  dilutive: ["Dilutive shares", "稀释股份"], valuation_count: ["Valuation share count", "估值股数"],
  weighted_avg_basic: ["Weighted average (basic)", "加权平均股数"], senior_instrument: ["Senior instrument", "优先工具"],
  classification: ["Classification", "分类"], distribution: ["Distribution", "分配"], ni_attributable: ["NI attributable", "归母净利润"],
  eps_basic: ["EPS (basic)", "基本每股收益"], eps_dp: ["EPS decimals", "EPS 小数位"], eps_period: ["EPS period", "EPS 期间"],
  bvps: ["Book value / share", "每股净资产"], equity_attributable: ["Equity attributable", "归母权益"], dps: ["Dividend / share", "每股股息"],
  dividends_declared: ["Dividends declared", "已宣派股息"], published_market_caps: ["Published market caps", "公开市值"],
  struck_at_price: ["Struck at price", "对应股价"], struck_on: ["Struck on", "对应日期"],
  // price
  p1_timestamp: ["Quote timestamp", "报价时间戳"], on_file: ["Prices on file", "存档价格"], week52_low: ["52w low", "52周低"],
  week52_high: ["52w high", "52周高"],
  // treasury
  treasury: ["Cash & debt", "现金与债务"], as_of: ["As of", "截至"], cash: ["Cash", "现金"],
  short_term_investments: ["Short-term investments", "短期投资"], term_deposits: ["Term deposits", "定期存款"],
  other_liquid: ["Other liquid", "其他流动资产"], restricted_cash: ["Restricted cash", "受限现金"], debt: ["Debt", "债务"],
  issuer_liquidity: ["Issuer-reported liquidity", "公司披露流动性"], reconciling_items: ["Reconciling items", "调节项"],
  gross_cash_like: ["Gross cash-like", "类现金合计"], total_debt: ["Total debt", "债务合计"], subsequent_events: ["Subsequent events", "期后事项"],
  net_cash: ["Net cash", "净现金"], net_debt: ["Net debt", "净债务"], net_debt_used: ["Net debt used", "采用的净债务"],
  // statements
  statements: ["Financial statements", "财务报表"], years: ["Years", "年度"], fy: ["Fiscal year", "财年"], period_end: ["Period end", "期末"],
  revenue: ["Revenue", "营业收入"], op_profit: ["Operating profit", "营业利润"], pretax: ["Pre-tax profit", "税前利润"], tax: ["Tax", "所得税"],
  ni: ["Net income", "净利润"], non_operating: ["Non-operating", "非经营项目"], core_op_profit: ["Core operating profit", "核心营业利润"],
  core_op_margin: ["Core operating margin", "核心营业利润率"], non_operating_lines: ["Non-operating lines", "非经营明细"],
  break_note: ["Break note", "口径说明"], ocf: ["Operating cash flow", "经营现金流"], capex: ["Capex", "资本开支"], da: ["D&A", "折旧摊销"],
  fcf: ["Free cash flow", "自由现金流"], ytd: ["Year to date", "本年至今"], ytd_prior: ["Prior year to date", "上年同期"], months: ["Months", "月数"],
  // owner earnings
  owner_earnings: ["Owner earnings", "所有者收益"], components: ["Components", "构成"], tax_rate: ["Tax rate", "税率"],
  maintenance_capex: ["Maintenance capex", "维持性资本开支"], wc_adjustment: ["Working-capital adj.", "营运资本调整"],
  mid_cycle_margin: ["Mid-cycle margin", "周期中枢利润率"], non_operating_note: ["Non-operating note", "非经营说明"],
  maintenance_capex_basis: ["Maintenance capex basis", "维持性资本开支依据"], tax_rate_basis: ["Tax rate basis", "税率依据"],
  adjustments: ["Adjustments", "调整"], reported_basis_ttm_note: ["TTM note", "TTM 说明"], legacy_owner_earnings: ["Legacy owner earnings", "旧法所有者收益"],
  owner_earnings_alternative: ["Alternative owner earnings", "备选所有者收益"],
  // fx, stakes
  fx: ["FX rates", "汇率"], from: ["From", "从"], to: ["To", "至"], rate: ["Rate", "汇率"], stakes: ["Listed stakes", "上市持股"],
  provenance: ["Provenance (source quotes)", "数据出处（原文引用）"], page: ["Page", "页码"], quote: ["Quote", "原文"],
  verified: ["Verified read", "复核读数"], value_read: ["Value read", "读数"], quote_scale: ["Quote scale", "引用比例"], quoted_values: ["Quoted values", "引用数值"],
  // validation
  stage: ["Stage", "阶段"], summary: ["Summary", "汇总"], consequences: ["Consequences", "后果"], verdict: ["Verdict", "结论"],
  conviction_cap: ["Conviction cap", "信心上限"], margin_of_safety_add_pts: ["Extra margin of safety (pts)", "额外安全边际（点）"],
  conflicts: ["Conflicts", "冲突"], gaps: ["Gaps", "缺口"], derived: ["Derived figures", "推导数据"], checks: ["Checks", "检查项"],
  affects: ["Affects", "影响"], detail: ["Detail", "详情"], inputs_file: ["Inputs file", "输入文件"], inputs_sha256: ["Inputs SHA-256", "输入文件哈希"],
  price_in_reporting_currency: ["Price in reporting currency", "报告货币股价"], price_currency: ["Price currency", "股价货币"],
  reporting_currency: ["Reporting currency", "报告货币"], ordinary_share_count: ["Ordinary shares", "普通股数"],
  usable_history: ["Usable history", "可用历史"], windows: ["Matched windows", "对齐窗口"], ttm: ["TTM", "近十二个月"],
  ocf_to_ni: ["OCF / NI", "经营现金流 / 净利润"], roic: ["ROIC", "投入资本回报率"], window: ["Window", "窗口"],
  tax_rate_used: ["Tax rate used", "采用税率"], average: ["Average", "平均"], incremental: ["Incremental", "增量"],
  organic_average: ["Organic average", "内生平均"], organic_incremental: ["Organic incremental", "内生增量"], compounder: ["Compounder", "复利股"],
  // dcf
  reinvestment: ["Reinvestment", "再投资"], ronic: ["RONIC", "新增资本回报率"], terminal_ronic: ["Terminal RONIC", "永续期 RONIC"],
  terminal_ronic_cap: ["Terminal RONIC cap", "永续期 RONIC 上限"], bridge: ["Bridge to equity", "企业价值到股权价值"],
  diluted_shares: ["Diluted shares", "稀释股数"], risk: ["Risk inputs", "风险输入"], op_profit_declines: ["Op-profit declines", "营业利润下滑次数"],
  operating_loss_year: ["Operating loss year", "经营亏损年份"], net_debt_ebitda: ["Net debt / EBITDA", "净债务 / EBITDA"],
  epv: ["Earnings power value", "盈利能力价值"], after_tax_operating_earnings: ["After-tax operating earnings", "税后经营利润"],
  excess_cash: ["Excess cash", "超额现金"], scenarios: ["Scenarios", "情景"], g1: ["Growth yrs 1–5", "增长 1–5 年"],
  g2: ["Growth yrs 6–10", "增长 6–10 年"], tg: ["Terminal growth", "永续增长"], p: ["Probability", "概率"],
  oe_factor: ["OE factor", "收益系数"], oe_factor_reason: ["OE factor reason", "收益系数理由"], discount_rate: ["Discount rate", "折现率"],
  discount_rate_reason: ["Discount rate reason", "折现率理由"], discount_rate_basis: ["Discount rate basis", "折现率依据"],
  terminal_growth_cap: ["Terminal growth cap", "永续增长上限"], data_gate: ["Data gate", "数据闸门"], file: ["File", "文件"],
  measured_roic: ["Measured ROIC", "实测 ROIC"], not_validated: ["Not validated", "未校验"], price_per_share: ["Price per share", "每股股价"],
  rate_build: ["Discount-rate build", "折现率构建"], currency_base: ["Currency base rate", "货币基准利率"],
  variability: ["Variability", "波动性"], leverage: ["Leverage", "杠杆"], total_pts: ["Total risk points", "风险点合计"],
  industry_beta_check: ["Industry beta check", "行业贝塔检查"], value_per_share: ["Value per share", "每股价值"],
  mos_pct: ["Margin of safety", "安全边际"], terminal_value_share_pct: ["Terminal share of value", "永续价值占比"],
  per_share_bridge: ["Per-share bridge", "每股价值拆解"], operations_years_1_10: ["Years 1–10", "第1–10年"], terminal: ["Terminal", "永续期"],
  other: ["Other", "其他"], weighted_iv: ["Probability-weighted value", "概率加权价值"], weighted_mos_pct: ["Weighted MoS", "加权安全边际"],
  zero_growth_oe_value: ["Zero-growth value", "零增长价值"], epv_per_share: ["EPV per share", "每股盈利能力价值"],
  fair_value: ["Fair value", "公允价值"], fair_value_basis: ["Fair value basis", "公允价值依据"], fair_value_mos_pct: ["Margin of safety", "安全边际"],
  reverse_dcf: ["Reverse DCF", "反向 DCF"], implied_g1_pct: ["Implied growth yrs 1–5", "隐含增长 1–5 年"],
  implied_g2_pct: ["Implied growth yrs 6–10", "隐含增长 6–10 年"], g2_floored: ["g2 floored", "g2 触底"], held_fixed: ["Held fixed", "固定参数"],
  implied_return_pct: ["Implied return", "隐含回报率"], legacy_method_base: ["Legacy method (Base)", "旧方法（基准）"],
  sensitivity_base: ["Sensitivity (Base)", "敏感性（基准情景）"], scenarios_R1: ["Scenarios (R1)", "情景（R1）"], growth_R1: ["Growth (R1)", "增长（R1）"],
  mechanical_note: ["Mechanical note", "机械说明"], price_note: ["Price note", "股价说明"], price_date: ["Price date", "股价日期"],
  bridge_note: ["Bridge note", "拆解说明"], total: ["Total", "合计"], items: ["Items", "项目"],
  // RI
  roe: ["ROE", "净资产收益率"], payout: ["Payout", "派息率"], fade_years: ["Fade years", "衰减年数"],
  terminal_roe: ["Terminal ROE", "永续 ROE"], terminal_roe_spread: ["Terminal ROE spread", "永续 ROE 溢差"], terminal_growth: ["Terminal growth", "永续增长"],
  ladder: ["Ladder rungs", "阶梯档位"], split: ["Value split", "价值构成"], book: ["Book value", "账面价值"],
  fade_period_residual_income: ["Fade-period residual income", "衰减期剩余收益"], terminal_share_pct: ["Terminal share", "永续占比"],
  implied_pb: ["Implied P/B", "隐含市净率"], justified_pb: ["Justified P/B", "合理市净率"], sustainable_growth: ["Sustainable growth", "可持续增长"],
  r_minus_g: ["r − g", "r − g"], multiple: ["Multiple", "倍数"], fade_ladder: ["Fade ladder", "衰减阶梯"], vs_house_pct: ["vs house rung", "相对基准档"],
  fade_ladder_spread_pct: ["Ladder spread", "阶梯离散度"], data_status: ["Data status", "数据状态"], required_mos_pct: ["Required MoS", "要求安全边际"],
  required_mos_basis: ["Required MoS basis", "要求安全边际依据"], implied_return_basis: ["Implied return basis", "隐含回报依据"],
  reverse: ["Reverse", "反推"], cross_checks: ["Cross-checks", "交叉检验"], step_table: ["Step table (what moved the value)", "价值变动步骤表"],
  step: ["Step", "步骤"], delta: ["Change", "变动"], fv_ex_method_uplift: ["FV excluding method uplift", "剔除方法上调的公允价值"],
  entry: ["Entry levels", "买入价位"], rung_basis: ["Rung basis", "档位依据"], ri_output: ["Engine output", "引擎输出"],
  base: ["Base", "基准"], bear: ["Bear", "悲观"], bull: ["Bull", "乐观"], inputs: ["Inputs", "输入"],
  // ledger
  mode: ["Mode", "模式"], mode_triggers: ["Mode triggers", "模式触发"], legacy_record: ["Legacy record", "旧记录"],
  cip_aging: ["CIP aging", "在建工程账龄"], scores: ["Dimension scores", "维度得分"], composite_25: ["Composite (of 25)", "综合分（满分25）"],
  runnable_dims: ["Runnable dimensions", "可运行维度"], dimension_notes: ["Dimension notes", "维度说明"], valuation_hooks: ["Valuation hooks", "估值钩子"],
  data_gaps: ["Data gaps", "数据缺口"], D1_allocation: ["D1 Capital allocation", "D1 资本配置"], D2_execution: ["D2 Execution", "D2 执行力"],
  D3_alignment: ["D3 Alignment", "D3 利益一致"], D4_candor: ["D4 Candor", "D4 坦诚"], D5_adaptability: ["D5 Adaptability", "D5 适应力"],
  cpi_5y: ["CPI (5y)", "通胀（5年）"], ebit_norm: ["Normalised EBIT", "常态化 EBIT"], equity_total: ["Total equity", "总权益"],
  leases: ["Leases", "租赁负债"], cash_like: ["Cash-like", "类现金"], nonop_stakes: ["Non-operating stakes", "非经营性持股"],
  goodwill: ["Goodwill", "商誉"], net_ppe: ["Net PP&E", "固定资产净值"], cip: ["CIP", "在建工程"], cip_transfers: ["CIP transfers", "在建工程转固"],
  cip_impairments: ["CIP impairments", "在建工程减值"], acq_intangible_amort: ["Acquired intangible amort.", "收购无形资产摊销"],
  accum_depr: ["Accumulated depreciation", "累计折旧"], depr_ppe: ["PP&E depreciation", "固定资产折旧"], eps_norm: ["Normalised EPS", "常态化 EPS"],
  nwc: ["Net working capital", "净营运资本"], net_acquisitions: ["Net acquisitions", "净收购"], avg_price: ["Average price", "平均股价"],
  buybacks: ["Buybacks", "回购"], alignment: ["Alignment", "利益一致"], candor: ["Candor", "坦诚"], adaptability: ["Adaptability", "适应力"],
  targets: ["Targets", "目标"], buybacks_note: ["Buybacks note", "回购说明"],
  // statement roll-forward lines
  equity_begin: ["Equity, start", "期初权益"], equity_end: ["Equity, end", "期末权益"], dividends: ["Dividends", "股息"],
  issuance: ["Share issuance", "股份发行"], oci_and_other: ["OCI and other", "其他综合收益及其他"], icf: ["Investing cash flow", "投资现金流"],
  cff: ["Financing cash flow", "筹资现金流"], fx_effect: ["FX effect", "汇率影响"], cash_begin: ["Cash, start", "期初现金"],
  cash_end: ["Cash, end", "期末现金"], invested_capital: ["Invested capital", "投入资本"],
  invested_capital_organic: ["Invested capital (organic)", "投入资本（内生）"], net_cash_end: ["Net cash, end", "期末净现金"],
  shares_end: ["Shares, end", "期末股数"], other_income_and_gains: ["Other income and gains", "其他收入及收益"],
  share_of_profits_of_associates: ["Share of associates' profit", "应占联营公司利润"],
  changes_in_fair_value_of_financial_instruments: ["Fair-value changes on financial instruments", "金融工具公允价值变动"],
  probability_weighted: ["Probability-weighted", "概率加权"], fx_hkd_cny: ["FX HKD→CNY", "港元兑人民币"],
  implied_cost_of_equity_pct: ["Implied cost of equity", "隐含股权成本"], implied_roe_at_price_pct: ["ROE implied by price", "股价隐含 ROE"],
  most_generous: ["Most generous case", "最乐观情形"], rate_checks: ["Rate checks", "折现率检验"], ddm_two_stage: ["Two-stage DDM", "两阶段股利折现"],
  justified_pb_value: ["Justified P/B value", "合理市净率估值"], aggressive: ["Aggressive entry", "激进买入价"], R_pct: ["Required MoS", "要求安全边际"],
  value_cny: ["Value", "价值"], value_hkd: ["Value", "价值"], cny: ["CNY", "人民币"], hkd: ["HKD", "港元"], usd: ["USD", "美元"],
};

function humanize(k: string): string {
  const s = k.replace(/_pct\b/g, " %").replace(/_/g, " ").replace(/\s+/g, " ").trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Display label for a raw field name in the chosen language. */
export function fieldLabel(key: string, lang: "en" | "zh"): string {
  const hit = LABELS[key];
  if (hit) {
    const label = lang === "zh" ? hit[1] : hit[0];
    const cur = /_(hkd|cny|usd|eur|chf|gbp|jpy|inr)$/i.exec(key);
    return cur && !/^(cny|hkd|usd)$/.test(key) ? `${label} (${cur[1].toUpperCase()})` : label;
  }
  // fair_value_hkd → "Fair value (HKD)"; entry_hkd → "Entry (HKD)".
  const cur = /^(.*)_(hkd|cny|usd|eur|chf|gbp|jpy|inr)$/i.exec(key);
  if (cur) return `${fieldLabel(cur[1], lang)} (${cur[2].toUpperCase()})`;
  if (/^D\d+(\.|$)/.test(key)) return key; // check ids such as D3.eps stay as they are
  return humanize(key);
}
export function hasLabel(key: string): boolean {
  return key in LABELS;
}

// ---- number formatting ----------------------------------------------------

const RATE_KEYS = new Set([
  "r", "roe", "payout", "g1", "g2", "tg", "p", "discount_rate", "terminal_growth", "terminal_growth_cap", "tax_rate",
  "tax_rate_used", "ronic", "terminal_ronic", "terminal_ronic_cap", "terminal_roe", "terminal_roe_spread",
  "sustainable_growth", "r_minus_g", "currency_base", "average", "incremental", "organic_average", "organic_incremental",
  "mid_cycle_margin", "core_op_margin", "cpi_5y", "inc_roic_5y", "inc_roic_3y", "inc_roic_5y_ex_goodwill", "rore_5y",
]);

/** How a number under this key should read: already a percent, a fraction to show as %, a multiple, or plain. */
export function numberKind(key: string, v: number): "pct" | "frac" | "mult" | "plain" {
  const k = key.toLowerCase();
  if (/_pct(_|$)/.test(k) || k.endsWith("pct")) return Math.abs(v) <= 1 && /pct_(of|revenue)/.test(k) ? "frac" : "pct";
  if (k === "oe_factor") return "mult";
  if (RATE_KEYS.has(key) && Math.abs(v) < 1.5) return "frac";
  if (/(margin|_rate|growth|yield)$/.test(k) && Math.abs(v) < 1.5 && !Number.isInteger(v)) return "frac";
  if (/(_multiple|^multiple|_pb$|^implied_pb)/.test(k)) return "mult";
  return "plain";
}

export function fmtPlain(v: number, maxFrac?: number): string {
  const a = Math.abs(v);
  const digits = maxFrac ?? (a >= 1000 ? 1 : a >= 100 ? 2 : a >= 1 ? 2 : a === 0 ? 0 : 4);
  return v.toLocaleString("en-US", { maximumFractionDigits: digits });
}

export function fmtNumber(key: string, v: number): string {
  switch (numberKind(key, v)) {
    case "pct":
      return `${fmtPlain(v, 2)}%`;
    case "frac":
      return `${fmtPlain(v * 100, 2)}%`;
    case "mult":
      return `${fmtPlain(v, 2)}×`;
    default:
      return fmtPlain(v);
  }
}

/** Short text for any scalar under a key. */
export function fmtScalar(key: string, v: unknown): string {
  if (v == null) return "—";
  if (typeof v === "boolean") return v ? "yes" : "no";
  if (isNum(v)) return fmtNumber(key, v);
  return String(v);
}

// ---- related files --------------------------------------------------------

/** Pull the ticker and date out of names like `dcf_output_1378_2026-12-29` or `report_HONA_2026-12-24.md`. */
export function tickerDateOf(name: string): { ticker: string; date: string } | null {
  const m = /_([A-Za-z0-9.\-]+?)_(\d{4}-\d{2}-\d{2})/.exec(name);
  return m ? { ticker: m[1].toUpperCase(), date: m[2] } : null;
}

/** Short type tag for a data file name: inputs, validation, dcf_output … */
export function fileTypeTag(name: string): string {
  const m = /^(.*?)_[A-Za-z0-9.\-]+?_\d{4}-\d{2}-\d{2}(.*?)(\.[a-z]+)?$/i.exec(name);
  if (!m) return name;
  const suffix = m[2].replace(/^_/, "");
  return suffix ? `${m[1]} (${suffix})` : m[1];
}
