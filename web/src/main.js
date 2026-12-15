import { createApp } from "vue";
import App from "./App.vue";
import { router } from "./router.js";
import { startMarketThemeWatcher } from "./marketTheme.js";
import { applyTheme, loadThemeId } from "./theme.js";
import "./styles.css";

// 登录页也走同一套配色；没在「我的」里点选过深青时用中性默认。
applyTheme(loadThemeId(localStorage.getItem("lottery.theme")));
startMarketThemeWatcher();

createApp(App).use(router).mount("#app");

