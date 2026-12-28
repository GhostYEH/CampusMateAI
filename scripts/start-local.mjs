import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const python = join(root, "backend/.venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
const host = "127.0.0.1";
const url = port => "http://" + host + ":" + port;
const env = process.env;

export function readConfig(input) {
  const ports = {};
  for (const [name, fallback] of Object.entries({ WEB: 5174, BACKEND: 8000, IOT: 18947, WORLD: 18948 })) {
    const key = "CAMPUSMATE_" + name + "_PORT";
    const port = Number(input[key] || fallback);
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error(key + " 端口无效");
    if (Object.values(ports).includes(port)) throw Error("服务端口不能重复 " + port);
    ports[name] = port;
  }
  const mode = (input.CAMPUSMATE_IOT_MODE || "simulate").trim().toLowerCase();
  if (!["simulate", "usb", "hardware"].includes(mode)) throw Error("CAMPUSMATE_IOT_MODE 仅支持 simulate、usb 或 hardware");
  const device = input.CAMPUSMATE_IOT_DEVICE?.trim();
  if (mode === "hardware" && !device) throw Error("无线模式需要 CAMPUSMATE_IOT_DEVICE 指定本机专用网络 IPv4 地址");
  return { ...ports, mode, device };
}

function prerequisites() {
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (major < 22 || (major === 22 && minor < 19)) throw Error("请安装 Node.js 22.19 或更高版本");
  if (!existsSync(python)) throw Error("请先按 README 初始化 backend/.venv");
  for (const file of ["webreact/node_modules/vite/bin/vite.js", "iot-lab/node_modules/aedes/package.json",
    "iot-lab/node_modules/mqtt/package.json", "iot-lab/node_modules/ws/package.json", "iot-lab/node_modules/three/package.json",
    "world-design-app/server.js", "iot-lab/start.mjs"]) {
    if (!existsSync(join(root, file))) throw Error("缺少 " + file + "，请按 README 初始化依赖");
  }
  const result = spawnSync(python, ["-B", "-c", "import fastapi,uvicorn"], { stdio: "inherit", windowsHide: true });
  if (result.status !== 0) throw Error("请检查后端 Python 依赖");
}

function portAvailable(port) {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", error => error.code === "EADDRINUSE" ? resolve(false) : reject(error));
    probe.listen(port, host, () => probe.close(() => resolve(true)));
  });
}

async function ready(service) {
  try {
    const res = await fetch(url(service.port) + service.path, { redirect: "error", signal: AbortSignal.timeout(2000) });
    return res.ok && await service.validate(res);
  } catch { return false; }
}

export function services({ WEB, BACKEND, IOT, WORLD, mode, device }) {
  const modeArgs = mode === "hardware" ? ["--device", device] : mode === "usb" ? [] : ["--simulate"];
  return [
    {
      name: "FastAPI", dir: "backend", port: BACKEND, path: "/api/v1/health",
      bin: python, args: ["-B", "-m", "uvicorn", "app.main:app", "--host", host, "--port", String(BACKEND)],
      env: { RUST_ANYTHING_MODE: env.RUST_ANYTHING_MODE === "old" ? "old" : "new",
        AUTO_SEED_DEMO_USERS: env.CAMPUSMATE_AUTO_SEED_DEMO_USERS ?? env.AUTO_SEED_DEMO_USERS ?? "true" },
      validate: async res => (await res.json()).status === "ok",
    },
    {
      name: "河湾课程生成", dir: "world-design-app", port: WORLD, path: "/api/health",
      args: ["server.js"], env: { HOST: host, PORT: String(WORLD) },
      validate: async res => (await res.json()).service === "world-design-app",
    },
    {
      name: "河湾物联网课堂", dir: "iot-lab", port: IOT, path: "/api/lab",
      args: ["start.mjs", ...modeArgs, "--no-open"],
      env: { IOT_PORT: String(IOT), IOT_EMBED_ORIGIN: url(WEB) + " http://localhost:" + WEB },
      validate: async res => {
        const info = await res.json();
        const csp = res.headers.get("content-security-policy") || "";
        return info.name === "hewang-iot-lab-v2" && info.simulation === (mode === "simulate") &&
          info.wireless === (mode !== "usb") && csp.split(/\s+/).includes(url(WEB));
      },
    },
    {
      name: "Web", dir: "webreact", port: WEB, path: "/",
      args: ["node_modules/vite/bin/vite.js", "--host", host, "--port", String(WEB), "--strictPort"],
      env: { VITE_BACKEND_PORT: String(BACKEND), VITE_HEWAN_CLASSROOM_URL: url(IOT), VITE_HEWAN_STUDIO_URL: url(WORLD) },
      validate: async res => (await res.text()).includes("<title>CampusMate AI</title>"),
    },
  ];
}

async function main() {
  const action = process.argv[2] || "start";
  if (!["doctor", "start"].includes(action)) throw Error("用法 node scripts/start-local.mjs [doctor|start]");
  const config = readConfig(env);
  prerequisites();
  const active = services(config);
  for (const svc of active) {
    if (await portAvailable(svc.port)) continue;
    if (svc.dir === "iot-lab" && config.mode !== "hardware" && await ready(svc)) {
      svc.reuse = true;
    } else if (svc.dir === "webreact" && config.BACKEND === 8000 && config.IOT === 18947 &&
               config.WORLD === 18948 && config.WEB === 5174 && await ready(svc)) {
      const page = await fetch(url(svc.port) + "/inquiry.html", { redirect: "error", signal: AbortSignal.timeout(2000) });
      svc.reuse = page.ok && (await page.text()).includes("在线探究课堂");
    }
    if (!svc.reuse) throw Error(svc.name + " 端口已占用或配置不匹配 " + svc.port);
  }
  if (action === "doctor") {
    for (const svc of active) console.log(svc.name, svc.port, svc.reuse ? "可复用" : "可启动");
    return;
  }
  if (env.RUST_ANYTHING_MODE !== "old") {
    const setup = spawnSync(python, ["-B", "scripts/build_native.py", "--ensure"], {
      cwd: join(root, "backend"), stdio: "inherit", windowsHide: true,
    });
    if (setup.status !== 0) throw Error("后端原生扩展准备失败，请检查工具链或使用 RUST_ANYTHING_MODE=old");
  }
  const children = new Set();
  let stopping = false;
  let failure;
  function stop() {
    stopping = true;
    for (const child of children) if (!child.killed) child.kill();
  }
  function launch(svc) {
    const child = spawn(svc.bin || process.execPath, svc.args, {
      cwd: join(root, svc.dir), windowsHide: true, stdio: "inherit", env: { ...env, ...svc.env },
    });
    children.add(child);
    const ended = reason => {
      children.delete(child);
      if (!stopping) {
        failure = Error(svc.name + " 意外停止 " + reason);
        stop();
      }
    };
    child.once("error", ended);
    child.once("exit", (code, signal) => ended(signal || code));
  }
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  if (process.send) {
    process.on("message", message => { if (message === "stop") stop(); });
    process.once("disconnect", stop);
    process.channel.unref();
  }
  try {
    for (const svc of active) {
      if (stopping) break;
      if (!svc.reuse) launch(svc);
      const deadline = Date.now() + 90000;
      while (!stopping && !(await ready(svc))) {
        if (Date.now() > deadline) throw Error(svc.name + " 启动超时");
        await pause(300);
      }
      if (!stopping) console.log(svc.name, url(svc.port), svc.reuse ? "已复用" : "已启动");
    }
    if (!stopping) {
      console.log("打开", url(config.WEB) + "/classroom", "按 Ctrl+C 停止本次启动的服务");
      process.send?.("ready");
      while (!stopping) await pause(250);
    }
    if (failure) throw failure;
  } finally { stop(); }
}

if (import.meta.main) main().catch(error => { console.error(error.message); process.exitCode = 1; });
