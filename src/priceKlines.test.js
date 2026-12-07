import assert from "node:assert/strict";
import test from "node:test";
import { normalizeKlineQuery, normalizeKlines, normalizeTicker24hr } from "./priceKlines.js";

test("kline query only keeps known intervals and watch-list symbols", () => {
  const allowed = new Set(["BTCUSDT", "NVDABUSDT"]);
  assert.deepEqual(normalizeKlineQuery("btcusdt", "15m", allowed), { symbol: "BTCUSDT", interval: "15m" });
  assert.throws(() => normalizeKlineQuery("BTCUSDT", "2m", allowed), /周期无效/);
  assert.throws(() => normalizeKlineQuery("ETHUSDT", "1h", allowed), /不在当前行情名单/);
});

test("binance kline rows become open high low close points", () => {
  const points = normalizeKlines([
    [1, "10", "12", "9", "11", "100", 2],
    [3, "11", "13", "10", "12", "80", 4],
  ]);
  assert.deepEqual(points, [
    { openTime: 1, open: 10, high: 12, low: 9, close: 11, volume: 100 },
    { openTime: 3, open: 11, high: 13, low: 10, close: 12, volume: 80 },
  ]);
});

test("binance 24 hour ticker keeps last price high low and change", () => {
  const ticker = normalizeTicker24hr({
    lastPrice: "100.5",
    openPrice: "90",
    highPrice: "110",
    lowPrice: "85",
    volume: "12.3",
    quoteVolume: "1000",
    priceChangePercent: "2.345",
  });
  assert.equal(ticker.price, 100.5);
  assert.equal(ticker.high, 110);
  assert.equal(ticker.changePercent, 2.35);
});
