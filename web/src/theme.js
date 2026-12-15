import { ref } from "vue";

// 配色按登录账号保存在当前设备。默认是中性色，深青只在「我的」里点选后才出现。
export const DEFAULT_THEME = "neutral";
export const THEME_EXPLICIT_KEY = "lottery.theme.explicit";
export const activeThemeId = ref(DEFAULT_THEME);

export const THEMES = [
  { id: "neutral", name: "默认", note: "纸白底，墨蓝强调", swatch: "linear-gradient(135deg, #fffcf8, #e7eef5 55%, #1e4d7b)" },
  { id: "data-teal", name: "深青", note: "只换强调色", swatch: "linear-gradient(135deg, #f4fffb, #e5f5f1 55%, #0f6b5c)" },
  { id: "classic", name: "经典紫", note: "只换强调色", swatch: "linear-gradient(135deg, #fffafd, #f6eef9 55%, #7a3e9d)" },
  { id: "sport-red", name: "体彩红", note: "只换强调色", swatch: "linear-gradient(135deg, #fff8f6, #fdecea 55%, #c23b32)" },
  { id: "welfare-blue", name: "福彩蓝", note: "只换强调色", swatch: "linear-gradient(135deg, #f7fbff, #e8f1fb 55%, #2a62b0)" },
  { id: "emerald", name: "翡翠绿", note: "只换强调色", swatch: "linear-gradient(135deg, #f4fff9, #e7f6ef 55%, #1a7a58)" },
  { id: "festive-red", name: "中国红", note: "只换强调色", swatch: "linear-gradient(135deg, #fff7f6, #fdeeee 55%, #c43138)" },
];

export function applyTheme(id) {
  const theme = THEMES.some((item) => item.id === id) ? id : DEFAULT_THEME;
  activeThemeId.value = theme;
  document.documentElement.dataset.theme = theme;
  return theme;
}

// 旧版本把深青写成了默认并可能已写入本地。没在「我的」里点选过的，回到中性默认。
export function loadThemeId(saved) {
  if (saved === "data-teal" && localStorage.getItem(THEME_EXPLICIT_KEY) !== "data-teal") return DEFAULT_THEME;
  return THEMES.some((item) => item.id === saved) ? saved : DEFAULT_THEME;
}

export function themeStorageKey(userId) {
  return `lottery.theme.user.${userId || "guest"}`;
}
