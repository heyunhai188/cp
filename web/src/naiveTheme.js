import { computed } from "vue";
import { darkTheme } from "naive-ui";
import { marketTheme } from "./marketTheme.js";
import { activeThemeId } from "./theme.js";

const PALETTES = {
  neutral: { primary: "#1e4d7b", dark: "#b7cbe2", hover: "#173f66", pressed: "#122f4c" },
  "data-teal": { primary: "#0f6b5c", dark: "#8ed4c4", hover: "#0c5a4e", pressed: "#08483e" },
  classic: { primary: "#7a3e9d", dark: "#e0b7ee", hover: "#68348a", pressed: "#542a70" },
  "sport-red": { primary: "#c23b32", dark: "#f0b0a8", hover: "#a8322b", pressed: "#8a2822" },
  "welfare-blue": { primary: "#2a62b0", dark: "#b7d0f5", hover: "#235396", pressed: "#1c457c" },
  emerald: { primary: "#1a7a58", dark: "#9ed9c0", hover: "#15664a", pressed: "#10523b" },
  "festive-red": { primary: "#c43138", dark: "#f3b4b4", hover: "#a8292f", pressed: "#8c2127" },
};

export const naiveTheme = computed(() => (marketTheme.value === "dark" ? darkTheme : null));

export const naiveThemeOverrides = computed(() => {
  const palette = PALETTES[activeThemeId.value] || PALETTES.neutral;
  const accent = marketTheme.value === "dark" ? palette.dark : palette.primary;
  return {
    common: {
      primaryColor: accent,
      primaryColorHover: palette.hover,
      primaryColorPressed: palette.pressed,
      primaryColorSuppl: accent,
      borderRadius: "10px",
      fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei UI", "Microsoft YaHei", sans-serif',
    },
  };
});
