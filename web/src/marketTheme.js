import { ref } from "vue";

// 行情页独立深浅色，不改动全站彩票主题。
export const MARKET_THEME_KEY = "prices.marketTheme";
export const marketTheme = ref(localStorage.getItem(MARKET_THEME_KEY) === "light" ? "light" : "dark");

export function applyMarketTheme(mode) {
  const next = mode === "light" ? "light" : "dark";
  marketTheme.value = next;
  localStorage.setItem(MARKET_THEME_KEY, next);
  return next;
}

export function toggleMarketTheme() {
  return applyMarketTheme(marketTheme.value === "dark" ? "light" : "dark");
}
