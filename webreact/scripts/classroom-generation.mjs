import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

// Desktop-only generation is hosted by the Web development server. A hardware
// broker, WebGL, model download and a second browser window are all optional.
const local = new Set(["localhost", "127.0.0.1", "[::1]"]);
const endpoint = "/__classroom/lesson";
const maximum = 24 * 1024;
const experiments = "virtual:hewan-experiments";

function permitted(req) {
  try {
    const url = new URL("http://" + req.headers.host);
    return local.has(url.hostname) && req.headers.host === url.host &&
      req.headers.origin === url.origin && req.headers["x-classroom-action"] === "generate";
  } catch { return false; }
}

async function readBody(req) {
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    if ((length += chunk.length) > maximum) throw Object.assign(Error("材料过长，请截取关键段落。"), { status: 413 });
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

export function classroomGeneration() {
  let root;
  return {
    name: "hewan-local-classroom",
    // Reuse the site's WebGL runtime when resolving the shared rig outside
    // webreact. A separately installed terminal is not required to build it.
    config: () => ({ resolve: { dedupe: ["three"] } }),
    configResolved(config) { root = config.root; },
    resolveId(id) { if (id === experiments) return "\0" + id; },
    async load(id) {
      if (id !== "\0" + experiments) return;
      // Only fixed lesson data goes to the static site. The course compiler,
      // filesystem and configured model provider stay on the development host.
      const source = pathToFileURL(resolve(root, "../iot-lab/study-generator.mjs"));
      const { simulationStudy, classroomReadings } = await import(source.href);
      const lessons = ["欧姆定律", "单摆周期", "滑动摩擦力", "二分查找"].map(topic => {
        const plan = simulationStudy({ topic, level: "start", notes: "" });
        if (!plan) throw Error("缺少内置课堂 " + topic);
        return { plan, readings: classroomReadings(plan) };
      });
      return "export default " + JSON.stringify(lessons);
    },
    configureServer(server) {
      let model, running;
      const load = subpath => import(/* @vite-ignore */ pathToFileURL(resolve(server.config.root, "..", subpath)).href);
      server.httpServer?.once("close", () => {
        running?.abort();
        model?.close();
      });
      server.middlewares.use(endpoint, async (req, res) => {
        const send = (code, body) => {
          if (res.destroyed || res.writableEnded) return;
          res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
          res.end(JSON.stringify(body));
        };
        if (req.method !== "POST") return send(405, { error: "请使用 POST。" });
        if (!permitted(req)) return send(403, { error: "仅限本机课堂使用。" });
        if (req.headers["content-type"]?.split(";")[0] !== "application/json") return send(415, { error: "请求格式不正确。" });
        if (Number(req.headers["content-length"]) > maximum) return send(413, { error: "材料过长。" });
        if (running) return send(429, { error: "另一堂课正在准备，稍后再试。" });
        const control = running = new AbortController();
        const cancel = () => control.abort();
        res.once("close", cancel);
        const signal = AbortSignal.any([control.signal, AbortSignal.timeout(150000)]);
        try {
          const { requestFor, generateStudy, classroomReadings } = await load("iot-lab/study-generator.mjs");
          let input;
          try { input = requestFor(await readBody(req)); }
          catch (error) {
            return send(error.status || 400, { error: error instanceof SyntaxError ? "请求格式不正确。" : error.message });
          }
          signal.throwIfAborted();
          // Match the island classroom. The offline solver never needs a
          // provider, and a failed gateway must not start another model.
          const complete = async task => {
            signal.throwIfAborted();
            model ??= process.env.IOT_STUDY_PROVIDER === "ollama"
              ? (await load("iot-lab/study-model.mjs")).localModel()
              : (await load("iot-lab/study-gateway.mjs")).gatewayModel();
            return model.complete(task);
          };
          const plan = await generateStudy(input, complete, signal);
          send(200, { plan, readings: classroomReadings(plan) });
        } catch (error) {
          const msg = signal.aborted ? "这次准备时间较长，请缩小课题再试。" :
            error.displayMessage || "课程生成暂不可用。仍可打开示例课程或已保存的课堂。";
          send(503, { error: msg });
        } finally {
          res.off("close", cancel);
          if (control === running) running = null;
        }
      });
    },
  };
}
