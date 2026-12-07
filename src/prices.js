// 服务器只保留一条交易所行情连接，页面读这里的内存快照。
// 不入库，也不接收任何下单或持仓信息。行情流连不上时，改拉币安的公开报价。
// 显示哪些币由 setWatchlist 决定，默认是六个常见币。
import { DEFAULT_WATCH, defaultWatchAll, describeSymbol } from "./priceWatch.js";

const OKX_URL = "wss://ws.okx.com:8443/ws/v5/public";

let watchlist = DEFAULT_WATCH.map(describeSymbol);
let bySymbol = new Map(watchlist.map((item) => [item.symbol, item]));
let byOkx = new Map(watchlist.map((item) => [item.okx, item]));

let quotes = new Map();
let source = "";
let warning = "";
let updatedAt = 0;
let socket = null;
let mode = "binance";
let staleTimer = null;
let retryTimer = null;
let restTimer = null;
let generation = 0;
let stopped = true;
let Socket = globalThis.WebSocket;
let staleMs = 8000;
let retryMs = 30000;
let restEnabled = true;
let restMs = 5000;

export function binanceUrl() {
  const streams = watchlist.map((item) => `${item.symbol.toLowerCase()}@miniTicker`).join("/");
  return `wss://stream.binance.com:9443/stream?streams=${streams}`;
}

export function okxSubscribeMessage() {
  return JSON.stringify({
    op: "subscribe",
    args: watchlist.map((item) => ({ channel: "tickers", instId: item.okx })),
  });
}

function remember(symbol, price, open, now) {
  if (!bySymbol.has(symbol) || !Number.isFinite(price) || price <= 0 || !Number.isFinite(open) || open <= 0) return false;
  quotes.set(symbol, {
    price: Math.round(price * 1e8) / 1e8,
    changePercent: ((price - open) / open) * 100,
    updatedAt: now,
  });
  updatedAt = now;
  warning = "";
  return true;
}

// 币安合并流的最新价是 c，24 小时开盘价是 o。
export function applyBinanceMessage(payload, now = Date.now()) {
  const data = payload?.data?.e ? payload.data : payload;
  if (data?.e !== "24hrMiniTicker") return false;
  const applied = remember(data.s, Number(data.c), Number(data.o), now);
  if (applied) source = "binance";
  return applied;
}

// OKX 最新价是 last，24 小时开盘价是 open24h。
export function applyOkxMessage(payload, now = Date.now()) {
  const rows = Array.isArray(payload?.data) ? payload.data : [];
  let applied = false;
  for (const row of rows) {
    const meta = byOkx.get(row?.instId);
    if (!meta) continue;
    if (remember(meta.symbol, Number(row.last), Number(row.open24h), now)) applied = true;
  }
  if (applied) source = "okx";
  return applied;
}

// 币安 24 小时行情接口直接给涨跌幅。行情流被网络拦住时用它续上价格。
export function applyBinanceRest(rows, now = Date.now()) {
  if (!Array.isArray(rows)) return false;
  let applied = false;
  for (const row of rows) {
    const price = Number(row?.lastPrice);
    const change = Number(row?.priceChangePercent);
    if (!bySymbol.has(row?.symbol) || !Number.isFinite(price) || price <= 0 || !Number.isFinite(change)) continue;
    quotes.set(row.symbol, {
      price: Math.round(price * 1e8) / 1e8,
      changePercent: change,
      updatedAt: now,
    });
    applied = true;
  }
  if (applied) {
    updatedAt = now;
    source = "binance";
    warning = "";
  }
  return applied;
}

export function priceSnapshot() {
  return {
    source,
    updatedAt,
    warning,
    quotes: watchlist.map((item) => {
      const quote = quotes.get(item.symbol);
      return {
        symbol: item.symbol,
        name: item.name,
        category: item.category || "crypto",
        price: quote ? quote.price : null,
        changePercent: quote ? Math.round(quote.changePercent * 100) / 100 : null,
      };
    }),
  };
}

function clearStale() {
  clearTimeout(staleTimer);
  staleTimer = null;
}

function clearRetry() {
  clearTimeout(retryTimer);
  retryTimer = null;
}

function clearRest() {
  clearInterval(restTimer);
  restTimer = null;
}

function closeSocket() {
  const current = socket;
  socket = null;
  generation += 1;
  clearStale();
  if (!current) return;
  current.onmessage = null;
  current.onerror = null;
  current.onclose = null;
  try { current.close(); } catch { /* 连接可能已经关掉 */ }
}

function armStale(token) {
  clearStale();
  staleTimer = setTimeout(() => {
    if (token !== generation || stopped) return;
    failOver(mode);
  }, staleMs);
}

// 正在用 OKX 时，隔一段时间再试币安，连上后就留在币安。
function scheduleBinanceReturn() {
  if (retryTimer || stopped) return;
  retryTimer = setTimeout(() => {
    retryTimer = null;
    if (!stopped && mode === "okx") connect("binance");
  }, retryMs);
}

async function pollBinanceRest() {
  if (stopped || !restEnabled) return;
  const symbols = encodeURIComponent(JSON.stringify(watchlist.map((item) => item.symbol)));
  try {
    const response = await fetch(`https://data-api.binance.vision/api/v3/ticker/24hr?symbols=${symbols}`, {
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error(String(response.status));
    if (!applyBinanceRest(await response.json())) throw new Error("empty");
  } catch {
    if (source === "binance" || source === "okx") return;
    warning = quotes.size ? "暂时连不上行情，以下是最后一次价格" : "暂时连不上行情";
  }
}

function scheduleRest() {
  if (!restEnabled || restTimer || stopped) return;
  pollBinanceRest();
  restTimer = setInterval(pollBinanceRest, restMs);
}

function failOver(from) {
  closeSocket();
  if (stopped) return;
  if (from === "binance") {
    if (quotes.size) warning = "币安行情中断，已改用 OKX";
    connect("okx");
    return;
  }
  warning = quotes.size ? "暂时连不上行情，以下是最后一次价格" : "暂时连不上行情";
  scheduleBinanceReturn();
  scheduleRest();
}

function connect(target) {
  closeSocket();
  if (stopped) return;
  mode = target;
  const token = generation;
  const ws = new Socket(target === "binance" ? binanceUrl() : OKX_URL);
  socket = ws;
  armStale(token);
  ws.onopen = () => {
    if (token !== generation) return;
    if (target === "okx") {
      try { ws.send(okxSubscribeMessage()); } catch { /* 发送失败会由关闭或超时接管 */ }
    }
  };
  ws.onmessage = (event) => {
    if (token !== generation) return;
    if (event?.data === "ping") {
      try { ws.send("pong"); } catch { /* 忽略 */ }
      return;
    }
    let payload;
    try { payload = JSON.parse(event.data); } catch { return; }
    const applied = target === "binance" ? applyBinanceMessage(payload) : applyOkxMessage(payload);
    if (!applied) return;
    armStale(token);
    clearRest();
    if (target === "binance") clearRetry();
    else scheduleBinanceReturn();
  };
  ws.onerror = () => {};
  ws.onclose = () => {
    if (token !== generation || stopped) return;
    failOver(target);
  };
}

export function setWatchlist(symbols) {
  watchlist = symbols.map((symbol) => describeSymbol(symbol));
  bySymbol = new Map(watchlist.map((item) => [item.symbol, item]));
  byOkx = new Map(watchlist.map((item) => [item.okx, item]));
  for (const key of [...quotes.keys()]) {
    if (!bySymbol.has(key)) quotes.delete(key);
  }
}

export function restartPriceFeed() {
  const socketImpl = Socket;
  const stale = staleMs;
  const retry = retryMs;
  const rest = restEnabled;
  stopPriceFeed();
  stopped = false;
  startPriceFeed({
    WebSocketImpl: socketImpl,
    staleMs: stale,
    retryMs: retry,
    rest: rest ? undefined : false,
  });
  if (rest) pollBinanceRest();
}

export function startPriceFeed(options = {}) {
  if (options.WebSocketImpl) Socket = options.WebSocketImpl;
  if (options.staleMs) staleMs = options.staleMs;
  if (options.retryMs) retryMs = options.retryMs;
  if (options.rest === false) restEnabled = false;
  if (socket || retryTimer || restTimer) return;
  stopped = false;
  connect("binance");
}

export function stopPriceFeed() {
  stopped = true;
  clearRetry();
  clearRest();
  closeSocket();
}

export function resetPriceFeed() {
  stopPriceFeed();
  quotes = new Map();
  source = "";
  warning = "";
  updatedAt = 0;
  mode = "binance";
  stopped = false;
  Socket = globalThis.WebSocket;
  staleMs = 8000;
  retryMs = 30000;
  restEnabled = true;
  restMs = 5000;
  setWatchlist(defaultWatchAll());
}
