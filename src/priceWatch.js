// 全站共用的行情名单。币安现货用 USDT 交易对；按加密货币 / 美股代币 / 贵金属分类展示。
export const WATCH_LIMIT = 20;

export const PRICE_CATEGORIES = [
  { id: "crypto", label: "加密货币" },
  { id: "stocks", label: "美股" },
  { id: "metals", label: "贵金属" },
];

export const DEFAULT_WATCH_BY_CATEGORY = {
  crypto: ["BTCUSDT", "ETHUSDT", "BNBUSDT", "SOLUSDT", "XRPUSDT", "DOGEUSDT"],
  stocks: ["NVDABUSDT", "TSLABUSDT", "AAPLBUSDT", "MSFTBUSDT", "GOOGLBUSDT", "AMZNBUSDT", "METABUSDT", "SPYBUSDT"],
  metals: ["XAUTUSDT", "PAXGUSDT"],
};

// 兼容旧代码：没有分类时退回加密货币默认名单。
export const DEFAULT_WATCH = DEFAULT_WATCH_BY_CATEGORY.crypto;

const CRYPTO_NAMES = {
  BTC: "比特币",
  ETH: "以太坊",
  BNB: "BNB",
  SOL: "Solana",
  XRP: "瑞波币",
  DOGE: "狗狗币",
  ADA: "艾达币",
  TRX: "波场",
  DOT: "波卡",
  AVAX: "Avalanche",
  LINK: "Chainlink",
  LTC: "莱特币",
  BCH: "比特币现金",
  TON: "Toncoin",
  SHIB: "柴犬币",
  UNI: "Uniswap",
  ATOM: "Cosmos",
  ETC: "以太经典",
  FIL: "Filecoin",
  NEAR: "NEAR",
  APT: "Aptos",
  ARB: "Arbitrum",
  OP: "Optimism",
  SUI: "Sui",
  PEPE: "PEPE",
  WLD: "Worldcoin",
  INJ: "Injective",
  POL: "Polygon",
  MATIC: "Polygon",
};

const METAL_NAMES = {
  XAUT: "黄金（Tether）",
  PAXG: "黄金（Paxos）",
};

const STOCK_NAMES = {
  NVDAB: "英伟达",
  TSLAB: "特斯拉",
  AAPLB: "苹果",
  MSFTB: "微软",
  GOOGLB: "谷歌",
  AMZNB: "亚马逊",
  METAB: "Meta",
  AMDB: "AMD",
  SPYB: "标普500 ETF",
  QQQB: "纳指100 ETF",
  PLTRB: "Palantir",
  NFLXB: "奈飞",
  COINB: "Coinbase",
  MSTRB: "MicroStrategy",
  IBMB: "IBM",
  INTCB: "英特尔",
  BABAB: "阿里巴巴",
  PDDB: "拼多多",
  TSMB: "台积电",
  HOODB: "Robinhood",
  AVGOB: "博通",
  ORCLB: "甲骨文",
  DELLB: "戴尔",
  PYPLB: "PayPal",
  GMEB: "GameStop",
  CRCLB: "Circle",
  SNDKB: "SanDisk",
  SOXLB: "半导体牛市 ETF",
  TQQQB: "三倍做多纳指",
  SQQQB: "三倍做空纳指",
  TENCENTB: "腾讯",
};

// 本身以 B 结尾的加密货币，不能当成美股代币。
const CRYPTO_BASES_ENDING_B = new Set(["SHIB", "ARB", ...Object.keys(CRYPTO_NAMES).filter((base) => base.endsWith("B"))]);

export function isPriceCategory(value) {
  return PRICE_CATEGORIES.some((item) => item.id === value);
}

export function baseAsset(symbol) {
  return String(symbol || "").endsWith("USDT") ? String(symbol).slice(0, -4) : String(symbol || "");
}

export function classifyBase(base) {
  const normalized = String(base || "").trim().toUpperCase();
  if (METAL_NAMES[normalized]) return "metals";
  if (STOCK_NAMES[normalized]) return "stocks";
  if (
    normalized.length >= 4
    && normalized.endsWith("B")
    && !CRYPTO_BASES_ENDING_B.has(normalized)
    && !CRYPTO_NAMES[normalized]
  ) {
    return "stocks";
  }
  return "crypto";
}

export function classifySymbol(symbol) {
  return classifyBase(baseAsset(symbol));
}

export function stockDisplayName(base) {
  if (STOCK_NAMES[base]) return STOCK_NAMES[base];
  if (base.endsWith("B") && base.length > 1) return base.slice(0, -1);
  return base;
}

export function describeSymbol(symbol) {
  const normalized = String(symbol || "").trim().toUpperCase();
  const base = baseAsset(normalized);
  const category = classifyBase(base);
  let name = base;
  if (category === "metals") name = METAL_NAMES[base] || base;
  else if (category === "stocks") name = stockDisplayName(base);
  else name = CRYPTO_NAMES[base] || base;
  return {
    symbol: normalized,
    okx: `${base}-USDT`,
    base,
    name,
    category,
  };
}

function watchError(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

export function defaultWatchFor(category) {
  if (!isPriceCategory(category)) throw watchError("没有这个行情分类");
  return [...DEFAULT_WATCH_BY_CATEGORY[category]];
}

export function defaultWatchAll() {
  return PRICE_CATEGORIES.flatMap((item) => defaultWatchFor(item.id));
}

// allowed 是币安正在交易的 USDT 现货。顺序按管理员提交的来，重复的只留第一次。
export function normalizeWatchlist(symbols, allowed, category = "crypto") {
  if (!isPriceCategory(category)) throw watchError("没有这个行情分类");
  if (!Array.isArray(symbols) || symbols.length < 1) throw watchError("至少选择 1 个品种");
  const seen = new Set();
  const next = [];
  for (const raw of symbols) {
    const symbol = String(raw || "").trim().toUpperCase();
    if (!symbol || seen.has(symbol)) continue;
    if (!/^[A-Z0-9]{2,20}USDT$/.test(symbol) || !allowed.has(symbol)) throw watchError(`没有这个现货：${symbol || "空"}`);
    if (classifySymbol(symbol) !== category) throw watchError(`${symbol} 不属于${PRICE_CATEGORIES.find((item) => item.id === category).label}`);
    seen.add(symbol);
    next.push(symbol);
  }
  if (!next.length) throw watchError("至少选择 1 个品种");
  if (next.length > WATCH_LIMIT) throw watchError(`最多选择 ${WATCH_LIMIT} 个品种`);
  return next;
}

// 只要仍在交易的 USDT 现货。杠杆或已下架的不给选。
export function spotUsdtSymbols(info) {
  const rows = Array.isArray(info?.symbols) ? info.symbols : [];
  return rows
    .filter((row) => row?.status === "TRADING" && row?.quoteAsset === "USDT" && row?.isSpotTradingAllowed !== false)
    .map((row) => {
      const described = describeSymbol(row.symbol);
      return {
        symbol: described.symbol,
        base: described.base,
        name: described.name,
        category: described.category,
      };
    })
    .sort((left, right) => left.symbol.localeCompare(right.symbol));
}

let catalog = null;
let catalogAt = 0;
const CATALOG_MS = 60 * 60 * 1000;

export function resetSpotCatalog() {
  catalog = null;
  catalogAt = 0;
}

export async function loadSpotCatalog(fetchImpl = fetch, now = Date.now()) {
  if (catalog && now - catalogAt < CATALOG_MS) return catalog;
  const response = await fetchImpl("https://data-api.binance.vision/api/v3/exchangeInfo", {
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error("暂时读不到币安的币种列表");
  const parsed = spotUsdtSymbols(await response.json());
  if (!parsed.length) throw new Error("暂时读不到币安的币种列表");
  catalog = parsed;
  catalogAt = now;
  return catalog;
}
