// 币安公开 K 线。只给服务端拉，页面不直连交易所。
// 周期与币安现货 klines 文档一致（不含 1s）。
export const KLINE_INTERVALS = [
  { id: "1m", label: "1分" },
  { id: "3m", label: "3分" },
  { id: "5m", label: "5分" },
  { id: "15m", label: "15分" },
  { id: "30m", label: "30分" },
  { id: "1h", label: "1时" },
  { id: "2h", label: "2时" },
  { id: "4h", label: "4时" },
  { id: "6h", label: "6时" },
  { id: "8h", label: "8时" },
  { id: "12h", label: "12时" },
  { id: "1d", label: "1天" },
  { id: "3d", label: "3天" },
  { id: "1w", label: "1周" },
  { id: "1M", label: "1月" },
];

export const DEFAULT_KLINE_PRIMARY = ["15m", "1h", "4h", "1d", "1w"];

const ALLOWED = new Set(KLINE_INTERVALS.map((item) => item.id));

function klineError(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  return error;
}

export function isKlineInterval(value) {
  return ALLOWED.has(String(value || "").trim());
}

export function normalizeKlineQuery(symbol, interval, allowedSymbols) {
  const nextSymbol = String(symbol || "").trim().toUpperCase();
  const nextInterval = String(interval || "15m").trim();
  if (!/^[A-Z0-9]{2,20}USDT$/.test(nextSymbol)) throw klineError("品种无效");
  if (!ALLOWED.has(nextInterval)) throw klineError("周期无效");
  if (allowedSymbols && !allowedSymbols.has(nextSymbol)) throw klineError("这个品种不在当前行情名单里", 404);
  return { symbol: nextSymbol, interval: nextInterval };
}

export function normalizePrimaryIntervals(ids, fallback = DEFAULT_KLINE_PRIMARY) {
  const seen = new Set();
  const next = [];
  for (const id of Array.isArray(ids) ? ids : []) {
    const value = String(id || "").trim();
    if (!ALLOWED.has(value) || seen.has(value)) continue;
    seen.add(value);
    next.push(value);
    if (next.length >= 8) break;
  }
  return next.length ? next : [...fallback];
}

// 币安返回数组：[开盘时间, 开, 高, 低, 收, 成交量, ...]
export function normalizeKlines(rows) {
  if (!Array.isArray(rows)) return [];
  return rows.map((row) => ({
    openTime: Number(row[0]),
    open: Number(row[1]),
    high: Number(row[2]),
    low: Number(row[3]),
    close: Number(row[4]),
    volume: Number(row[5]),
  })).filter((item) => (
    Number.isFinite(item.openTime)
    && Number.isFinite(item.open)
    && Number.isFinite(item.high)
    && Number.isFinite(item.low)
    && Number.isFinite(item.close)
  ));
}

// ECharts candlestick 系列里 data 是 [开, 收, 低, 高]，tooltip 有时会多带下标；提示框一律回查原始蜡烛。
export function candleTooltipFields(candles, dataIndex) {
  const candle = Array.isArray(candles) ? candles[dataIndex] : null;
  if (!candle) return null;
  return {
    openTime: candle.openTime,
    open: candle.open,
    high: candle.high,
    low: candle.low,
    close: candle.close,
    volume: candle.volume,
  };
}

export async function loadBinanceKlines(symbol, interval, { fetchImpl = fetch, limit = 200 } = {}) {
  const params = new URLSearchParams({
    symbol,
    interval,
    limit: String(Math.min(Math.max(Number(limit) || 200, 50), 500)),
  });
  const response = await fetchImpl(`https://data-api.binance.vision/api/v3/klines?${params}`, {
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw klineError("暂时读不到 K 线", 502);
  return normalizeKlines(await response.json());
}

export function normalizeTicker24hr(row) {
  if (!row || typeof row !== "object") return null;
  const price = Number(row.lastPrice);
  const open = Number(row.openPrice);
  const high = Number(row.highPrice);
  const low = Number(row.lowPrice);
  const volume = Number(row.volume);
  const quoteVolume = Number(row.quoteVolume);
  const changePercent = Number(row.priceChangePercent);
  if (!Number.isFinite(price) || price <= 0) return null;
  return {
    price: Math.round(price * 1e8) / 1e8,
    open: Number.isFinite(open) ? open : null,
    high: Number.isFinite(high) ? high : null,
    low: Number.isFinite(low) ? low : null,
    volume: Number.isFinite(volume) ? volume : null,
    quoteVolume: Number.isFinite(quoteVolume) ? quoteVolume : null,
    changePercent: Number.isFinite(changePercent) ? Math.round(changePercent * 100) / 100 : null,
  };
}

export async function loadBinanceTicker24hr(symbol, { fetchImpl = fetch } = {}) {
  const params = new URLSearchParams({ symbol });
  const response = await fetchImpl(`https://data-api.binance.vision/api/v3/ticker/24hr?${params}`, {
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw klineError("暂时读不到行情", 502);
  const ticker = normalizeTicker24hr(await response.json());
  if (!ticker) throw klineError("暂时读不到行情", 502);
  return ticker;
}
