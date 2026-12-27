// Run the local inquiry classroom without a campus account or external services.
// Reuse a running classroom, and shut down only processes started here.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const origin = "http://127.0.0.1:5174";
const port = 18947;
const args = process.argv.slice(2);
const device = args.indexOf("--device");
const usb = args.includes("--usb");
const simulate = device < 0 && !usb;
if (device >= 0 && (usb || !args[device + 1])) throw new Error("请指定 --device 和本机的隔离热点地址，或单独使用 --usb。");
const reachable = url => fetch(url, { redirect: "error", signal: AbortSignal.timeout(1800) }).catch(() => null);
const existing = await reachable("http://127.0.0.1:" + port + "/api/lab");
const page = await reachable(origin + "/inquiry.html");
let lab, web;

async function close() {
  await Promise.all([web?.close(), lab?.close()]);
}

try {
  if (page && !(await page.text()).includes('content="Hewan Inquiry"')) throw new Error("5174 端口已被其他页面占用。");
  if (existing) {
    const info = await existing.json();
    if (info.name !== "hewang-iot-lab-v2" || Boolean(info.simulation) !== simulate || Boolean(info.wireless) !== !usb) {
      throw new Error("18947 端口已被其他服务或设备模式占用，请先关闭原课堂。");
    }
  } else {
    const app = await readFile(new URL("../../iot-lab/public/app.mjs", import.meta.url), "utf8").catch(() => "");
    if (!app) throw new Error("缺少河湾物联网实验室源码，请先准备 iot-lab 和 Godot 课堂资源，详见 docs/aiot-inquiry-classroom.md。");
    if (!app.includes("connectFocusCue(")) throw new Error("实验室尚未接入课堂提醒，请按 docs/aiot-inquiry-classroom.md 检查接入补丁。");
    process.env.IOT_EMBED_ORIGIN = origin + " http://localhost:5174";
    const { serve } = await import("../../iot-lab/start.mjs");
    lab = await serve(port, usb ? null : simulate ? { host: "127.0.0.1", port: 0, simulate } :
      { host: args[device + 1], port: Number(process.env.IOT_DEVICE_PORT || 18884), key: process.env.HEWAN_DEVICE_KEY || undefined });
    if (device >= 0) {
      console.log("仅在可信隔离热点使用。设备端口", lab.device.port);
      if (!process.env.HEWAN_DEVICE_KEY) console.log("本次配对码仅用于开发板配置，请勿录屏", lab.device.key);
    }
  }
  if (!page) {
    web = await createServer({
      root: fileURLToPath(new URL("../", import.meta.url)),
      cacheDir: "node_modules/.vite-inquiry",
      optimizeDeps: { entries: ["inquiry.html"], include: ["@mediapipe/tasks-vision"] },
      server: { host: "127.0.0.1", strictPort: true, port: 5174 },
    });
    await web.listen();
  }
  const url = origin + "/inquiry.html";
  console.log("河湾学苑 · 在线自学课堂", url, simulate ? "固件仿真" : usb ? "USB 连接" : "无线连接");
  if (args.includes("--open") && !args.includes("--no-open")) {
    if (web) {
      web.config.server.open = "/inquiry.html";
      web.openBrowser();
    } else {
      const { spawn } = await import("node:child_process");
      const opener = process.platform === "win32" ? "explorer.exe" : process.platform === "darwin" ? "open" : "xdg-open";
      const tab = spawn(opener, [url], { detached: true, stdio: "ignore", windowsHide: true });
      tab.once("error", () => console.log("请手动打开", url));
      tab.unref();
    }
  }
  if (lab || web) {
    console.log("按 Ctrl+C 停止本窗口启动的服务。");
    process.once("SIGINT", close);
    process.once("SIGTERM", close);
  }
} catch (error) {
  await close();
  throw error;
}
