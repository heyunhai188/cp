// 识别全程在浏览器内完成。图片只留在内存里，识别结束就释放，不上传，也不写入本地存储。
// 语言模型和识别内核首次从 jsDelivr 下载；票面图片不会发出去。
import { parseTicketText } from "../../src/ssqCheck.js";
import workerUrl from "tesseract.js/dist/worker.min.js?url";

const MAX_EDGE = 1600;

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("这张图片无法读取，请改用手动输入"));
    image.src = url;
  });
}

// 票面文字不需要原图那么大，缩小后识别更快，手机上也更不容易卡住。
function downscale(image) {
  const longest = Math.max(image.naturalWidth, image.naturalHeight) || 1;
  const scale = Math.min(1, MAX_EDGE / longest);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

async function readQrText(image) {
  try {
    const { BrowserQRCodeReader } = await import("@zxing/browser");
    const reader = new BrowserQRCodeReader();
    const result = await reader.decodeFromImageElement(image);
    if (typeof result?.getText === "function") return result.getText();
    return result?.text || "";
  } catch {
    // 没有二维码，或二维码解不出来。交给票面文字识别。
    return "";
  }
}

async function recognizeText(image) {
  const { createWorker } = await import("tesseract.js");
  // worker 用本站文件，避免被页面的内容安全策略拦住。模型仍按需下载。
  const worker = await createWorker("chi_sim+eng", 1, {
    workerPath: workerUrl,
    workerBlobURL: false,
  });
  try {
    const recognized = await worker.recognize(downscale(image));
    return recognized?.data?.text || "";
  } finally {
    await worker.terminate();
  }
}

// 先读二维码。只有期号和号码都在明文里才直接采用；否则改识别票面文字。
export async function scanTicketImage(file) {
  if (!file || !String(file.type || "").startsWith("image/")) {
    return { issue: "", bets: [], warnings: ["请选择彩票照片"], note: "" };
  }
  const url = URL.createObjectURL(file);
  try {
    const image = await loadImage(url);
    const qrText = await readQrText(image);
    const fromQr = qrText ? parseTicketText(qrText) : null;
    if (fromQr?.useful) {
      return { ...fromQr, note: "已从二维码读出期号和号码，请核对后再计算。" };
    }

    let ocrText = "";
    try {
      ocrText = await recognizeText(image);
    } catch {
      const warnings = ["文字识别模型下载失败，请改用手动输入"];
      if (qrText) warnings.unshift("二维码里没有可读号码，已改为识别票面");
      return {
        issue: fromQr?.issue || "",
        bets: fromQr?.bets || [],
        warnings: [...warnings, ...(fromQr?.warnings || [])],
        note: "",
      };
    }

    const fromOcr = parseTicketText(ocrText);
    const warnings = [];
    if (qrText) warnings.push("二维码里没有可读号码，已改为识别票面");
    warnings.push(...fromOcr.warnings);
    const note = fromOcr.useful
      ? "已识别票面，请核对号码后再计算。"
      : "票面没有识别全，请对照彩票改下面的号码。";
    return { ...fromOcr, warnings, note };
  } finally {
    URL.revokeObjectURL(url);
  }
}
