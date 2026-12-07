import assert from "node:assert/strict";
import test from "node:test";
import { applyBinanceMessage, applyBinanceRest, applyOkxMessage, priceSnapshot, resetPriceFeed, startPriceFeed, stopPriceFeed } from "./prices.js";

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

class FakeSocket {
  static sockets = [];
  constructor(url) {
    this.url = url;
    this.sent = [];
    FakeSocket.sockets.push(this);
    queueMicrotask(() => this.onopen?.());
  }
  send(data) { this.sent.push(String(data)); }
  close() { this.closed = true; }
}

test("binance and okx messages become a last price and a 24 hour change", () => {
  assert.equal(applyBinanceMessage({ data: { e: "24hrMiniTicker", s: "BTCUSDT", c: "110", o: "100" } }), true);
  assert.equal(applyOkxMessage({ data: [{ instId: "ETH-USDT", last: "90", open24h: "100" }] }), true);
  const snapshot = priceSnapshot();
  assert.equal(snapshot.quotes.find((item) => item.symbol === "BTCUSDT").price, 110);
  assert.equal(snapshot.quotes.find((item) => item.symbol === "BTCUSDT").changePercent, 10);
  assert.equal(snapshot.quotes.find((item) => item.symbol === "ETHUSDT").changePercent, -10);
  assert.equal(snapshot.source, "okx");
  assert.equal(applyBinanceMessage({ data: { e: "trade", s: "BTCUSDT", c: "1", o: "1" } }), false);
  assert.equal(applyOkxMessage({ event: "subscribe" }), false);
});

test("a binance quote response fills price and percent", () => {
  resetPriceFeed();
  assert.equal(applyBinanceRest([{ symbol: "BTCUSDT", lastPrice: "46000.5", priceChangePercent: "-1.25" }]), true);
  const quote = priceSnapshot().quotes.find((item) => item.symbol === "BTCUSDT");
  assert.equal(quote.price, 46000.5);
  assert.equal(quote.changePercent, -1.25);
  assert.equal(priceSnapshot().source, "binance");
  assert.equal(priceSnapshot().warning, "");
});

test("silence on binance switches to okx, and both failing keeps the last price", async () => {
  resetPriceFeed();
  FakeSocket.sockets = [];
  startPriceFeed({ WebSocketImpl: FakeSocket, staleMs: 40, retryMs: 50, rest: false });
  await delay(20);
  const binance = FakeSocket.sockets[0];
  assert.match(binance.url, /stream\.binance\.com/);
  binance.onmessage({ data: JSON.stringify({ data: { e: "24hrMiniTicker", s: "DOGEUSDT", c: "0.2", o: "0.1" } }) });
  assert.equal(priceSnapshot().source, "binance");

  await delay(80);
  const okx = FakeSocket.sockets.at(-1);
  assert.match(okx.url, /okx\.com/);
  assert.match(okx.sent[0], /DOGE-USDT/);
  okx.onclose();
  const after = priceSnapshot();
  assert.equal(after.quotes.find((item) => item.symbol === "DOGEUSDT").price, 0.2);
  assert.match(after.warning, /暂时连不上行情/);
  stopPriceFeed();
});

test.after(() => {
  resetPriceFeed();
});
