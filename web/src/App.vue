<script setup>
import { dateZhCN, NConfigProvider, zhCN } from "naive-ui";
import { naiveTheme, naiveThemeOverrides } from "./naiveTheme.js";
</script>

<template>
  <n-config-provider :locale="zhCN" :date-locale="dateZhCN" :theme="naiveTheme" :theme-overrides="naiveThemeOverrides">
    <RouterView />
  </n-config-provider>
</template>
