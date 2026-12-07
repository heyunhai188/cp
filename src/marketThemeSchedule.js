// 行情页深浅色：按北京时间早晚自动切换。白天浅色，傍晚后深色。

export const MARKET_THEME_TZ = "Asia/Shanghai";
export const MARKET_LIGHT_START_HOUR = 6;
export const MARKET_DARK_START_HOUR = 18;

function zonedParts(date, timeZone = MARKET_THEME_TZ) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const map = Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, part.value]));
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: Number(map.hour),
    minute: Number(map.minute),
    second: Number(map.second),
  };
}

// 把某时区墙钟时间换成 Date；用偏移迭代消掉夏令时/固定偏移误差。
export function dateFromZonedParts(parts, timeZone = MARKET_THEME_TZ) {
  const year = parts.year;
  const month = parts.month;
  const day = parts.day;
  const hour = parts.hour || 0;
  const minute = parts.minute || 0;
  const second = parts.second || 0;
  let guess = Date.UTC(year, month - 1, day, hour, minute, second);
  for (let i = 0; i < 4; i += 1) {
    const got = zonedParts(new Date(guess), timeZone);
    const asUtc = Date.UTC(got.year, got.month - 1, got.day, got.hour, got.minute, got.second);
    const want = Date.UTC(year, month - 1, day, hour, minute, second);
    const delta = want - asUtc;
    if (delta === 0) break;
    guess += delta;
  }
  return new Date(guess);
}

function addCalendarDays(parts, days) {
  const utc = Date.UTC(parts.year, parts.month - 1, parts.day + days);
  const next = new Date(utc);
  return {
    year: next.getUTCFullYear(),
    month: next.getUTCMonth() + 1,
    day: next.getUTCDate(),
  };
}

export function scheduledMarketTheme(date = new Date(), timeZone = MARKET_THEME_TZ) {
  const hour = zonedParts(date, timeZone).hour;
  if (hour >= MARKET_DARK_START_HOUR || hour < MARKET_LIGHT_START_HOUR) return "dark";
  return "light";
}

export function nextMarketThemeChangeAt(date = new Date(), timeZone = MARKET_THEME_TZ) {
  const parts = zonedParts(date, timeZone);
  const minutes = parts.hour * 60 + parts.minute;
  const lightStart = MARKET_LIGHT_START_HOUR * 60;
  const darkStart = MARKET_DARK_START_HOUR * 60;
  let day = { year: parts.year, month: parts.month, day: parts.day };
  let hour;
  if (minutes < lightStart) {
    hour = MARKET_LIGHT_START_HOUR;
  } else if (minutes < darkStart) {
    hour = MARKET_DARK_START_HOUR;
  } else {
    day = addCalendarDays(day, 1);
    hour = MARKET_LIGHT_START_HOUR;
  }
  return dateFromZonedParts({ ...day, hour, minute: 0, second: 0 }, timeZone);
}

export function resolveMarketTheme({
  now = new Date(),
  saved,
  manualUntil,
  timeZone = MARKET_THEME_TZ,
} = {}) {
  const until = Number(manualUntil) || 0;
  if (until > now.getTime() && (saved === "light" || saved === "dark")) {
    return { theme: saved, manual: true, until };
  }
  return {
    theme: scheduledMarketTheme(now, timeZone),
    manual: false,
    until: 0,
  };
}
