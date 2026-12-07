// 全站共用的行情名单。币安现货用 USDT 交易对，常见币有中文名，其余显示代号。
export const WATCH_LIMIT = 20;

export const DEFAULT_WATCH = ["BTCUSDT", "ETHUSDT", "BNBUSDT", "SOLUSDT", "XRPUSDT", "DOGEUSDT"];

const NAMES = {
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

export function baseAsset(symbol) {
  return String(symbol || "").endsWith("USDT") ? String(symbol).slice(0, -4) : String(symbol || "");
}

export function describeSymbol(symbol) {
  const normalized = String(symbol || "").trim().toUpperCase();
  const base = baseAsset(normalized);
  return {
    symbol: normalized,
    okx: `${base}-USDT`,
    base,
    name: NAMES[base] || base,
  };
}

function watchError(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

// allowed 是币安正在交易的 USDT 现货。顺序按管理员提交的来，重复的只留第一次。
export function normalizeWatchlist(symbols, allowed) {
  if (!Array.isArray(symbols) || symbols.length < 1) throw watchError("至少选择 1 个币种");
  const seen = new Set();
  const next = [];
  for (const raw of symbols) {
    const symbol = String(raw || "").trim().toUpperCase();
    if (!symbol || seen.has(symbol)) continue;
    if (!/^[A-Z0-9]{2,20}USDT$/.test(symbol) || !allowed.has(symbol)) throw watchError(`没有这个现货：${symbol || "空"}`);
    seen.add(symbol);
    next.push(symbol);
  }
  if (!next.length) throw watchError("至少选择 1 个币种");
  if (next.length > WATCH_LIMIT) throw watchError(`最多选择 ${WATCH_LIMIT} 个币种`);
  return next;
}

// 只要仍在交易的 USDT 现货。杠杆或已下架的不给选。
export function spotUsdtSymbols(info) {
  const rows = Array.isArray(info?.symbols) ? info.symbols : [];
  return rows
    .filter((row) => row?.status === "TRADING" && row?.quoteAsset === "USDT" && row?.isSpotTradingAllowed !== false)
    .map((row) => {
      const described = describeSymbol(row.symbol);
      return { symbol: described.symbol, base: described.base, name: described.name };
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
