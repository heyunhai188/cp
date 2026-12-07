<script setup>
// 双色球单式核对。识别和判奖都在浏览器里完成；只向本站要公开开奖。
// 票面图片、二维码原文和投注号码不上传，也不写入本地存储。
import { computed, onMounted, ref } from "vue";
import { request } from "../api.js";
import { scanTicketImage } from "../ssqScan.js";
import { MAX_BETS, checkBet, countRedHits, gradeSsq, isIssue, numberError } from "../../../src/ssqCheck.js";

const DISCLAIMER = "【本工具仅个人核对参考，非官方核验，不能验证彩票真伪、无法判断是否已兑奖，兑奖以纸质彩票和福彩官方核验为准】";
const CACHE_KEY = "ssq-draws-v1";
const FRESH_MS = 6 * 60 * 60 * 1000;

const cameraInput = ref(null);
const albumInput = ref(null);
const issue = ref("");
const bets = ref([emptyBet()]);
const scanning = ref(false);
const loadingDraws = ref(false);
const submitted = ref(false);
const scanNote = ref("");
const scanWarnings = ref([]);
const drawState = ref({ draws: [], fetchedAt: 0, warning: "" });
const results = ref(null);

const updatedLabel = computed(() => {
  if (!drawState.value.fetchedAt) return loadingDraws.value ? "正在读取开奖…" : "还没有开奖数据";
  return `开奖数据更新于 ${formatTime(drawState.value.fetchedAt)}`;
});

function emptyBet() {
  return { reds: ["", "", "", "", "", ""], blue: "" };
}

function pad(number) {
  return String(number).padStart(2, "0");
}

function formatTime(timestamp) {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "";
  const part = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${part(date.getMonth() + 1)}-${part(date.getDate())} ${part(date.getHours())}:${part(date.getMinutes())}`;
}

function readCache() {
  try {
    const data = JSON.parse(localStorage.getItem(CACHE_KEY) || "");
    if (!data || !Array.isArray(data.draws) || typeof data.fetchedAt !== "number") return null;
    const usable = data.draws.every((draw) => Array.isArray(draw.red) && draw.red.length === 6 && Number.isInteger(draw.blue));
    return usable ? data : null;
  } catch {
    return null;
  }
}

// 6 小时内直接用本机保存的公开开奖，避免每次打开都请求。
async function refreshDraws(force) {
  const cached = readCache();
  if (cached) {
    drawState.value = { draws: cached.draws, fetchedAt: cached.fetchedAt, warning: drawState.value.warning };
  }
  if (!force && cached && Date.now() - cached.fetchedAt < FRESH_MS) return;
  loadingDraws.value = true;
  try {
    const data = await request("/api/ssq/draws");
    const draws = Array.isArray(data.draws) ? data.draws : [];
    const fetchedAt = Number(data.fetchedAt) || Date.now();
    drawState.value = { draws, fetchedAt, warning: data.warning || "" };
    localStorage.setItem(CACHE_KEY, JSON.stringify({ draws, fetchedAt }));
  } catch (error) {
    const message = error.message || "暂时无法获取开奖";
    drawState.value = {
      ...drawState.value,
      warning: drawState.value.draws.length ? `${message}。以下仍用上次保存的开奖核对。` : message,
    };
  } finally {
    loadingDraws.value = false;
  }
}

function toFields(bet) {
  const reds = bet.reds.slice(0, 6).map((number) => pad(number));
  while (reds.length < 6) reds.push("");
  return { reds, blue: bet.blue == null || bet.blue === "" ? "" : pad(bet.blue) };
}

function applyScan(parsed) {
  scanNote.value = parsed.note || "";
  const warnings = [...(parsed.warnings || [])];
  if (parsed.issue) issue.value = parsed.issue;
  if (parsed.bets?.length) {
    if (parsed.bets.length > MAX_BETS) {
      warnings.push(`一次最多核对 ${MAX_BETS} 注，其余 ${parsed.bets.length - MAX_BETS} 注请分次输入`);
    }
    bets.value = parsed.bets.slice(0, MAX_BETS).map(toFields);
  }
  scanWarnings.value = warnings;
  submitted.value = false;
  results.value = null;
}

async function onFile(event) {
  const input = event.target;
  const file = input.files?.[0];
  input.value = "";
  if (!file || scanning.value) return;
  scanning.value = true;
  scanNote.value = "正在识别，图片只在本机处理…";
  scanWarnings.value = [];
  try {
    applyScan(await scanTicketImage(file));
  } catch (error) {
    scanNote.value = "";
    scanWarnings.value = [error.message || "识别失败，请改用手动输入"];
  } finally {
    scanning.value = false;
  }
}

function addBet() {
  if (bets.value.length >= MAX_BETS) return;
  bets.value.push(emptyBet());
}

function removeBet(index) {
  if (bets.value.length === 1) {
    bets.value = [emptyBet()];
    return;
  }
  bets.value.splice(index, 1);
}

function redBad(bet, raw) {
  const text = String(raw ?? "").trim();
  if (!text) return submitted.value;
  if (numberError(text, "red")) return true;
  if (!submitted.value) return false;
  return bet.reds.filter((item) => String(item).trim() && Number(item) === Number(text)).length > 1;
}

function blueBad(raw) {
  const text = String(raw ?? "").trim();
  if (!text) return submitted.value;
  return Boolean(numberError(text, "blue"));
}

function prizeLabel(row) {
  if (row.level === 0) return "未中奖";
  if (row.fixedPrize == null) return `${row.name}（浮动，金额以官方公告为准）`;
  return `${row.name}（固定 ${row.fixedPrize} 元，仅供参考）`;
}

function onCheck() {
  submitted.value = true;
  const issueText = issue.value.trim();
  if (!isIssue(issueText)) {
    results.value = { error: "期号应为 7 位数字，例如 2025145" };
    return;
  }
  if (!drawState.value.draws.length) {
    results.value = { error: drawState.value.warning || "还没有开奖数据，请稍后再核对" };
    return;
  }
  const draw = drawState.value.draws.find((item) => item.issue === issueText);
  if (!draw) {
    results.value = { error: "没有这期开奖记录（可能尚未开奖，或超出最近 100 期缓存）" };
    return;
  }
  // 号码不合法的注不判奖，避免把识别错误算成未中奖。
  const rows = bets.value.map((bet) => {
    const checked = checkBet(bet.reds, bet.blue);
    if (!checked.ok) return { ok: false, warnings: checked.warnings };
    const redHit = countRedHits(checked.reds, draw.red);
    const blueHit = checked.blue === draw.blue;
    return {
      ok: true,
      reds: checked.reds,
      blue: checked.blue,
      redHit,
      blueHit,
      hitReds: checked.reds.filter((number) => draw.red.includes(number)),
      ...gradeSsq(redHit, blueHit),
    };
  });
  results.value = { draw, rows };
}

onMounted(() => {
  refreshDraws(false);
});
</script>

<template>
  <section class="panel ssq-scan-panel emphasis">
    <p class="report-kicker">双色球核对</p>
    <h2>拍摄或选择照片</h2>
    <p class="quiet">先识二维码；没有号码时再读票面文字。结果可改，图片只在本机处理。</p>
    <div class="actions">
      <button class="btn gold" type="button" :disabled="scanning" @click="cameraInput?.click()">{{ scanning ? "识别中…" : "拍摄票面" }}</button>
      <button class="btn ghost" type="button" :disabled="scanning" @click="albumInput?.click()">从相册选择</button>
    </div>
    <input ref="cameraInput" class="ssq-file" type="file" accept="image/*" capture="environment" aria-hidden="true" tabindex="-1" @change="onFile">
    <input ref="albumInput" class="ssq-file" type="file" accept="image/*" aria-hidden="true" tabindex="-1" @change="onFile">
    <p v-if="scanNote" class="quiet">{{ scanNote }}</p>
    <div v-if="scanWarnings.length" class="banner warn">
      <ul class="ssq-warnings">
        <li v-for="(item, index) in scanWarnings" :key="index">{{ item }}</li>
      </ul>
    </div>
  </section>
  <p class="ssq-notice">{{ DISCLAIMER }}</p>

  <form class="panel" @submit.prevent="onCheck">
    <h2>手动填写</h2>
    <label>期号
      <input v-model="issue" inputmode="numeric" maxlength="7" autocomplete="off" placeholder="例如 2025145">
    </label>
    <div v-for="(bet, index) in bets" :key="index" class="ssq-bet">
      <div class="ssq-bet-head">
        <span>第 {{ index + 1 }} 注</span>
        <button class="text-btn" type="button" @click="removeBet(index)">{{ bets.length === 1 ? "清空" : "删除" }}</button>
      </div>
      <div class="ssq-inputs">
        <input
          v-for="slot in 6"
          :key="slot"
          v-model="bet.reds[slot - 1]"
          class="red-input"
          :class="{ bad: redBad(bet, bet.reds[slot - 1]) }"
          inputmode="numeric"
          maxlength="2"
          autocomplete="off"
          :aria-label="`第${index + 1}注红球${slot}`"
        >
        <input
          v-model="bet.blue"
          class="blue-input"
          :class="{ bad: blueBad(bet.blue) }"
          inputmode="numeric"
          maxlength="2"
          autocomplete="off"
          :aria-label="`第${index + 1}注蓝球`"
        >
      </div>
    </div>
    <div class="actions">
      <button class="btn ghost" type="button" :disabled="bets.length >= MAX_BETS" @click="addBet">添加一注</button>
      <button class="btn gold" type="submit">开始核对</button>
    </div>
  </form>

  <section class="panel">
    <div class="ssq-draw-head">
      <h2>开奖数据</h2>
      <button class="btn ghost small" type="button" :disabled="loadingDraws" @click="refreshDraws(true)">{{ loadingDraws ? "更新中…" : "更新开奖" }}</button>
    </div>
    <p class="quiet">{{ updatedLabel }}。最近约 100 期，保存在本机，不含你的号码。</p>
    <div v-if="loadingDraws && !drawState.draws.length" class="state-box state-loading"><strong>正在读取开奖</strong><p>公开开奖只作核对参考</p></div>
    <div v-else-if="!drawState.draws.length" class="state-box"><strong>还没有开奖数据</strong><p>点「更新开奖」拉取最近约 100 期。</p></div>
    <p v-if="drawState.warning" class="banner warn">{{ drawState.warning }}</p>
  </section>

  <section v-if="results" class="panel">
    <h2>核对结果</h2>
    <p v-if="results.error" class="banner">{{ results.error }}</p>
    <template v-else>
      <p class="quiet">第 {{ results.draw.issue }} 期 · {{ results.draw.drawDate }}</p>
      <div class="ssq-balls">
        <span v-for="number in results.draw.red" :key="number" class="ssq-ball red">{{ pad(number) }}</span>
        <span class="ssq-plus">+</span>
        <span class="ssq-ball blue">{{ pad(results.draw.blue) }}</span>
      </div>
      <article
        v-for="(row, index) in results.rows"
        :key="index"
        class="ssq-result"
        :class="{ 'win-row': row.ok && row.level, 'lose-row': row.ok && !row.level }"
      >
        <div class="ssq-bet-head">
          <span>第 {{ index + 1 }} 注</span>
          <strong v-if="row.ok" class="ssq-grade" :class="row.level ? 'win' : 'lose'">{{ prizeLabel(row) }}</strong>
          <strong v-else class="ssq-grade lose">未核对</strong>
        </div>
        <p v-if="row.ok" class="quiet">命中 {{ row.redHit }} 个红球，蓝球{{ row.blueHit ? "命中" : "未中" }}</p>
        <div v-if="row.ok" class="ssq-balls">
          <span
            v-for="(number, ballIndex) in row.reds"
            :key="`${number}-${ballIndex}`"
            class="ssq-ball red"
            :class="{ miss: !row.hitReds.includes(number), 'hit-glow': row.hitReds.includes(number) }"
          >{{ pad(number) }}</span>
          <span class="ssq-plus">+</span>
          <span class="ssq-ball blue" :class="{ miss: !row.blueHit, 'hit-glow': row.blueHit }">{{ pad(row.blue) }}</span>
        </div>
        <ul v-else class="ssq-warnings">
          <li v-for="(item, warningIndex) in row.warnings" :key="warningIndex">{{ item }}</li>
        </ul>
      </article>
    </template>
  </section>
</template>
