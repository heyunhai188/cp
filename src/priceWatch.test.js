import assert from "node:assert/strict";
import test from "node:test";
import {
  classifySymbol,
  describeSymbol,
  normalizeWatchlist,
  spotUsdtSymbols,
} from "./priceWatch.js";
import { applyBinanceRest, priceSnapshot, resetPriceFeed, setWatchlist } from "./prices.js";

const allowed = new Set(["BTCUSDT", "ETHUSDT", "LTCUSDT", "NVDABUSDT", "XAUTUSDT", "SHIBUSDT"]);

test("a watch list keeps submission order and rejects coins that are not trading", () => {
  assert.deepEqual(normalizeWatchlist(["ethusdt", "BTCUSDT", "ETHUSDT"], allowed, "crypto"), ["ETHUSDT", "BTCUSDT"]);
  assert.throws(() => normalizeWatchlist(["DOGEUSDT"], allowed, "crypto"), /没有这个现货/);
  assert.throws(() => normalizeWatchlist([], allowed, "crypto"), /至少选择 1 个品种/);
  assert.equal(describeSymbol("LTCUSDT").name, "莱特币");
  assert.equal(describeSymbol("FOOUSDT").name, "FOO");
});

test("symbols are split into crypto stocks and metals", () => {
  assert.equal(classifySymbol("BTCUSDT"), "crypto");
  assert.equal(classifySymbol("SHIBUSDT"), "crypto");
  assert.equal(classifySymbol("NVDABUSDT"), "stocks");
  assert.equal(classifySymbol("XAUTUSDT"), "metals");
  assert.equal(describeSymbol("NVDABUSDT").name, "英伟达");
  assert.equal(describeSymbol("XAUTUSDT").name, "黄金（Tether）");
  assert.throws(() => normalizeWatchlist(["NVDABUSDT"], allowed, "crypto"), /不属于加密货币/);
  assert.deepEqual(normalizeWatchlist(["NVDABUSDT"], allowed, "stocks"), ["NVDABUSDT"]);
  assert.deepEqual(normalizeWatchlist(["XAUTUSDT"], allowed, "metals"), ["XAUTUSDT"]);
});

test("exchange info only keeps spot usdt markets that are still trading", () => {
  const symbols = spotUsdtSymbols({
    symbols: [
      { symbol: "ETHUSDT", status: "TRADING", quoteAsset: "USDT", baseAsset: "ETH", isSpotTradingAllowed: true },
      { symbol: "BTCDOWNUSDT", status: "BREAK", quoteAsset: "USDT", baseAsset: "BTCDOWN", isSpotTradingAllowed: true },
      { symbol: "ETHBTC", status: "TRADING", quoteAsset: "BTC", baseAsset: "ETH", isSpotTradingAllowed: true },
      { symbol: "NVDABUSDT", status: "TRADING", quoteAsset: "USDT", baseAsset: "NVDAB", isSpotTradingAllowed: true },
    ],
  });
  assert.deepEqual(symbols.map((item) => item.symbol), ["ETHUSDT", "NVDABUSDT"]);
  assert.equal(symbols[0].name, "以太坊");
  assert.equal(symbols[0].category, "crypto");
  assert.equal(symbols[1].category, "stocks");
});

test("changing the watch list drops prices that are no longer shown", () => {
  resetPriceFeed();
  applyBinanceRest([{ symbol: "BTCUSDT", lastPrice: "10", priceChangePercent: "1" }]);
  setWatchlist(["ETHUSDT", "LTCUSDT"]);
  assert.deepEqual(priceSnapshot().quotes.map((item) => item.symbol), ["ETHUSDT", "LTCUSDT"]);
  assert.equal(priceSnapshot().quotes[0].name, "以太坊");
  assert.equal(priceSnapshot().quotes[0].category, "crypto");
  assert.equal(priceSnapshot().quotes[0].price, null);
  resetPriceFeed();
});
