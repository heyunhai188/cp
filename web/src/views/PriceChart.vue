<script setup>
// K 线详情：整页参考币安 App 深色交易页。
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { use } from "echarts/core";
import { CanvasRenderer } from "echarts/renderers";
import { CandlestickChart, BarChart, LineChart } from "echarts/charts";
import { DataZoomComponent, GridComponent, LegendComponent, TooltipComponent } from "echarts/components";
import VChart from "vue-echarts";
import { request } from "../api.js";
import { marketTheme, toggleMarketTheme } from "../marketTheme.js";

use([CanvasRenderer, CandlestickChart, BarChart, LineChart, GridComponent, TooltipComponent, DataZoomComponent, LegendComponent]);

const INTERVALS = [
  { id: "1m", label: "1分" },
  { id: "3m", label: "3分" },
  { id: "5m", label: "5分" },
  { id: "15m", label: "15分" },
  { id: "1h", label: "1时" },
  { id: "4h", label: "4时" },
  { id: "1d", label: "1天" },
  { id: "1w", label: "1周" },
  { id: "1M", label: "1月" },
];

const MA_OPTIONS = [
  { period: 10, color: "#f0b90b" },
  { period: 20, color: "#c994ff" },
  { period: 50, color: "#1e80ff" },
];

const PRIMARY = ["15m", "1h", "4h", "1d", "1w"];
const INTERVAL_KEY = "prices.kline";
const MA_KEY = "prices.kline.ma";

const route = useRoute();
const router = useRouter();
const symbol = computed(() => String(route.params.symbol || "").toUpperCase());
const interval = ref(localStorage.getItem(INTERVAL_KEY) || "15m");
const enabledMa = ref(readMa());
const moreOpen = ref(false);
const loading = ref(false);
const refreshing = ref(false);
const error = ref("");
const payload = ref(null);
let timer = null;
let loadToken = 0;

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
const primaryIntervals = computed(() => INTERVALS.filter((item) => PRIMARY.includes(item.id)));
const moreIntervals = computed(() => INTERVALS.filter((item) => !PRIMARY.includes(item.id)));
const moreLabel = computed(() => moreIntervals.value.find((item) => item.id === interval.value)?.label || "更多");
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
        const candle = params?.find((item) => item.seriesType === "candlestick");
        const volume = params?.find((item) => item.seriesType === "bar");
        const mas = (params || []).filter((item) => item.seriesType === "line");
        if (!candle) return "";
        const [open, close, low, high] = candle.data;
        const lines = [
          candle.axisValueLabel,
          `开 ${formatPrice(open)}`,
          `高 ${formatPrice(high)}`,
          `低 ${formatPrice(low)}`,
          `收 ${formatPrice(close)}`,
        ];
        for (const row of mas) {
          if (row.data == null) continue;
          lines.push(`${row.marker}${row.seriesName} ${formatPrice(row.data)}`);
        }
        if (volume) lines.push(`量 ${formatVolume(volume.data?.value ?? volume.data)}`);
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
        fillerColor: "rgba(240,185,11,0.18)",
        handleStyle: { color: "#f0b90b" },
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
  if (span === "15m") return 10000;
  if (span === "1h" || span === "4h") return 15000;
  return 45000;
}

function formatAxis(timestamp, span) {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "";
  const part = (value) => String(value).padStart(2, "0");
  if (span === "1d" || span === "1w" || span === "1M") return `${part(date.getMonth() + 1)}-${part(date.getDate())}`;
  if (span === "1h" || span === "4h") return `${part(date.getMonth() + 1)}-${part(date.getDate())} ${part(date.getHours())}:00`;
  return `${part(date.getHours())}:${part(date.getMinutes())}`;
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
  interval.value = id;
  localStorage.setItem(INTERVAL_KEY, id);
  moreOpen.value = false;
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
      <button type="button" class="bn-theme-btn" @click="toggleMarketTheme">{{ marketTheme === "dark" ? "浅色" : "深色" }}</button>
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
      <button type="button" :class="{ on: moreOpen || moreIntervals.some((item) => item.id === interval) }" @click="moreOpen = !moreOpen">
        {{ moreLabel }}
      </button>
    </div>
    <div v-if="moreOpen" class="bn-more">
      <button
        v-for="item in moreIntervals"
        :key="item.id"
        type="button"
        :class="{ on: interval === item.id }"
        @click="chooseInterval(item.id)"
      >{{ item.label }}</button>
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
