import assert from "node:assert/strict";
import test from "node:test";
import { describeSymbol, normalizeWatchlist, spotUsdtSymbols } from "./priceWatch.js";
import { applyBinanceRest, priceSnapshot, resetPriceFeed, setWatchlist } from "./prices.js";

const allowed = new Set(["BTCUSDT", "ETHUSDT", "LTCUSDT"]);

test("a watch list keeps submission order and rejects coins that are not trading", () => {
  assert.deepEqual(normalizeWatchlist(["ethusdt", "BTCUSDT", "ETHUSDT"], allowed), ["ETHUSDT", "BTCUSDT"]);
  assert.throws(() => normalizeWatchlist(["DOGEUSDT"], allowed), /没有这个现货/);
  assert.throws(() => normalizeWatchlist([], allowed), /至少选择 1 个币种/);
  assert.equal(describeSymbol("LTCUSDT").name, "莱特币");
  assert.equal(describeSymbol("FOOUSDT").name, "FOO");
});

test("exchange info only keeps spot usdt markets that are still trading", () => {
  const symbols = spotUsdtSymbols({
    symbols: [
      { symbol: "ETHUSDT", status: "TRADING", quoteAsset: "USDT", baseAsset: "ETH", isSpotTradingAllowed: true },
      { symbol: "BTCDOWNUSDT", status: "BREAK", quoteAsset: "USDT", baseAsset: "BTCDOWN", isSpotTradingAllowed: true },
      { symbol: "ETHBTC", status: "TRADING", quoteAsset: "BTC", baseAsset: "ETH", isSpotTradingAllowed: true },
    ],
  });
  assert.deepEqual(symbols.map((item) => item.symbol), ["ETHUSDT"]);
  assert.equal(symbols[0].name, "以太坊");
});

test("changing the watch list drops prices that are no longer shown", () => {
  resetPriceFeed();
  applyBinanceRest([{ symbol: "BTCUSDT", lastPrice: "10", priceChangePercent: "1" }]);
  setWatchlist(["ETHUSDT", "LTCUSDT"]);
  assert.deepEqual(priceSnapshot().quotes.map((item) => item.symbol), ["ETHUSDT", "LTCUSDT"]);
  assert.equal(priceSnapshot().quotes[0].name, "以太坊");
  assert.equal(priceSnapshot().quotes[0].price, null);
  resetPriceFeed();
});
