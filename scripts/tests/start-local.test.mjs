import test from "node:test";
import assert from "node:assert/strict";
import { readConfig, services } from "../start-local.mjs";

test("the local application has four services, with simulation enabled by default", () => {
  const stack = services(readConfig({}));
  assert.deepEqual(stack.map(s => s.dir), ["backend", "world-design-app", "iot-lab", "webreact"]);
  assert.deepEqual(stack.map(s => s.port), [8000, 18948, 18947, 5174]);
  assert.ok(stack[2].args.includes("--simulate"));
});

test("custom origins agree across the classroom, proxy and browser", async () => {
  const [, studio, lab, web] = services(readConfig({
    CAMPUSMATE_WEB_PORT: "15000", CAMPUSMATE_BACKEND_PORT: "15001",
    CAMPUSMATE_WORLD_PORT: "15002", CAMPUSMATE_IOT_PORT: "15003",
  }));
  assert.equal(web.env.VITE_BACKEND_PORT, "15001");
  assert.equal(web.env.VITE_HEWAN_CLASSROOM_URL, "http://127.0.0.1:" + lab.port);
  assert.equal(web.env.VITE_HEWAN_STUDIO_URL, "http://127.0.0.1:" + studio.env.PORT);
  assert.equal(lab.env.IOT_EMBED_ORIGIN, "http://127.0.0.1:15000 http://localhost:15000");
  const response = csp => Response.json({ name: "hewang-iot-lab-v2", wireless: true, simulation: true },
    { headers: { "Content-Security-Policy": "frame-ancestors 'self' " + csp } });
  assert.ok(await lab.validate(response(lab.env.IOT_EMBED_ORIGIN)));
  assert.equal(await lab.validate(response("http://localhost:5174")), false);
});

test("invalid ports and modes are rejected before any service starts", () => {
  for (const value of ["8000", "0", "1.5", "65536", "abc"]) {
    assert.throws(() => readConfig({ CAMPUSMATE_WEB_PORT: value }));
  }
  for (const value of ["hardware", "unknown"]) {
    assert.throws(() => readConfig({ CAMPUSMATE_IOT_MODE: value }));
  }
  const [, , usb] = services(readConfig({ CAMPUSMATE_IOT_MODE: "usb" }));
  assert.deepEqual(usb.args, ["start.mjs", "--no-open"]);
});
