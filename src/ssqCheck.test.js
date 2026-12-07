import assert from "node:assert/strict";
import test from "node:test";
import { checkBet, countRedHits, gradeSsq, isIssue, parseTicketText } from "./ssqCheck.js";

const drawReds = [1, 5, 12, 18, 22, 33];

test("issue is seven digits", () => {
  assert.equal(isIssue("2025145"), true);
  assert.equal(isIssue(" 2025145 "), true);
  assert.equal(isIssue("202514"), false);
  assert.equal(isIssue("20251450"), false);
  assert.equal(isIssue("2025-145"), false);
});

test("red balls stay inside 1-33 and do not repeat, blue stays inside 1-16", () => {
  const ok = checkBet(["01", "05", "12", "18", "22", "33"], "07");
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.reds, [1, 5, 12, 18, 22, 33]);
  assert.equal(ok.blue, 7);

  const highRed = checkBet(["1", "5", "12", "18", "22", "34"], "7");
  assert.equal(highRed.ok, false);
  assert.match(highRed.warnings.join(" "), /34 超出 1～33/);

  const highBlue = checkBet(["1", "5", "12", "18", "22", "33"], "17");
  assert.equal(highBlue.ok, false);
  assert.match(highBlue.warnings.join(" "), /17 超出 1～16/);

  const duplicated = checkBet(["1", "1", "12", "18", "22", "33"], "7");
  assert.equal(duplicated.ok, false);
  assert.match(duplicated.warnings.join(" "), /重复/);

  const short = checkBet(["1", "5", "", "", "", ""], "");
  assert.equal(short.ok, false);
  assert.match(short.warnings.join(" "), /红球需要 6 个/);
  assert.match(short.warnings.join(" "), /缺少蓝球/);
});

test("grade follows the official basic prize table", () => {
  assert.deepEqual(gradeSsq(6, true), { level: 1, name: "一等奖", fixedPrize: null });
  assert.deepEqual(gradeSsq(6, false), { level: 2, name: "二等奖", fixedPrize: null });
  assert.deepEqual(gradeSsq(5, true), { level: 3, name: "三等奖", fixedPrize: 3000 });
  assert.deepEqual(gradeSsq(5, false), { level: 4, name: "四等奖", fixedPrize: 200 });
  assert.deepEqual(gradeSsq(4, true), { level: 4, name: "四等奖", fixedPrize: 200 });
  assert.deepEqual(gradeSsq(4, false), { level: 5, name: "五等奖", fixedPrize: 10 });
  assert.deepEqual(gradeSsq(3, true), { level: 5, name: "五等奖", fixedPrize: 10 });
  assert.deepEqual(gradeSsq(2, true), { level: 6, name: "六等奖", fixedPrize: 5 });
  assert.deepEqual(gradeSsq(1, true), { level: 6, name: "六等奖", fixedPrize: 5 });
  assert.deepEqual(gradeSsq(0, true), { level: 6, name: "六等奖", fixedPrize: 5 });
  assert.equal(gradeSsq(3, false).name, "未中奖");
  assert.equal(gradeSsq(2, false).level, 0);
  assert.equal(gradeSsq(0, false).level, 0);
});

test("red hits are counted as a set", () => {
  assert.equal(countRedHits([1, 5, 12, 9, 10, 11], drawReds), 3);
  assert.equal(countRedHits([1, 1, 2], drawReds), 1);
  assert.equal(countRedHits([2, 3, 4, 6, 7, 8], drawReds), 0);
});

test("parse a ticket that has an issue and several single bets", () => {
  const parsed = parseTicketText(`
    双色球 第2025145期
    2025-12-02 21:15:00
    01 05 12 18 22 33 + 07
    03 09 11 19 25 30 + 16
  `);
  assert.equal(parsed.useful, true);
  assert.equal(parsed.issue, "2025145");
  assert.deepEqual(parsed.bets, [
    { reds: [1, 5, 12, 18, 22, 33], blue: 7 },
    { reds: [3, 9, 11, 19, 25, 30], blue: 16 },
  ]);
  assert.deepEqual(parsed.warnings, []);
});

test("parse comma separated numbers and a plus without spaces", () => {
  const parsed = parseTicketText("2025145 01,05,12,18,22,33+07");
  assert.equal(parsed.useful, true);
  assert.deepEqual(parsed.bets, [{ reds: [1, 5, 12, 18, 22, 33], blue: 7 }]);
});

test("a date or a longer number is not treated as the issue", () => {
  assert.equal(parseTicketText("开奖日期 2025-12-02").issue, "");
  assert.equal(parseTicketText("编号 20251450").issue, "");
  assert.equal(parseTicketText("第 2025145 期").issue, "2025145");
});

test("seven numbers without a plus are still one single bet", () => {
  const parsed = parseTicketText("第2025145期\n01 05 12 18 22 33 07");
  assert.equal(parsed.useful, true);
  assert.deepEqual(parsed.bets, [{ reds: [1, 5, 12, 18, 22, 33], blue: 7 }]);
});

test("a bet split across two lines is joined", () => {
  const parsed = parseTicketText("第2025145期\n01 05 12\n18 22 33 + 07");
  assert.equal(parsed.useful, true);
  assert.deepEqual(parsed.bets, [{ reds: [1, 5, 12, 18, 22, 33], blue: 7 }]);
  assert.equal(parsed.warnings.length, 0);
});

test("compound lines are warned and not split into singles", () => {
  const tooManyReds = parseTicketText("第2025145期\n01 02 03 04 05 06 07 + 08");
  assert.equal(tooManyReds.bets.length, 0);
  assert.match(tooManyReds.warnings.join(" "), /红球超过 6 个/);
  assert.equal(tooManyReds.useful, false);

  const tooManyBlues = parseTicketText("第2025145期\n01 02 03 04 05 06 + 08 09");
  assert.equal(tooManyBlues.bets.length, 0);
  assert.match(tooManyBlues.warnings.join(" "), /蓝球超过 1 个/);
});

test("illegal numbers stay visible and carry a warning", () => {
  const parsed = parseTicketText("第2025145期\n01 05 12 18 22 34 + 07");
  assert.equal(parsed.useful, true);
  assert.deepEqual(parsed.bets, [{ reds: [1, 5, 12, 18, 22, 34], blue: 7 }]);
  assert.match(parsed.warnings.join(" "), /34 超出 1～33/);
});

test("text without an issue or numbers is not a ticket", () => {
  const parsed = parseTicketText("加密串 ABCDEFGH123");
  assert.equal(parsed.useful, false);
  assert.equal(parsed.issue, "");
  assert.deepEqual(parsed.bets, []);
});
