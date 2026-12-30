// Private local demonstration. The website uses its normal FastAPI contracts,
// with disposable in-memory data and the existing MicroPython firmware simulator.
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { createServer as reservePort } from "node:net";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const root = fileURLToPath(new URL("../../", import.meta.url));
const host = "127.0.0.1";
const python = process.env.PYTHON_BIN || join(root, "backend/.venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
const apiMain = `
import sys, threading, uvicorn
from app.core.config import get_settings
from app.services.container import reset_container_for_tests
from app.main import app
app.state.container = reset_container_for_tests(get_settings())
config = uvicorn.Config(app, host="127.0.0.1", port=0, lifespan="off", log_level="error")
server = uvicorn.Server(config)
def stop_with_parent():
    sys.stdin.read()
    server.should_exit = True
threading.Thread(target=stop_with_parent, daemon=True).start()
sock = config.bind_socket()
print("DESK_PORT", sock.getsockname()[1])
server.run(sockets=[sock])
`;

async function backendPort(api) {
  const ready = Promise.withResolvers();
  let output = "";
  const timer = setTimeout(() => ready.reject(Error("临时自习服务启动超时。")), 60000);
  api.stdout.on("data", data => {
    output = (output + data).slice(-4096);
    const port = /DESK_PORT (\d+)\r?\n/.exec(output)?.[1];
    if (port) ready.resolve(port);
  });
  api.once("error", ready.reject);
  api.once("exit", () => ready.reject(Error("临时自习服务未启动，请检查后端 Python 环境。")));
  try { return await ready.promise; } finally { clearTimeout(timer); }
}

export async function startDesk() {
  if (!process.env.PYTHON_BIN && !existsSync(python)) throw Error("请先按项目说明安装 backend/.venv。");
  const api = spawn(python, ["-B", "-u", "-c", apiMain], {
    cwd: join(root, "backend"), windowsHide: true, stdio: ["pipe", "pipe", "inherit"],
    env: { ...process.env, APP_ENV: "test", JWT_SECRET: randomUUID(), AUTO_SEED_DEMO_USERS: "false",
      DATABASE_URL: "sqlite:///:memory:", LLM_PROVIDER: "none", LOG_REQUESTS: "false", AGENT_ALLOW_MOCK_PROVIDERS: "true" },
  });
  let reservation, web, lab, closing;
  const close = () => closing ??= (async () => {
    if (reservation?.listening) reservation.close();
    const exited = api.exitCode === null && api.pid ? once(api, "exit") : null;
    api.stdin.end();
    const timer = setTimeout(() => { if (exited && api.exitCode === null) api.kill(); }, 3500);
    try { await Promise.all([exited, web?.close(), lab?.close()]); } finally { clearTimeout(timer); }
  })();
  try {
    process.env.VITE_BACKEND_PORT = await backendPort(api);
    reservation = reservePort().listen(0, host);
    await once(reservation, "listening");
    const port = reservation.address().port;
    const origin = "http://" + host + ":" + port;
    process.env.IOT_EMBED_ORIGIN = origin;
    process.env.PYTHON_BIN = python;
    const { serve } = await import("../../iot-lab/start.mjs");
    lab = await serve(0, { host, port: 0, simulate: true });
    process.env.VITE_HEWAN_CLASSROOM_URL = lab.url;
    process.env.VITE_API_BASE_URL = "/api/v1";
    process.env.VITE_STUDY_DESK = "simulate";
    web = await createServer({
      root: join(root, "webreact"), envFile: false, logLevel: "error", cacheDir: "node_modules/.vite-desk",
      server: { host, port, strictPort: true, hmr: false, cors: false },
      plugins: [{
        name: "study-desk-return",
        transformIndexHtml(_, ctx) {
          if (ctx.path !== "/index.html") return;
          return [{ tag: "style", children: "#demo-return{position:fixed;bottom:12px;right:12px;z-index:80;font:600 12px/1.5 system-ui;color:white;background:#145d52;border-radius:20px;padding:7px 14px;text-decoration:none}@media(max-width:760px){#demo-return{top:15px;left:12px;right:auto;bottom:auto}}" },
            { tag: "a", attrs: { href: "/study-desk.html", id: "demo-return" },
            children: "仿真 · 返回入口", injectTo: "body" }];
        },
      }],
    });
    await new Promise(resolve => reservation.close(resolve));
    await web.listen();
    api.once("exit", () => { if (!closing) void close(); });
    return { origin, url: origin + "/study-desk.html", lab, close };
  } catch (error) {
    await close();
    throw error;
  }
}

if (import.meta.main) {
  const demo = await startDesk();
  console.log("学习旋钮 · 固件仿真  " + demo.url);
  console.log("演示账号和自习库临时运行。按 Ctrl+C 停止。");
  process.once("SIGINT", demo.close);
  process.once("SIGTERM", demo.close);
  if (!process.argv.includes("--no-open")) {
    const command = process.platform === "win32" ? "explorer.exe" : process.platform === "darwin" ? "open" : "xdg-open";
    spawn(command, [demo.url], { windowsHide: true, stdio: "ignore" }).on("error", () => console.log("请手动打开上方本机链接。"));
  }
}
