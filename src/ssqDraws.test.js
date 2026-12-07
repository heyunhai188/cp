import assert from "node:assert/strict";
import test from "node:test";
import { loadSsqDraws, mapSsqDraw, resetSsqCache } from "./ssqDraws.js";

const sampleRow = {
  code: "2025145",
  date: "2025-12-02(二)",
  red: "01,05,12,18,22,33",
  blue: "07",
};

function page(rows = [sampleRow]) {
  return { state: 0, result: rows };
}

test("map one official draw into reds and a blue", () => {
  assert.deepEqual(mapSsqDraw(sampleRow), {
    issue: "2025145",
    drawDate: "2025-12-02",
    red: [1, 5, 12, 18, 22, 33],
    blue: 7,
  });
});

test("a draw with unreadable balls is a source format change", () => {
  assert.throws(() => mapSsqDraw({ ...sampleRow, red: "not-balls" }), /格式已变化/);
  assert.throws(() => mapSsqDraw({ ...sampleRow, blue: "" }), /格式已变化/);
});

test("rows without an issue are skipped, and an empty page fails", async () => {
  resetSsqCache();
  const loaded = await loadSsqDraws({
    now: 1_000,
    fetchPage: async () => page([{ code: "", date: "", red: "1,2,3,4,5,6", blue: "1" }, sampleRow]),
  });
  assert.equal(loaded.draws.length, 1);
  resetSsqCache();
  await assert.rejects(
    () => loadSsqDraws({ now: 2_000, fetchPage: async () => page([]) }),
    /格式已变化/,
  );
});

test("the same server cache is reused for 10 minutes", async () => {
  resetSsqCache();
  let calls = 0;
  const fetchPage = async () => {
    calls += 1;
    return page();
  };
  await loadSsqDraws({ now: 10_000, fetchPage });
  const again = await loadSsqDraws({ now: 10_000 + 9 * 60 * 1000, fetchPage });
  assert.equal(calls, 1);
  assert.equal(again.stale, false);
  assert.equal(again.draws[0].issue, "2025145");

  await loadSsqDraws({ now: 10_000 + 10 * 60 * 1000, fetchPage });
  assert.equal(calls, 2);
});

test("a failed refresh keeps the previous draws and explains why", async () => {
  resetSsqCache();
  await loadSsqDraws({ now: 10_000, fetchPage: async () => page() });
  let calls = 0;
  const fetchPage = async () => {
    calls += 1;
    throw Object.assign(new Error("offline"), { code: "ssq-network" });
  };
  const offline = await loadSsqDraws({ now: 10_000 + 11 * 60 * 1000, fetchPage });
  const stillCached = await loadSsqDraws({ now: 10_000 + 12 * 60 * 1000, fetchPage });
  assert.equal(calls, 1);
  assert.equal(offline.stale, true);
  assert.equal(stillCached.stale, true);
  assert.equal(offline.draws[0].blue, 7);
  assert.match(offline.warning, /连不上/);
  assert.equal(stillCached.fetchedAt, 10_000);

  const changed = await loadSsqDraws({
    now: 10_000 + 22 * 60 * 1000,
    fetchPage: async () => page([{ ...sampleRow, code: "2025146", red: "nope", blue: "1" }]),
  });
  assert.equal(changed.stale, true);
  assert.match(changed.warning, /格式已变化/);
  assert.equal(changed.draws[0].issue, "2025145");
});

test("the first request fails outright when there is no cache", async () => {
  resetSsqCache();
  await assert.rejects(
    () => loadSsqDraws({
      now: 30_000,
      fetchPage: async () => {
        throw Object.assign(new Error("offline"), { code: "ssq-network" });
      },
    }),
    (error) => error.status === 502 && /连不上/.test(error.message),
  );
});
