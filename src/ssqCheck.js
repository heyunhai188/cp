// 双色球单式核对。只判断号码是否合法，以及一注命中几等奖。
// 红球从 1～33 里选 6 个且不能重复，蓝球从 1～16 里选 1 个。
// 这里只按基本奖定级，不算浮动金额，也不处理派奖和复式。

export const RED_MIN = 1;
export const RED_MAX = 33;
export const BLUE_MIN = 1;
export const BLUE_MAX = 16;
export const RED_COUNT = 6;
// 一张单式票常见最多 5 注，页面按这个上限填写。
export const MAX_BETS = 5;

// 期号是 7 位数字，例如 2025145。
export function isIssue(value) {
  return /^\d{7}$/.test(String(value ?? "").trim());
}

// 空字符串不算错误，交给「要满 6 个红球 / 要有蓝球」统一提示。
export function numberError(raw, kind) {
  const text = String(raw ?? "").trim();
  if (!text) return "";
  if (!/^\d{1,2}$/.test(text)) return `「${text}」不是有效数字`;
  const number = Number(text);
  const max = kind === "blue" ? BLUE_MAX : RED_MAX;
  if (!Number.isInteger(number) || number < 1 || number > max) return ` ${number} 超出 1～${max}`;
  return "";
}

// reds 是 6 个输入框的原文，blue 是蓝球原文。ok 为 false 时不要拿去判奖。
export function checkBet(reds, blue) {
  const warnings = [];
  const slots = Array.isArray(reds) ? reds : [];
  const filled = slots.map((raw) => String(raw ?? "").trim()).filter(Boolean);
  const redNumbers = [];
  for (const text of filled) {
    const message = numberError(text, "red");
    if (message) warnings.push(`红球${message}`);
    else redNumbers.push(Number(text));
  }
  if (filled.length > RED_COUNT) warnings.push("红球超过 6 个，当前只支持单式");
  else if (filled.length !== RED_COUNT) warnings.push("红球需要 6 个");
  if (new Set(redNumbers).size !== redNumbers.length) warnings.push("红球有重复");

  const blueText = String(blue ?? "").trim();
  let blueNumber = null;
  if (!blueText) warnings.push("缺少蓝球");
  else {
    const message = numberError(blueText, "blue");
    if (message) warnings.push(`蓝球${message}`);
    else blueNumber = Number(blueText);
  }

  return { ok: warnings.length === 0, warnings, reds: redNumbers, blue: blueNumber };
}

// 红球按集合计数，重复号码只算一次。
export function countRedHits(reds, drawReds) {
  const draw = new Set(drawReds);
  const seen = new Set();
  let hits = 0;
  for (const number of reds) {
    if (draw.has(number) && !seen.has(number)) {
      seen.add(number);
      hits += 1;
    }
  }
  return hits;
}

// 现行双色球基本奖：
// 一等奖 6 红 + 蓝（浮动）
// 二等奖 6 红（浮动）
// 三等奖 5 红 + 蓝，固定 3000 元
// 四等奖 5 红，或 4 红 + 蓝，固定 200 元
// 五等奖 4 红，或 3 红 + 蓝，固定 10 元
// 六等奖 蓝球命中且红球只中 0～2 个，固定 5 元
// fixedPrize 为 null 表示浮动奖，金额以官方公告为准。
export function gradeSsq(redHit, blueHit) {
  if (redHit === 6 && blueHit) return { level: 1, name: "一等奖", fixedPrize: null };
  if (redHit === 6) return { level: 2, name: "二等奖", fixedPrize: null };
  if (redHit === 5 && blueHit) return { level: 3, name: "三等奖", fixedPrize: 3000 };
  if ((redHit === 5 && !blueHit) || (redHit === 4 && blueHit)) return { level: 4, name: "四等奖", fixedPrize: 200 };
  if ((redHit === 4 && !blueHit) || (redHit === 3 && blueHit)) return { level: 5, name: "五等奖", fixedPrize: 10 };
  if (blueHit && redHit <= 2) return { level: 6, name: "六等奖", fixedPrize: 5 };
  return { level: 0, name: "未中奖", fixedPrize: 0 };
}

function normalizeText(text) {
  return String(text || "")
    .replace(/\uFEFF/g, "")
    .replace(/[０-９]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0xFF10 + 0x30))
    .replace(/[＋﹢]/g, "+")
    .replace(/[，,、]/g, " ")
    .replace(/\r/g, "\n");
}

// 优先认「第2025145期」。单独出现的 7 位数也认，但不从日期或更长数字里截一段。
function findIssue(text) {
  const labeled = text.match(/第\s*(20\d{5})\s*期/);
  if (labeled) return labeled[1];
  const plain = text.match(/(?<!\d)(20\d{5})(?!\d)/);
  return plain ? plain[1] : "";
}

// 期号、日期、时刻都含数字，先拿掉，避免被当成红球或蓝球。
function stripNoise(text) {
  return text
    .replace(/\d{4}-\d{2}-\d{2}/g, " ")
    .replace(/\d{2}:\d{2}(?::\d{2})?/g, " ")
    .replace(/(?<!\d)\d{7,}(?!\d)/g, " ");
}

function tokenize(line) {
  const tokens = [];
  const pattern = /(?<!\d)\d{1,2}(?!\d)|\+/g;
  let match = pattern.exec(line);
  while (match) {
    tokens.push(match[0] === "+" ? "+" : Number(match[0]));
    match = pattern.exec(line);
  }
  return tokens;
}

function shortLine(line) {
  const text = line.replace(/\s+/g, " ").trim();
  if (text.length <= 80) return text;
  return `${text.slice(0, 80)}…`;
}

function betWarnings(bet) {
  return checkBet(bet.reds.map((number) => String(number)), String(bet.blue)).warnings;
}

// 有加号时按「6 个红球 + 1 个蓝球」读取，可以同一行多注。
// 红球超过 6 个或蓝球超过 1 个视为复式，只警告，不拆。
// 没有加号时，恰好 7 个号码算一注；整行刚好是若干组合法的 7 个号码时才拆开。
function parseTokenBets(tokens, rawLabel) {
  const bets = [];
  const warnings = [];
  const numbersOnly = tokens.filter((token) => token !== "+");
  if (!tokens.includes("+")) {
    if (numbersOnly.length >= 3 && numbersOnly.length < RED_COUNT) warnings.push(`号码不完整：${rawLabel}`);
    else if (numbersOnly.length === 7 || (numbersOnly.length > 7 && numbersOnly.length % 7 === 0)) {
      const groups = [];
      for (let index = 0; index < numbersOnly.length; index += 7) {
        groups.push({ reds: numbersOnly.slice(index, index + 6), blue: numbersOnly[index + 6] });
      }
      const groupWarnings = groups.flatMap((group) => betWarnings(group));
      if (numbersOnly.length === 7 || groupWarnings.length === 0) {
        bets.push(...groups);
        warnings.push(...groupWarnings);
      } else warnings.push(`这一行号码无法按单式拆开，当前只支持单式：${rawLabel}`);
    } else if (numbersOnly.length > 7) warnings.push(`这一行号码无法按单式拆开，当前只支持单式：${rawLabel}`);
    return { bets, warnings };
  }

  let index = 0;
  while (index < tokens.length) {
    if (tokens[index] === "+") {
      warnings.push(`号码不完整：${rawLabel}`);
      break;
    }
    const reds = [];
    while (index < tokens.length && tokens[index] !== "+" && reds.length < RED_COUNT) {
      reds.push(tokens[index]);
      index += 1;
    }
    if (reds.length < RED_COUNT) {
      if (reds.length >= 3 || tokens[index] === "+") warnings.push(`号码不完整：${rawLabel}`);
      break;
    }
    if (tokens[index] !== "+") {
      warnings.push(`红球超过 6 个，当前只支持单式：${rawLabel}`);
      break;
    }
    index += 1;
    if (typeof tokens[index] !== "number") {
      warnings.push(`号码不完整：${rawLabel}`);
      break;
    }
    const blue = tokens[index];
    index += 1;
    let extra = 0;
    let look = index;
    while (look < tokens.length && tokens[look] !== "+") {
      extra += 1;
      look += 1;
    }
    if (extra !== 0 && !(extra === RED_COUNT && tokens[look] === "+")) {
      warnings.push(`蓝球超过 1 个，当前只支持单式：${rawLabel}`);
      break;
    }
    const bet = { reds, blue };
    bets.push(bet);
    warnings.push(...betWarnings(bet));
  }
  return { bets, warnings };
}

function unique(list) {
  return [...new Set(list)];
}

// 二维码原文和 OCR 文本都走这里。
// useful 表示已经同时读到期号和至少一注，调用方就不必再换一种识别方式。
export function parseTicketText(text) {
  const normalized = normalizeText(text);
  const issue = findIssue(normalized);
  const cleaned = stripNoise(normalized);
  const lines = cleaned.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  const bets = [];
  const warnings = [];
  for (const line of lines) {
    const parsed = parseTokenBets(tokenize(line), shortLine(line));
    bets.push(...parsed.bets);
    warnings.push(...parsed.warnings);
  }
  // 一注被拆成两行时，逐行看不完整，拼回一整段再认一次。
  if (!bets.length) {
    const joined = parseTokenBets(tokenize(cleaned.replace(/\n+/g, " ")), shortLine(cleaned));
    if (joined.bets.length) return finish(issue, joined.bets, joined.warnings);
    warnings.push(...joined.warnings);
  }
  return finish(issue, bets, warnings);
}

function finish(issue, bets, warnings) {
  return {
    issue,
    bets,
    warnings: unique(warnings),
    useful: Boolean(issue && bets.length),
  };
}
