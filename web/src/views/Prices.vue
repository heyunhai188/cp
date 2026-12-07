<script setup>
// 行情页：整页参考币安 App 深色行情（分类、列表、涨跌色块）。
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { request } from "../api.js";
import { session } from "../session.js";

const router = useRouter();

const TABS = [
  { id: "crypto", label: "加密货币" },
  { id: "stocks", label: "美股" },
  { id: "metals", label: "贵金属" },
];

const tab = ref(localStorage.getItem("prices.tab") || "crypto");
const snapshot = ref(null);
const error = ref("");
const catalog = ref([]);
const selectedByCategory = ref({ crypto: [], stocks: [], metals: [] });
const query = ref("");
const editing = ref(false);
const saving = ref(false);
const editorError = ref("");
const flash = ref({});
let timer = null;
let flashTimers = {};

const selected = computed({
  get: () => selectedByCategory.value[tab.value] || [],
  set: (value) => {
    selectedByCategory.value = { ...selectedByCategory.value, [tab.value]: value };
  },
});

const visibleQuotes = computed(() => (snapshot.value?.quotes || []).filter((item) => (item.category || "crypto") === tab.value));

const matches = computed(() => {
  const text = query.value.trim().toLowerCase();
  if (!text) return [];
  const chosen = new Set(selected.value);
  return catalog.value.filter((item) => item.category === tab.value && !chosen.has(item.symbol) && (
    item.symbol.toLowerCase().includes(text)
    || item.base.toLowerCase().includes(text)
    || item.name.toLowerCase().includes(text)
  )).slice(0, 20);
});

const loadingFirst = computed(() => !snapshot.value && !error.value);

function setTab(id) {
  tab.value = id;
  localStorage.setItem("prices.tab", id);
  editing.value = false;
  query.value = "";
  editorError.value = "";
}

function markFlash(symbol, direction) {
  flash.value = { ...flash.value, [symbol]: direction };
  clearTimeout(flashTimers[symbol]);
  flashTimers[symbol] = setTimeout(() => {
    const next = { ...flash.value };
    delete next[symbol];
    flash.value = next;
  }, 500);
}

async function load() {
  try {
    const previous = Object.fromEntries((snapshot.value?.quotes || []).map((item) => [item.symbol, item.price]));
    const next = await request("/api/prices");
    for (const quote of next.quotes || []) {
      const old = previous[quote.symbol];
      if (old != null && quote.price != null && old !== quote.price) {
        markFlash(quote.symbol, quote.price > old ? "flash-up" : "flash-down");
      }
    }
    snapshot.value = next;
    error.value = "";
  } catch (err) {
    error.value = err.message || "行情读取失败";
  }
}

async function loadCatalog() {
  if (!session.user?.canManage) return;
  try {
    const data = await request("/api/prices/catalog");
    catalog.value = data.symbols || [];
    selectedByCategory.value = {
      crypto: [...(data.selected?.crypto || [])],
      stocks: [...(data.selected?.stocks || [])],
      metals: [...(data.selected?.metals || [])],
    };
    editorError.value = "";
  } catch (err) {
    editorError.value = err.message || "品种列表读取失败";
  }
}

function symbolName(symbol) {
  return catalog.value.find((item) => item.symbol === symbol)?.name || symbol.replace(/USDT$/, "");
}

function pairLabel(quote) {
  const base = String(quote?.symbol || "").replace(/USDT$/, "");
  if ((quote?.category || tab.value) === "stocks" && base.endsWith("B")) return `${base.slice(0, -1)}/USDT`;
  return `${base}/USDT`;
}

function openChart(quote) {
  if (!quote?.symbol) return;
  router.push(`/prices/${quote.symbol}`);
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

async function saveWatch() {
  saving.value = true;
  editorError.value = "";
  try {
    const data = await request("/api/prices/watch", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ category: tab.value, symbols: selected.value }),
    });
    snapshot.value = {
      source: data.source,
      updatedAt: data.updatedAt,
      warning: data.warning,
      quotes: data.quotes,
    };
    if (data.selected) {
      selectedByCategory.value = {
        crypto: [...(data.selected.crypto || [])],
        stocks: [...(data.selected.stocks || [])],
        metals: [...(data.selected.metals || [])],
      };
    }
    editing.value = false;
  } catch (err) {
    editorError.value = err.message || "没有保存";
  } finally {
    saving.value = false;
  }
}

function tick() {
  if (document.hidden) return;
  load();
}

function onVisibility() {
  if (!document.hidden) load();
}

function formatPrice(value) {
  if (value == null) return "--";
  const digits = value >= 1000 ? 2 : value >= 1 ? 2 : 6;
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

watch(tab, () => {
  if (!TABS.some((item) => item.id === tab.value)) tab.value = "crypto";
});

onMounted(() => {
  if (!TABS.some((item) => item.id === tab.value)) tab.value = "crypto";
  load();
  loadCatalog();
  timer = setInterval(tick, 2000);
  document.addEventListener("visibilitychange", onVisibility);
});

onUnmounted(() => {
  clearInterval(timer);
  Object.values(flashTimers).forEach(clearTimeout);
  document.removeEventListener("visibilitychange", onVisibility);
});
</script>

<template>
  <div class="bn-screen">
    <div class="bn-tabs" role="tablist">
      <button
        v-for="item in TABS"
        :key="item.id"
        type="button"
        role="tab"
        :aria-selected="tab === item.id"
        :class="{ on: tab === item.id }"
        @click="setTab(item.id)"
      >{{ item.label }}</button>
    </div>

    <div class="bn-market">
      <div class="bn-market-head">
        <span>名称</span>
        <span>最新价 / 涨跌幅</span>
      </div>
      <p v-if="error" class="bn-banner">{{ error }}</p>
      <p v-else-if="snapshot?.warning" class="bn-banner warn">{{ snapshot.warning }}</p>
      <div v-if="loadingFirst" class="bn-skeleton" aria-hidden="true">
        <i /><i /><i /><i /><i /><i />
      </div>
      <div v-else-if="!visibleQuotes.length" class="bn-empty">
        <strong>暂无品种</strong>
        <p>请超级管理员调整显示名单</p>
      </div>
      <button
        v-for="quote in visibleQuotes"
        :key="quote.symbol"
        class="bn-row"
        :class="flash[quote.symbol]"
        type="button"
        @click="openChart(quote)"
      >
        <div class="bn-row-name">
          <strong>{{ pairLabel(quote).split("/")[0] }}</strong>
          <span>{{ quote.name }} · USDT</span>
        </div>
        <div class="bn-row-price">
          <b>{{ formatPrice(quote.price) }}</b>
          <em :class="changeClass(quote.changePercent)">{{ formatChange(quote.changePercent) }}</em>
        </div>
      </button>
    </div>

    <p class="bn-foot">行情来自币安公开接口，仅供查看</p>

    <section v-if="session.user?.canManage" class="bn-admin">
      <div class="bn-admin-head">
        <h2>自选名单 · {{ TABS.find((item) => item.id === tab)?.label }}</h2>
        <button type="button" @click="editing = !editing">{{ editing ? "收起" : "编辑" }}</button>
      </div>
      <p>当前分类最多 20 个，保存后全站共用。</p>
      <p v-if="editorError" class="bn-banner">{{ editorError }}</p>
      <form v-if="editing" @submit.prevent="saveWatch">
        <input v-model="query" type="search" :placeholder="tab === 'stocks' ? '搜索 NVDA / 英伟达' : tab === 'metals' ? '搜索 XAUT / 黄金' : '搜索 BTC / 比特币'" autocomplete="off">
        <div v-if="matches.length" class="bn-admin-results">
          <button v-for="item in matches" :key="item.symbol" type="button" @click="addSymbol(item.symbol)">{{ item.name }} {{ item.base }}</button>
        </div>
        <p v-else-if="query.trim()" class="bn-hint">没有匹配项</p>
        <ol class="bn-admin-list">
          <li v-for="(symbol, index) in selected" :key="symbol">
            <span>{{ symbolName(symbol) }} <small>{{ symbol.replace(/USDT$/, "") }}</small></span>
            <span>
              <button type="button" :disabled="index === 0" @click="moveSymbol(index, -1)">上</button>
              <button type="button" :disabled="index === selected.length - 1" @click="moveSymbol(index, 1)">下</button>
              <button type="button" @click="removeSymbol(symbol)">删</button>
            </span>
          </li>
        </ol>
        <button class="bn-save" type="submit" :disabled="saving || !selected.length">{{ saving ? "保存中…" : "保存" }}</button>
      </form>
    </section>
  </div>
</template>
