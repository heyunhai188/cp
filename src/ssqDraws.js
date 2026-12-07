// 只拉取福彩官网已经公开的双色球开奖。不接收、不保存用户的票面和号码。
// 结果放在内存里，10 分钟内重复请求不再访问官网。
import { parseDate } from "./cwl.js";

const API = "https://www.cwl.gov.cn/cwl_admin/front/cwlkj/search/kjxx/findDrawNotice";
const CACHE_MS = 10 * 60 * 1000;

const HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
  Referer: "https://www.cwl.gov.cn/ygkj/wqkjgg/ssq/",
  Accept: "application/json, text/javascript, */*; q=0.01",
  "X-Requested-With": "XMLHttpRequest",
  "Accept-Language": "zh-CN,zh;q=0.9",
};

// draws 是上次成功的开奖，fetchedAt 是那次成功的时间。
// attemptedAt 连失败也记，避免官网异常时每次打开都重新请求。
let cache = null;

function sourceError(cause) {
  const error = new Error("开奖数据源格式已变化，暂时无法更新");
  error.code = "ssq-source";
  error.cause = cause;
  return error;
}

function networkError(cause) {
  const error = new Error("暂时连不上开奖数据源，请稍后再试");
  error.code = "ssq-network";
  error.cause = cause;
  return error;
}

export function ssqDrawUrl() {
  const url = new URL(API);
  const params = {
    name: "ssq",
    issueCount: "",
    issueStart: "",
    issueEnd: "",
    dayStart: "",
    dayEnd: "",
    pageNo: "1",
    pageSize: "100",
    week: "",
    systemType: "PC",
  };
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return url;
}

// 红球 6 个、蓝球 1 个。号码个数或范围不对，就当成数据源格式变了。
function parseBallList(value, count, min, max) {
  const parts = String(value ?? "").trim().split(/[,，\s]+/).filter(Boolean);
  if (parts.length !== count) return null;
  const numbers = parts.map((part) => Number(part));
  if (numbers.some((number) => !Number.isInteger(number) || number < min || number > max)) return null;
  if (count > 1 && new Set(numbers).size !== numbers.length) return null;
  return numbers;
}

export function mapSsqDraw(row) {
  const issue = String(row?.code ?? "").trim();
  const drawDate = parseDate(row?.date);
  if (!issue || !drawDate) return null;
  if (row.red == null || row.blue == null || String(row.red).trim() === "" || String(row.blue).trim() === "") {
    throw sourceError();
  }
  const red = parseBallList(row.red, 6, 1, 33);
  const blue = parseBallList(row.blue, 1, 1, 16);
  if (!red || !blue) throw sourceError();
  return { issue, drawDate, red, blue: blue[0] };
}

export function mapSsqPayload(data) {
  if (!data || typeof data !== "object" || data.state !== 0 || !Array.isArray(data.result)) throw sourceError();
  const draws = [];
  for (const row of data.result) {
    const mapped = mapSsqDraw(row);
    if (mapped) draws.push(mapped);
  }
  if (!draws.length) throw sourceError();
  return draws;
}

async function defaultFetchPage() {
  let response;
  try {
    response = await fetch(ssqDrawUrl(), { headers: HEADERS, signal: AbortSignal.timeout(20000) });
  } catch (error) {
    throw networkError(error);
  }
  if (!response.ok) throw networkError();
  try {
    return await response.json();
  } catch (error) {
    throw sourceError(error);
  }
}

function warningFor(error) {
  return error.code === "ssq-source"
    ? "开奖数据源格式已变化，暂时无法更新，以下是上次保存的开奖"
    : "暂时连不上开奖数据源，以下是上次保存的开奖";
}

function cachedResult() {
  return {
    draws: cache.draws,
    fetchedAt: cache.fetchedAt,
    stale: cache.stale,
    ...(cache.warning ? { warning: cache.warning } : {}),
  };
}

// fetchPage 供测试替换。页面请求这个函数即可，不要把用户号码传进来。
export async function loadSsqDraws({ now = Date.now(), fetchPage = defaultFetchPage } = {}) {
  if (cache && now - cache.attemptedAt < CACHE_MS) return cachedResult();
  try {
    const draws = mapSsqPayload(await fetchPage());
    cache = { draws, fetchedAt: now, attemptedAt: now, stale: false, warning: "" };
    return cachedResult();
  } catch (error) {
    if (cache) {
      cache = { ...cache, attemptedAt: now, stale: true, warning: warningFor(error) };
      return cachedResult();
    }
    const wrapped = error.code === "ssq-source" ? sourceError(error) : networkError(error);
    wrapped.status = 502;
    throw wrapped;
  }
}

export function resetSsqCache() {
  cache = null;
}
