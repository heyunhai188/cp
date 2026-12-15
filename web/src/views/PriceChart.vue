<script setup>
// K 线详情：整页参考币安 App 深色交易页。
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { use } from "echarts/core";
import { CanvasRenderer } from "echarts/renderers";
import { CandlestickChart, BarChart, LineChart } from "echarts/charts";
import { DataZoomComponent, GridComponent, LegendComponent, TooltipComponent } from "echarts/components";
import VChart from "vue-echarts";
import {
  DEFAULT_KLINE_PRIMARY,
  KLINE_INTERVALS,
  candleTooltipFields,
  isKlineInterval,
  normalizePrimaryIntervals,
} from "../../../src/priceKlines.js";
import { request } from "../api.js";
import { marketTheme } from "../marketTheme.js";

use([CanvasRenderer, CandlestickChart, BarChart, LineChart, GridComponent, TooltipComponent, DataZoomComponent, LegendComponent]);

const MA_OPTIONS = [
  { period: 10, color: "#8e8e93" },
  { period: 20, color: "#c994ff" },
  { period: 50, color: "#1e80ff" },
];

const INTERVAL_KEY = "prices.kline";
const PRIMARY_KEY = "prices.kline.primary";
const MA_KEY = "prices.kline.ma";

const route = useRoute();
const router = useRouter();
const symbol = computed(() => String(route.params.symbol || "").toUpperCase());
const interval = ref(readInterval());
const primaryIds = ref(readPrimary());
const draftPrimary = ref([...primaryIds.value]);
const enabledMa = ref(readMa());
const panelOpen = ref(false);
const loading = ref(false);
const refreshing = ref(false);
const error = ref("");
const payload = ref(null);
let timer = null;
let loadToken = 0;

const intervalMap = computed(() => Object.fromEntries(KLINE_INTERVALS.map((item) => [item.id, item])));
const titleName = computed(() => payload.value?.name || symbol.value.replace(/USDT$/, ""));
const pairLabel = computed(() => {
  const base = symbol.value.replace(/USDT$/, "");
  if (payload.value?.category === "stocks" && base.endsWith("B")) return `${base.slice(0, -1)}/USDT`;
  return `${base}/USDT`;
});
const ticker = computed(() => payload.value?.ticker || null);
const lastClose = computed(() => {
  const candles = payload.value?.candles || [];
  return candles.length ? candles[candles.length - 1].close : null;
});
const displayPrice = computed(() => ticker.value?.price ?? lastClose.value);
const displayChange = computed(() => ticker.value?.changePercent ?? null);
const primaryIntervals = computed(() => primaryIds.value
  .map((id) => intervalMap.value[id])
  .filter(Boolean));
const customLabel = computed(() => {
  if (primaryIds.value.includes(interval.value)) return "自定义";
  return intervalMap.value[interval.value]?.label || "自定义";
});
const activeMa = computed(() => MA_OPTIONS.filter((item) => enabledMa.value.includes(item.period)));
const latestMa = computed(() => {
  const candles = payload.value?.candles || [];
  const closes = candles.map((item) => item.close);
  return activeMa.value.map((item) => {
    const series = movingAverage(closes, item.period);
    const last = [...series].reverse().find((value) => value != null);
    return { ...item, value: last ?? null };
  });
});

const chartTone = computed(() => (marketTheme.value === "light"
  ? {
    axis: "#929aa5",
    line: "#eaecef",
    split: "#f5f5f5",
    tipBg: "#ffffff",
    tipBorder: "#eaecef",
    tipText: "#1e2329",
    zoomBg: "#f5f5f5",
    zoomBorder: "#eaecef",
  }
  : {
    axis: "#848e9c",
    line: "#2b3139",
    split: "#1e2329",
    tipBg: "#1e2329",
    tipBorder: "#2b3139",
    tipText: "#eaecef",
    zoomBg: "#12161c",
    zoomBorder: "#2b3139",
  }));

const option = computed(() => {
  const candles = payload.value?.candles || [];
  const tone = chartTone.value;
  const closes = candles.map((item) => item.close);
  const categories = candles.map((item) => formatAxis(item.openTime, interval.value));
  // ECharts candlestick 固定顺序：[开, 收, 低, 高]
  const values = candles.map((item) => [item.open, item.close, item.low, item.high]);
  const volumes = candles.map((item) => ({
    value: item.volume,
    itemStyle: { color: item.close >= item.open ? "rgba(14,203,129,0.45)" : "rgba(246,70,93,0.45)" },
  }));
  const maSeries = activeMa.value.map((item) => ({
    name: `MA${item.period}`,
    type: "line",
    data: movingAverage(closes, item.period),
    showSymbol: false,
    smooth: false,
    lineStyle: { width: 1.2, color: item.color },
    itemStyle: { color: item.color },
    z: 3,
  }));
  return {
    animation: false,
    backgroundColor: "transparent",
    legend: { show: false },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "cross", crossStyle: { color: tone.axis }, lineStyle: { color: tone.line } },
      backgroundColor: tone.tipBg,
      borderColor: tone.tipBorder,
      textStyle: { color: tone.tipText, fontSize: 12 },
      formatter(params) {
        const candleParam = params?.find((item) => item.seriesType === "candlestick");
        if (!candleParam) return "";
        const fields = candleTooltipFields(candles, candleParam.dataIndex);
        if (!fields) return "";
        const mas = (params || []).filter((item) => item.seriesType === "line");
        const lines = [
          formatTooltipTime(fields.openTime, interval.value),
          `开 ${formatPrice(fields.open)}`,
          `高 ${formatPrice(fields.high)}`,
          `低 ${formatPrice(fields.low)}`,
          `收 ${formatPrice(fields.close)}`,
        ];
        for (const row of mas) {
          const value = Array.isArray(row.data) ? row.data[row.data.length - 1] : row.data;
          if (value == null || Number.isNaN(Number(value))) continue;
          lines.push(`${row.marker}${row.seriesName} ${formatPrice(value)}`);
        }
        lines.push(`量 ${formatVolume(fields.volume)}`);
        return lines.join("<br/>");
      },
    },
    axisPointer: { link: [{ xAxisIndex: "all" }] },
    grid: [
      { left: 4, right: 52, top: 18, height: "62%" },
      { left: 4, right: 52, top: "78%", height: "12%" },
    ],
    xAxis: [
      {
        type: "category",
        data: categories,
        boundaryGap: true,
        axisLine: { lineStyle: { color: tone.line } },
        axisLabel: { show: false },
        axisTick: { show: false },
        splitLine: { show: false },
        min: "dataMin",
        max: "dataMax",
      },
      {
        type: "category",
        gridIndex: 1,
        data: categories,
        boundaryGap: true,
        axisLabel: { color: tone.axis, fontSize: 10 },
        axisTick: { show: false },
        axisLine: { show: false },
        min: "dataMin",
        max: "dataMax",
      },
    ],
    yAxis: [
      {
        scale: true,
        position: "right",
        axisLabel: { color: tone.axis, fontSize: 10 },
        splitLine: { lineStyle: { color: tone.split } },
        axisLine: { show: false },
      },
      {
        scale: true,
        gridIndex: 1,
        position: "right",
        axisLabel: { show: false },
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { show: false },
      },
    ],
    dataZoom: [
      { type: "inside", xAxisIndex: [0, 1], start: 55, end: 100 },
      {
        type: "slider",
        xAxisIndex: [0, 1],
        start: 55,
        end: 100,
        height: 18,
        bottom: 4,
        borderColor: tone.zoomBorder,
        backgroundColor: tone.zoomBg,
        fillerColor: marketTheme.value === "dark" ? "rgba(231,235,243,0.16)" : "rgba(29,29,31,0.08)",
        handleStyle: { color: tone.axis },
        textStyle: { color: tone.axis },
        showDetail: false,
      },
    ],
    series: [
      {
        name: "K",
        type: "candlestick",
        data: values,
        barWidth: "62%",
        itemStyle: {
          color: "#0ecb81",
          color0: "#f6465d",
          borderColor: "#0ecb81",
          borderColor0: "#f6465d",
        },
      },
      ...maSeries,
      {
        name: "量",
        type: "bar",
        xAxisIndex: 1,
        yAxisIndex: 1,
        data: volumes,
      },
    ],
  };
});

function readInterval() {
  const saved = localStorage.getItem(INTERVAL_KEY);
  return isKlineInterval(saved) ? saved : "15m";
}

function readPrimary() {
  try {
    return normalizePrimaryIntervals(JSON.parse(localStorage.getItem(PRIMARY_KEY) || "null"));
  } catch {
    return [...DEFAULT_KLINE_PRIMARY];
  }
}

function readMa() {
  try {
    const saved = JSON.parse(localStorage.getItem(MA_KEY) || "[]");
    if (Array.isArray(saved) && saved.length) {
      const allowed = new Set(MA_OPTIONS.map((item) => item.period));
      const next = saved.map(Number).filter((period) => allowed.has(period));
      if (next.length) return next;
    }
  } catch {
    // ignore
  }
  return MA_OPTIONS.map((item) => item.period);
}

function saveMa() {
  localStorage.setItem(MA_KEY, JSON.stringify(enabledMa.value));
}

function toggleMa(period) {
  const set = new Set(enabledMa.value);
  if (set.has(period)) set.delete(period);
  else set.add(period);
  enabledMa.value = MA_OPTIONS.map((item) => item.period).filter((item) => set.has(item));
  saveMa();
}

function movingAverage(closes, period) {
  const out = [];
  let sum = 0;
  for (let index = 0; index < closes.length; index += 1) {
    sum += closes[index];
    if (index >= period) sum -= closes[index - period];
    out.push(index >= period - 1 ? Math.round((sum / period) * 1e8) / 1e8 : null);
  }
  return out;
}

function refreshMs(span) {
  if (span === "1m") return 4000;
  if (span === "3m" || span === "5m") return 6000;
  if (span === "15m" || span === "30m") return 10000;
  if (span === "1h" || span === "2h" || span === "4h") return 15000;
  if (span === "6h" || span === "8h" || span === "12h") return 20000;
  return 45000;
}

function pad(value) {
  return String(value).padStart(2, "0");
}

function formatAxis(timestamp, span) {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "";
  if (span === "1d" || span === "3d" || span === "1w" || span === "1M") {
    return `${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }
  if (span.endsWith("h")) {
    return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:00`;
  }
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatTooltipTime(timestamp, span) {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "--";
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  if (span === "1d" || span === "3d" || span === "1w" || span === "1M") return day;
  return `${day} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatPrice(value) {
  if (value == null || Number.isNaN(Number(value))) return "--";
  const number = Number(value);
  const digits = number >= 1000 ? 2 : number >= 1 ? 2 : 6;
  return number.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function formatChange(value) {
  if (value == null) return "--";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}%`;
}

function formatVolume(value) {
  if (value == null || !Number.isFinite(Number(value))) return "--";
  const number = Number(value);
  if (number >= 1e9) return `${(number / 1e9).toFixed(2)}B`;
  if (number >= 1e6) return `${(number / 1e6).toFixed(2)}M`;
  if (number >= 1e3) return `${(number / 1e3).toFixed(2)}K`;
  return number.toFixed(2);
}

function changeClass(value) {
  if (value == null || value === 0) return "flat";
  return value > 0 ? "up" : "down";
}

async function load({ silent = false } = {}) {
  if (!symbol.value) return;
  const token = ++loadToken;
  if (silent) refreshing.value = true;
  else {
    loading.value = true;
    error.value = "";
  }
  try {
    const params = new URLSearchParams({ symbol: symbol.value, interval: interval.value });
    const next = await request(`/api/prices/klines?${params}`);
    if (token !== loadToken) return;
    payload.value = next;
    error.value = "";
  } catch (err) {
    if (token !== loadToken) return;
    if (!silent || !payload.value) {
      error.value = err.message || "暂时读不到 K 线";
      if (!silent) payload.value = null;
    }
  } finally {
    if (token === loadToken) {
      loading.value = false;
      refreshing.value = false;
    }
  }
}

function chooseInterval(id) {
  if (!isKlineInterval(id)) return;
  interval.value = id;
  localStorage.setItem(INTERVAL_KEY, id);
}

function openPanel() {
  draftPrimary.value = [...primaryIds.value];
  panelOpen.value = !panelOpen.value;
}

function toggleFavorite(id) {
  if (!isKlineInterval(id)) return;
  const set = new Set(draftPrimary.value);
  if (set.has(id)) {
    if (set.size <= 1) return;
    set.delete(id);
  } else {
    if (set.size >= 8) return;
    set.add(id);
  }
  draftPrimary.value = normalizePrimaryIntervals(KLINE_INTERVALS.map((item) => item.id).filter((item) => set.has(item)));
}

function savePrimary() {
  primaryIds.value = normalizePrimaryIntervals(draftPrimary.value);
  localStorage.setItem(PRIMARY_KEY, JSON.stringify(primaryIds.value));
  panelOpen.value = false;
}

function pickAndClose(id) {
  chooseInterval(id);
  panelOpen.value = false;
}

function schedule() {
  clearInterval(timer);
  timer = setInterval(() => {
    if (document.hidden) return;
    load({ silent: true });
  }, refreshMs(interval.value));
}

function onVisibility() {
  if (!document.hidden) load({ silent: true });
}

onMounted(() => {
  schedule();
  document.addEventListener("visibilitychange", onVisibility);
});

onUnmounted(() => {
  clearInterval(timer);
  document.removeEventListener("visibilitychange", onVisibility);
});

watch([symbol, interval], () => {
  load({ silent: Boolean(payload.value) });
  schedule();
}, { immediate: true });

watch(pairLabel, (value) => {
  document.title = value || "行情";
}, { immediate: true });
</script>

<template>
  <div class="bn-screen bn-chart-screen">
    <header class="bn-chart-nav">
      <button type="button" class="bn-back" aria-label="返回" @click="router.push('/prices')">‹</button>
      <div>
        <strong>{{ pairLabel }}</strong>
        <span>{{ titleName }}</span>
      </div>
    </header>

    <div class="bn-quote" :class="changeClass(displayChange)">
      <b>{{ formatPrice(displayPrice) }}</b>
      <em>{{ formatChange(displayChange) }}</em>
    </div>

    <div class="bn-stats">
      <div><span>24h高</span><strong>{{ formatPrice(ticker?.high) }}</strong></div>
      <div><span>24h低</span><strong>{{ formatPrice(ticker?.low) }}</strong></div>
      <div><span>24h量</span><strong>{{ formatVolume(ticker?.volume) }}</strong></div>
      <div><span>成交额</span><strong>{{ formatVolume(ticker?.quoteVolume) }}</strong></div>
    </div>

    <div class="bn-intervals">
      <button
        v-for="item in primaryIntervals"
        :key="item.id"
        type="button"
        :class="{ on: interval === item.id }"
        @click="chooseInterval(item.id)"
      >{{ item.label }}</button>
      <button type="button" :class="{ on: panelOpen || !primaryIds.includes(interval) }" @click="openPanel">
        {{ customLabel }}
      </button>
    </div>

    <div v-if="panelOpen" class="bn-interval-panel">
      <div class="bn-interval-head">
        <strong>选择周期</strong>
        <span>点周期立刻切换；勾选可放进顶栏（最多 8 个）</span>
      </div>
      <div class="bn-more">
        <button
          v-for="item in KLINE_INTERVALS"
          :key="item.id"
          type="button"
          class="bn-interval-pick"
          :class="{ on: interval === item.id, fav: draftPrimary.includes(item.id) }"
          @click="pickAndClose(item.id)"
        >
          {{ item.label }}
          <em
            :class="{ on: draftPrimary.includes(item.id) }"
            @click.stop="toggleFavorite(item.id)"
          >{{ draftPrimary.includes(item.id) ? "★" : "☆" }}</em>
        </button>
      </div>
      <div class="bn-interval-actions">
        <button type="button" class="bn-ghost" @click="panelOpen = false">取消</button>
        <button type="button" class="bn-solid" @click="savePrimary">保存顶栏</button>
      </div>
    </div>

    <div class="bn-ma-bar">
      <button
        v-for="item in MA_OPTIONS"
        :key="item.period"
        type="button"
        :class="{ on: enabledMa.includes(item.period) }"
        :style="{ '--ma': item.color }"
        @click="toggleMa(item.period)"
      >
        MA{{ item.period }}
        <small v-if="enabledMa.includes(item.period)">{{ formatPrice(latestMa.find((row) => row.period === item.period)?.value) }}</small>
      </button>
    </div>

    <div class="bn-chart-body">
      <div v-if="loading && !payload" class="bn-empty"><strong>加载中</strong><p>正在拉取 K 线</p></div>
      <p v-else-if="error" class="bn-banner">{{ error }}</p>
      <v-chart v-else-if="payload?.candles?.length" class="bn-kline" :option="option" autoresize />
      <div v-else class="bn-empty"><strong>暂无数据</strong><p>换个周期试试</p></div>
      <span v-if="refreshing" class="bn-live">Live</span>
    </div>
  </div>
</template>
