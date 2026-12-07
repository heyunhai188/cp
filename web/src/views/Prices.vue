<script setup>
// 行情页。有 canPrices 才能进；名单由超级管理员在本页调整，全站共用。
// 价格只读本站 /api/prices，浏览器不直连交易所。
import { computed, onMounted, onUnmounted, ref } from "vue";
import { request } from "../api.js";
import { session } from "../session.js";

const snapshot = ref(null);
const error = ref("");
const catalog = ref([]);
const selected = ref([]);
const query = ref("");
const editing = ref(false);
const saving = ref(false);
const editorError = ref("");
let timer = null;

// 搜索结果最多给 20 条，避免币安上千个现货一次铺开。
const matches = computed(() => {
  const text = query.value.trim().toLowerCase();
  if (!text) return [];
  const chosen = new Set(selected.value);
  return catalog.value.filter((item) => !chosen.has(item.symbol) && (
    item.symbol.toLowerCase().includes(text)
    || item.base.toLowerCase().includes(text)
    || item.name.toLowerCase().includes(text)
  )).slice(0, 20);
});

async function load() {
  try {
    snapshot.value = await request("/api/prices");
    error.value = "";
  } catch (err) {
    error.value = err.message || "行情读取失败";
  }
}

// 币种目录和当前名单只给超级管理员拉，普通有行情权限的账号只看价格。
async function loadCatalog() {
  if (!session.user?.canManage) return;
  try {
    const data = await request("/api/prices/catalog");
    catalog.value = data.symbols || [];
    selected.value = [...(data.selected || [])];
    editorError.value = "";
  } catch (err) {
    editorError.value = err.message || "币种列表读取失败";
  }
}

function symbolName(symbol) {
  return catalog.value.find((item) => item.symbol === symbol)?.name || symbol.replace(/USDT$/, "");
}

function addSymbol(symbol) {
  if (selected.value.includes(symbol) || selected.value.length >= 20) return;
  selected.value = [...selected.value, symbol];
  query.value = "";
}

function removeSymbol(symbol) {
  selected.value = selected.value.filter((item) => item !== symbol);
}

function moveSymbol(index, step) {
  const next = index + step;
  if (next < 0 || next >= selected.value.length) return;
  const copy = [...selected.value];
  const [item] = copy.splice(index, 1);
  copy.splice(next, 0, item);
  selected.value = copy;
}

// 保存后服务端会改库并重新订阅；返回里已带最新快照，不必再等下一轮轮询。
async function saveWatch() {
  saving.value = true;
  editorError.value = "";
  try {
    const data = await request("/api/prices/watch", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ symbols: selected.value }),
    });
    snapshot.value = {
      source: data.source,
      updatedAt: data.updatedAt,
      warning: data.warning,
      quotes: data.quotes,
    };
    editing.value = false;
  } catch (err) {
    editorError.value = err.message || "没有保存";
  } finally {
    saving.value = false;
  }
}

// 切到后台就停，省流量；回到前台立刻补一次。
function tick() {
  if (document.hidden) return;
  load();
}

function onVisibility() {
  if (!document.hidden) load();
}

function formatPrice(value) {
  if (value == null) return "--";
  const digits = value >= 1 ? 2 : 6;
  return value.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function formatChange(value) {
  if (value == null) return "--";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}%`;
}

function changeClass(value) {
  if (value == null || value === 0) return "flat";
  return value > 0 ? "up" : "down";
}

function sourceLabel(name) {
  if (name === "binance") return "币安";
  if (name === "okx") return "OKX";
  return "尚未连接";
}

function formatTime(timestamp) {
  if (!timestamp) return "";
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "";
  const part = (value) => String(value).padStart(2, "0");
  return `${part(date.getHours())}:${part(date.getMinutes())}:${part(date.getSeconds())}`;
}

onMounted(() => {
  load();
  loadCatalog();
  timer = setInterval(tick, 2000);
  document.addEventListener("visibilitychange", onVisibility);
});

onUnmounted(() => {
  clearInterval(timer);
  document.removeEventListener("visibilitychange", onVisibility);
});
</script>

<template>
  <section v-if="session.user?.canManage" class="panel">
    <div class="ssq-draw-head">
      <h2>显示的币种</h2>
      <button class="btn ghost small" type="button" @click="editing = !editing">{{ editing ? "收起" : "调整" }}</button>
    </div>
    <p class="quiet">全站共用这一份名单，最多 20 个。按 USDT 现货选择，保存后重新拉行情。</p>
    <p v-if="editorError" class="banner">{{ editorError }}</p>
    <form v-if="editing" @submit.prevent="saveWatch">
      <label>搜索
        <input v-model="query" type="search" placeholder="例如 LTC 或 莱特币" autocomplete="off">
      </label>
      <div v-if="matches.length" class="watch-results">
        <button v-for="item in matches" :key="item.symbol" class="btn ghost small" type="button" @click="addSymbol(item.symbol)">
          {{ item.name }} {{ item.base }}
        </button>
      </div>
      <p v-else-if="query.trim()" class="quiet">没有匹配的现货，或已经在名单里。</p>
      <ol class="watch-selected">
        <li v-for="(symbol, index) in selected" :key="symbol">
          <span>{{ symbolName(symbol) }} <small>{{ symbol.replace("USDT", "") }}</small></span>
          <span class="watch-actions">
            <button class="text-btn" type="button" :disabled="index === 0" @click="moveSymbol(index, -1)">上移</button>
            <button class="text-btn" type="button" :disabled="index === selected.length - 1" @click="moveSymbol(index, 1)">下移</button>
            <button class="text-btn" type="button" @click="removeSymbol(symbol)">移除</button>
          </span>
        </li>
      </ol>
      <button class="btn gold" type="submit" :disabled="saving || !selected.length">{{ saving ? "保存中…" : "保存名单" }}</button>
    </form>
  </section>

  <section class="panel">
    <div class="ssq-draw-head">
      <h2>现货行情</h2>
      <span class="quiet">{{ sourceLabel(snapshot?.source) }}</span>
    </div>
    <p class="quiet">按 USDT 计价。{{ snapshot?.updatedAt ? `更新于 ${formatTime(snapshot.updatedAt)}` : "正在等待第一笔价格…" }}</p>
    <p v-if="error" class="banner">{{ error }}</p>
    <p v-else-if="snapshot?.warning" class="banner">{{ snapshot.warning }}</p>
    <div v-for="quote in snapshot?.quotes || []" :key="quote.symbol" class="price-row">
      <div>
        <strong>{{ quote.name }}</strong>
        <span class="quiet">{{ quote.symbol.replace("USDT", "") }}</span>
      </div>
      <div class="price-numbers">
        <b>{{ formatPrice(quote.price) }}</b>
        <span :class="changeClass(quote.changePercent)">{{ formatChange(quote.changePercent) }}</span>
      </div>
    </div>
  </section>
  <p class="quiet price-note">行情来自公开市场，仅供查看，非投资建议。</p>
</template>
