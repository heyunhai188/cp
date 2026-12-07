import { createApp } from "vue";
import App from "./App.vue";
import { router } from "./router.js";
import { applyTheme, DEFAULT_THEME } from "./theme.js";
import "./styles.css";

// 登录页也走同一套默认主题；有本地记录时优先用记录。
applyTheme(localStorage.getItem("lottery.theme") || DEFAULT_THEME);

createApp(App).use(router).mount("#app");

