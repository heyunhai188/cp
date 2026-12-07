import { ref } from "vue";
import {
  nextMarketThemeChangeAt,
  resolveMarketTheme,
  scheduledMarketTheme,
} from "../../src/marketThemeSchedule.js";

// 行情页独立深浅色，不改动全站彩票主题。
// 默认跟北京时间：6:00 起浅色，18:00 起深色；手动切换会保留到下一次自动切换点。
export const MARKET_THEME_KEY = "prices.marketTheme";
export const MARKET_THEME_UNTIL_KEY = "prices.marketThemeUntil";

const CHECK_MS = 30_000;

export const marketTheme = ref("light");

let timer = null;
let started = false;

function readStorage() {
  if (typeof localStorage === "undefined") {
    return { saved: null, manualUntil: 0 };
  }
  return {
    saved: localStorage.getItem(MARKET_THEME_KEY),
    manualUntil: Number(localStorage.getItem(MARKET_THEME_UNTIL_KEY) || 0),
  };
}

function writeTheme(theme, manualUntil = 0) {
  marketTheme.value = theme;
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(MARKET_THEME_KEY, theme);
  if (manualUntil > Date.now()) localStorage.setItem(MARKET_THEME_UNTIL_KEY, String(manualUntil));
  else localStorage.removeItem(MARKET_THEME_UNTIL_KEY);
}

export function syncMarketTheme(now = new Date()) {
  const { saved, manualUntil } = readStorage();
  const resolved = resolveMarketTheme({ now, saved, manualUntil });
  writeTheme(resolved.theme, resolved.manual ? resolved.until : 0);
  armTimer(now);
  return resolved.theme;
}

function armTimer(now = new Date()) {
  if (typeof window === "undefined") return;
  if (timer) window.clearTimeout(timer);
  const nextAt = nextMarketThemeChangeAt(now).getTime();
  const { manualUntil } = readStorage();
  const targets = [nextAt, now.getTime() + CHECK_MS];
  if (manualUntil > now.getTime()) targets.push(manualUntil);
  const wait = Math.max(1000, Math.min(...targets) - now.getTime());
  timer = window.setTimeout(() => syncMarketTheme(), wait);
}

export function applyMarketTheme(mode) {
  const next = mode === "light" ? "light" : "dark";
  const until = nextMarketThemeChangeAt().getTime();
  writeTheme(next, until);
  armTimer();
  return next;
}

export function toggleMarketTheme() {
  return applyMarketTheme(marketTheme.value === "dark" ? "light" : "dark");
}

export function startMarketThemeWatcher() {
  if (started || typeof window === "undefined") return;
  started = true;
  syncMarketTheme();
  window.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") syncMarketTheme();
  });
}

// 模块加载时先按时刻表落到浅色/深色，避免旧默认深色闪一下。
if (typeof window !== "undefined") {
  const { saved, manualUntil } = readStorage();
  marketTheme.value = resolveMarketTheme({ saved, manualUntil }).theme;
}
