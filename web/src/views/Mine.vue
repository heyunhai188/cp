<script setup>
// 我的：改密码、换主题；有行情权限时显示「行情」入口，超级管理员另有管理中心。
import { ref } from "vue";
import { request } from "../api.js";
import { session } from "../session.js";
import { marketTheme, applyMarketTheme } from "../marketTheme.js";
import { applyTheme, DEFAULT_THEME, THEMES, THEME_EXPLICIT_KEY, themeStorageKey } from "../theme.js";

const oldPassword = ref("");
const newPassword = ref("");
const again = ref("");
const message = ref("");
const error = ref("");
const saving = ref(false);
const activeTheme = ref(document.documentElement.dataset.theme || DEFAULT_THEME);

function chooseTheme(theme) {
  activeTheme.value = applyTheme(theme.id);
  localStorage.setItem(THEME_EXPLICIT_KEY, theme.id);
  localStorage.setItem(themeStorageKey(session.user?.id), theme.id);
}

function chooseAppearance(mode) {
  applyMarketTheme(mode);
}

async function changePassword() {
  error.value = "";
  message.value = "";
  if (newPassword.value !== again.value) {
    error.value = "两次输入的新密码不一致";
    return;
  }
  saving.value = true;
  try {
    await request("/api/me/password", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ oldPassword: oldPassword.value, newPassword: newPassword.value }),
    });
    session.user.mustChangePassword = false;
    oldPassword.value = "";
    newPassword.value = "";
    again.value = "";
    message.value = "密码已修改";
  } catch (err) {
    error.value = err.message || "修改失败";
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <header class="page-hero">
    <p class="eyebrow">当前账号</p>
    <h1>{{ session.user?.username }}</h1>
    <p class="lede">{{ session.user?.roleName }}</p>
    <div class="mine-permissions" aria-label="当前账号权限">
      <span>{{ session.user?.canManage ? "超级管理员" : session.user?.canOperate ? "可操作数据" : "只读查看" }}</span>
      <span>{{ session.user?.canPlay ? "可模拟试玩" : "无试玩权限" }}</span>
      <span v-if="session.user?.canPrices">可查看行情</span>
    </div>
  </header>
  <section v-if="session.user?.mustChangePassword" class="panel password-required" role="status">
    <strong>请先设置新密码</strong>
    <p>这是管理员提供的一次性临时密码。修改完成前，其他页面和操作暂不可用。</p>
  </section>
  <nav v-if="!session.user?.mustChangePassword && (session.user?.canManage || session.user?.canPrices)" class="mine-list">
    <RouterLink v-if="session.user?.canPrices" to="/prices">行情</RouterLink>
    <RouterLink v-if="session.user?.canManage" to="/manage">管理中心</RouterLink>
  </nav>
  <form class="panel" @submit.prevent="changePassword">
    <h2>{{ session.user?.mustChangePassword ? "设置新密码" : "修改密码" }}</h2>
    <p v-if="session.user?.mustChangePassword" class="quiet">新密码不能与临时密码相同。保存后即可继续使用网站。</p>
    <p v-if="error" class="banner">{{ error }}</p>
    <p v-if="message" class="quiet">{{ message }}</p>
    <label>原密码
      <input v-model="oldPassword" type="password" autocomplete="current-password" required>
    </label>
    <label>新密码
      <input v-model="newPassword" type="password" autocomplete="new-password" minlength="6" required>
    </label>
    <label>再输入一次
      <input v-model="again" type="password" autocomplete="new-password" minlength="6" required>
    </label>
    <button class="btn gold" type="submit" :disabled="saving">保存新密码</button>
  </form>
  <section class="panel">
    <h2>浅色 / 深色</h2>
    <p class="quiet">北京时间 6:00–18:00 用浅色，18:00 后用深色。在这里手动切换会保留到下一次自动切换。</p>
    <div class="appearance-switch">
      <button type="button" :class="{ selected: marketTheme === 'light' }" @click="chooseAppearance('light')">浅色</button>
      <button type="button" :class="{ selected: marketTheme === 'dark' }" @click="chooseAppearance('dark')">深色</button>
    </div>
  </section>
  <section class="panel">
    <h2>页面主题</h2>
    <p class="quiet">浅色是纸白，深色是夜墨。这里只换强调色和开奖球，保存在这台设备的当前账号。</p>
    <div class="theme-choices">
      <button v-for="theme in THEMES" :key="theme.id" class="theme-option" :class="{ selected: activeTheme === theme.id }" type="button" @click="chooseTheme(theme)">
        <i :style="{ background: theme.swatch }" aria-hidden="true"></i>
        <span><b>{{ theme.name }}</b><small>{{ theme.note }}</small></span>
        <em v-if="activeTheme === theme.id" aria-label="已选中">✓</em>
      </button>
    </div>
  </section>
</template>
