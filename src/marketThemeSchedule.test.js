import test from "node:test";
import assert from "node:assert/strict";
import {
  MARKET_THEME_TZ,
  dateFromZonedParts,
  nextMarketThemeChangeAt,
  resolveMarketTheme,
  scheduledMarketTheme,
} from "./marketThemeSchedule.js";

function atShanghai(year, month, day, hour, minute = 0) {
  return dateFromZonedParts({ year, month, day, hour, minute, second: 0 }, MARKET_THEME_TZ);
}

test("daytime is light and evening is dark in Beijing time", () => {
  assert.equal(scheduledMarketTheme(atShanghai(2026, 6, 1, 5, 59)), "dark");
  assert.equal(scheduledMarketTheme(atShanghai(2026, 6, 1, 6, 0)), "light");
  assert.equal(scheduledMarketTheme(atShanghai(2026, 6, 1, 12, 0)), "light");
  assert.equal(scheduledMarketTheme(atShanghai(2026, 6, 1, 17, 59)), "light");
  assert.equal(scheduledMarketTheme(atShanghai(2026, 6, 1, 18, 0)), "dark");
  assert.equal(scheduledMarketTheme(atShanghai(2026, 6, 1, 23, 30)), "dark");
});

test("next change lands on 06:00 or 18:00 Beijing time", () => {
  const morning = nextMarketThemeChangeAt(atShanghai(2026, 6, 1, 7, 10));
  assert.equal(scheduledMarketTheme(new Date(morning.getTime() - 1000)), "light");
  assert.equal(scheduledMarketTheme(morning), "dark");

  const night = nextMarketThemeChangeAt(atShanghai(2026, 6, 1, 20, 0));
  assert.equal(scheduledMarketTheme(new Date(night.getTime() - 1000)), "dark");
  assert.equal(scheduledMarketTheme(night), "light");
});

test("manual override wins until the expiry, then schedule returns", () => {
  const now = atShanghai(2026, 6, 1, 10, 0);
  const until = nextMarketThemeChangeAt(now).getTime();
  assert.deepEqual(resolveMarketTheme({ now, saved: "dark", manualUntil: until }), {
    theme: "dark",
    manual: true,
    until,
  });
  assert.deepEqual(resolveMarketTheme({ now: new Date(until + 1), saved: "dark", manualUntil: until }), {
    theme: "dark",
    manual: false,
    until: 0,
  });
  assert.deepEqual(resolveMarketTheme({ now, saved: "dark", manualUntil: 0 }), {
    theme: "light",
    manual: false,
    until: 0,
  });
});
