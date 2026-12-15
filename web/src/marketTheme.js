import { ref } from "vue";
import {
  nextMarketThemeChangeAt,
  resolveMarketTheme,
} from "../../src/marketThemeSchedule.js";

// 全站深浅色（含行情页）：北京时间 6:00 起浅色，18:00 起深色；手动切换保留到下一次自动切换点。
// 「我的」里的页面主题（配色）仍由 theme.js 单独保存，互不影响。
export const APPEARANCE_KEY = "app.appearance";
export const APPEARANCE_UNTIL_KEY = "app.appearanceUntil";
// 兼容旧行情页本地键。
export const MARKET_THEME_KEY = "prices.marketTheme";
export const MARKET_THEME_UNTIL_KEY = "prices.marketThemeUntil";

const CHECK_MS = 30_000;

export const marketTheme = ref("light");
export const appearance = marketTheme;

let timer = null;
let started = false;

function readStorage() {
  if (typeof localStorage === "undefined") {
    return { saved: null, manualUntil: 0 };
  }
  const saved = localStorage.getItem(APPEARANCE_KEY) || localStorage.getItem(MARKET_THEME_KEY);
  const manualUntil = Number(
    localStorage.getItem(APPEARANCE_UNTIL_KEY)
    || localStorage.getItem(MARKET_THEME_UNTIL_KEY)
    || 0,
  );
  return { saved, manualUntil };
}

function applyDom(theme) {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.appearance = theme;
  document.documentElement.style.colorScheme = theme;
}

function writeTheme(theme, manualUntil = 0) {
  marketTheme.value = theme;
  applyDom(theme);
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(APPEARANCE_KEY, theme);
  localStorage.setItem(MARKET_THEME_KEY, theme);
  if (manualUntil > Date.now()) {
    const until = String(manualUntil);
    localStorage.setItem(APPEARANCE_UNTIL_KEY, until);
    localStorage.setItem(MARKET_THEME_UNTIL_KEY, until);
  } else {
    localStorage.removeItem(APPEARANCE_UNTIL_KEY);
    localStorage.removeItem(MARKET_THEME_UNTIL_KEY);
  }
}

export function syncMarketTheme(now = new Date()) {
  const { saved, manualUntil } = readStorage();
  const resolved = resolveMarketTheme({ now, saved, manualUntil });
  writeTheme(resolved.theme, resolved.manual ? resolved.until : 0);
  armTimer(now);
  return resolved.theme;
}

export const syncAppearance = syncMarketTheme;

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

export const applyAppearance = applyMarketTheme;

export function toggleMarketTheme() {
  return applyMarketTheme(marketTheme.value === "dark" ? "light" : "dark");
}

export const toggleAppearance = toggleMarketTheme;

export function startMarketThemeWatcher() {
  if (started || typeof window === "undefined") return;
  started = true;
  syncMarketTheme();
  window.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") syncMarketTheme();
  });
}

export const startAppearanceWatcher = startMarketThemeWatcher;

// 模块加载时先按时刻表落到浅色/深色，避免闪一下。
if (typeof window !== "undefined") {
  const { saved, manualUntil } = readStorage();
  const theme = resolveMarketTheme({ saved, manualUntil }).theme;
  marketTheme.value = theme;
  applyDom(theme);
}
