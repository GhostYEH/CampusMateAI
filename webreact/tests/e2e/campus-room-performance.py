"""Hardware WebGL budgets for the production preview, with local student data."""
import base64
import os
import subprocess
from pathlib import Path
from statistics import median
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

from campus_fixture import ROOMS, fixture

BASE_URL = os.environ.get("WEB_BASE_URL", "http://127.0.0.1:5174")
CHROME = os.environ.get("WEB_CHROME_EXECUTABLE")
# draws/frame, live WebGL buffers, minimum and maximum ambient fps, max first submission (ms)
BUDGETS = {
    "login": (1, 3, 30, 66, 3000),
    "room": (35, 125, 18, 35, 3000),
    "garden": (130, 400, 18, 35, 4500),
    "sandbox": (850, 3300, 18, 35, 5000),
    "island": (80, 125, 30, 66, 3500),
    "grown": (160, 180, 30, 66, 3500),
}
CANVAS = {
    "login": ".liquidChrome-canvas", "room": ".room-world", "garden": ".academy-world",
    "sandbox": ".campus-canvas canvas", "island": ".island-landscape canvas",
}


def visit(page, route, scene):
    page.goto(f"{BASE_URL}/{route}", wait_until="domcontentloaded")
    wait_for_scene(page, scene)


def wait_for_scene(page, scene):
    page.wait_for_function("""id => {
        const latest = campusProbe.visits.at(-1);
        return latest?.id === id && latest.frames.length > 0;
    }""", arg=scene)


def frame_count(page):
    return page.evaluate("campusProbe.visits.at(-1).frames.length")


def check_paused(page, label):
    page.wait_for_timeout(350)
    count = frame_count(page)
    page.wait_for_timeout(480)
    assert frame_count(page) == count, f"{label} kept rendering"


def check_resume(page, action):
    count = frame_count(page)
    action()
    page.wait_for_function("n => campusProbe.visits.at(-1).frames.length > n", arg=count)


def check_room_colour(page, scene):
    """Catch uncoloured instanced geometry even when the sky and HUD still draw."""
    # The WebGL buffer is cleared after presentation. Sample the compositor
    # output in memory, away from the title, buttons, avatar and room guide.
    png = page.locator(".room-world").screenshot(scale="css")
    result = page.evaluate("""async data => {
        const image = new Image();
        image.src = 'data:image/png;base64,' + data;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = 160;
        canvas.height = 96;
        const ctx = canvas.getContext('2d', {willReadFrequently: true});
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        const pixels = ctx.getImageData(23, 35, 114, 22).data;
        let dark = 0, tinted = 0;
        const count = pixels.length / 4;
        for (let i = 0; i < pixels.length; i += 4) {
            const r = pixels[i], g = pixels[i+1], b = pixels[i+2];
            const brightest = Math.max(r,g,b);
            if (brightest < 25) dark++;
            if (brightest - Math.min(r,g,b) > 18) tinted++;
        }
        return {dark: dark/count, tinted: tinted/count};
    }""", base64.b64encode(png).decode("ascii"))
    assert result["dark"] < .55 and result["tinted"] > .21, (scene, result)


def measure(page, kind, start=0):
    limit, buffers, low, high, first_limit = BUDGETS[kind]
    name = "island" if kind == "grown" else kind
    if kind == "room":
        page.locator(".room-guide-portrait[data-live]").wait_for()
    if name == "island":
        page.locator(".island-landscape canvas[data-guide=flying]").wait_for()
    # Ignore entry motion, shader compilation, growth and shadow warmup.
    page.wait_for_timeout(1800 if kind in ("island", "grown", "sandbox") else 1100)
    offset = frame_count(page)
    page.wait_for_timeout(1250)
    data = page.locator(CANVAS[name]).evaluate("""(canvas, offset) => {
        const {visits, samples, antialias, renderer, lost} = campusProbe;
        const {id, frames, live} = visits.at(-1);
        return {
          id, samples, antialias, renderer, lost, live,
          first: frames[0].end, frames: frames.slice(offset).map(({start, draws, offscreen, gpuMs}) => ({start, draws, offscreen, gpuMs})),
          css: [canvas.clientWidth, canvas.clientHeight], size: [canvas.width, canvas.height],
        };
    }""", offset)
    if name in ("room", "island"):
        assert page.evaluate("campusProbe.contexts === 1 && !campusProbe.portraits.length")
        assert page.evaluate("campusProbe.copies > 0 && campusProbe.pinned === 0")
    scene = data["id"]
    frames = data["frames"]
    assert data["lost"] == 0 and data["antialias"] and data["samples"] >= 2, (scene, data)
    dpr = 1.5 if kind in ("room", "garden") else 1
    assert min(data["css"]) > 250, (scene, data["css"])
    assert all(abs(px - css * dpr) <= 1 for px, css in zip(data["size"], data["css"])), (scene, data)
    assert len(frames) > 2, (scene, frames)
    duration = frames[-1]["start"] - frames[0]["start"]
    fps = (len(frames) - 1) * 1000 / duration
    gpu = [f["gpuMs"] for f in frames if (f.get("gpuMs") or 0) > 0]
    assert len(gpu) >= len(frames) // 2, f"{scene} needs valid hardware GPU timestamps on {data['renderer']}"
    draws = max(f["draws"] for f in frames)
    if kind == "garden":
        # The teaching court and the campus share a shadow map. Check both
        # passes independently and keep the original per-frame mean budget.
        assert max(f["draws"] - f["offscreen"] for f in frames) <= 82
        assert 0 < max(f["offscreen"] for f in frames) <= 50
        assert sum(f["draws"] for f in frames) / len(frames) <= 105
    first = data["first"] - start
    label = "island (80)" if kind == "grown" else scene
    print(f"{label:12} {first:5.0f} ms first | {fps:4.1f} fps | peak {draws:4} draws | "
          f"GPU median {median(gpu):5.2f} ms | {data['live']['Buffer']:4} buffers | "
          f"{data['size']} MSAA x{data['samples']}", flush=True)
    assert 0 < first <= first_limit, (scene, first)
    assert low <= fps <= high, (scene, fps)
    assert draws <= limit and data["live"]["Buffer"] <= buffers, (scene, draws, data["live"])
    assert median(gpu) <= 1000 / 60, (scene, gpu)
    if kind == "room":
        check_room_colour(page, scene)


def model_bytes(page, expected, budget):
    resources = page.evaluate("""performance.getEntriesByType('resource')
        .filter(e => e.name.includes('/assets/campus/') && !e.name.includes('/heyu/') && /\\.(bin|glb)$/.test(e.name))
        .map(e => [e.name.split('/').pop(), e.encodedBodySize])""")
    assert len(resources) == expected and all(name.endswith(".bin") for name, _ in resources), resources
    size = sum(length for _, length in resources)
    assert 0 < size <= budget, size
    print(f"  {expected} compressed models, {size} bytes", flush=True)


def guide_bytes(page):
    entries = page.evaluate("""performance.getEntriesByType('resource')
        .filter(e => e.name.includes('/assets/campus/heyu/') && !e.name.endsWith('.svg'))
        .map(e => [e.name.split('/').pop(), e.encodedBodySize])""")
    size = sum(entry[1] for entry in entries)
    names = [entry[0] for entry in entries]
    assert len(entries) == 3 and names.count("Heyu.png") == 1, entries
    assert sum(name.endswith(".bin") for name in names) == 2, entries
    assert 0 < size < 1_500_000, entries
    return size


def check_model_fallback(page):
    def unavailable(route):
        route.fulfill(status=200, content_type="application/octet-stream", body=b"incomplete")

    page.route("**/assets/campus/**/*.bin", unavailable)
    try:
        visit(page, "courses", "lecture")
        names = page.evaluate("""performance.getEntriesByType("resource")
            .filter(r => r.name.endsWith(".glb")).map(r => r.name.split("/").pop()).sort()""")
        assert names == ["char-student-01.glb", "explorer_pack.glb"], names
        page.locator(".room-guide-portrait[data-live]").wait_for()
        assert page.evaluate("""performance.getEntriesByType("resource").some(e => e.name.endsWith("Heyu.moc3"))""")
    finally:
        page.unroute("**/assets/campus/**/*.bin", unavailable)
    print("  corrupt compressed assets recovered via original models", flush=True)


def check_live_guide(page):
    visit(page, "courses", "lecture")
    portrait = page.locator(".room-guide-portrait")
    page.locator('.room-guide-portrait[data-live="Read"]').wait_for()
    size = guide_bytes(page)
    page.locator('.room-pin[href="/tasks"]').hover()
    page.locator('.room-guide-portrait[data-live="point"]').wait_for()
    page.mouse.move(0, 0)
    page.locator(".room-world").focus()
    page.keyboard.down("ArrowUp")
    try:
        page.locator('.room-guide-portrait[data-live="flying"]').wait_for()
    finally:
        page.keyboard.up("ArrowUp")
    page.locator(".room-guide summary").click()
    page.locator(".room-guide-card").wait_for()
    page.locator('.room-guide-portrait[data-live="Greet"]').wait_for()
    page.keyboard.press("Escape")
    for route in ("tasks", "courses", "tasks", "courses"):
        page.locator(f'.room-pin[href="/{route}"]').evaluate("a => a.click()")
        wait_for_scene(page, ROOMS[route])
        page.locator(".room-guide-portrait[data-live]").wait_for()
    assert page.evaluate("campusProbe.contexts === 1 && campusProbe.copies === 1 && !campusProbe.pinned")
    assert guide_bytes(page) == size

    def resources():
        return page.evaluate("campusProbe.visits.at(-1).live")

    def show(value):
        page.evaluate("""value => {
            localStorage.setItem("campus_show_guide", String(value));
            window.dispatchEvent(new Event("campus-guide-change"));
        }""", value)

    active = resources()
    for _ in range(3):
        show(False)
        portrait.wait_for(state="detached")
        page.wait_for_function("n => campusProbe.visits.at(-1).live.Texture === n", arg=active["Texture"] - 1)
        assert resources()["Buffer"] == active["Buffer"] - 4
        show(True)
        page.locator(".room-guide-portrait[data-live]").wait_for()
        assert resources() == active
    assert guide_bytes(page) == size and page.evaluate("!campusProbe.pinned")
    print(f"  guide gestures, 4 live room changes, 3 release cycles, {size} bytes fetched once", flush=True)

    for width, height in ((320, 640), (390, 844), (844, 390)):
        page.set_viewport_size({"width": width, "height": height})
        page.locator(".room-guide summary").click()
        card = page.locator(".room-guide-card")
        card.wait_for()
        page.wait_for_timeout(300)
        assert card.evaluate("""e => {
            const r = e.getBoundingClientRect();
            const stage = e.closest('.room-stage').getBoundingClientRect();
            return r.left >= stage.left && r.right <= stage.right && r.top >= stage.top && r.bottom <= stage.bottom
                && [...e.querySelectorAll('a')].every(a => {
                    const b = a.getBoundingClientRect();
                    return a.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
                });
        }"""), (width, height, card.bounding_box())
        page.keyboard.press("Escape")
        card.wait_for(state="hidden")
    page.set_viewport_size({"width": 1440, "height": 900})
    print("  portrait and landscape guide links reachable", flush=True)


def check_static_guide(page):
    def unavailable(route):
        route.fulfill(status=200, content_type="image/png", body=b"incomplete")

    page.route("**/heyu/Heyu.png", unavailable)
    try:
        with page.expect_response("**/heyu/Heyu.png"):
            visit(page, "courses", "lecture")
        page.wait_for_timeout(400)
        assert page.locator(".room-guide-portrait img").evaluate(
            "e => e.naturalWidth > 0 && getComputedStyle(e).visibility === 'visible'")
        page.locator(".room-guide summary").click()
        page.locator(".room-guide-card").wait_for()
        page.keyboard.press("Escape")
        page.locator('.room-pin[href="/tasks"]').click()
        wait_for_scene(page, "board")
    finally:
        page.unroute("**/heyu/Heyu.png", unavailable)
    print("  missing atlas leaves the static portrait and room links usable", flush=True)


def check_switches(page):
    page.emulate_media(reduced_motion="reduce")
    visit(page, "study", "greenhouse")
    check_paused(page, "reduced-motion room")
    assert not page.evaluate("""performance.getEntriesByType("resource")
        .some(e => e.name.includes("/heyu/") && !e.name.endsWith(".svg"))""")
    history = {}
    for _ in range(4):
        for route in ("docs", "study"):
            page.locator(f'.room-pin[href="/{route}"]').evaluate("link => link.click()")
            wait_for_scene(page, ROOMS[route])
            snapshot = page.evaluate("""() => {
                const {contexts, lost, visits} = campusProbe;
                return {contexts, lost, live: visits.at(-1).live};
            }""")
            assert snapshot["contexts"] == 1 and not snapshot["lost"], snapshot
            if route in history:
                assert snapshot["live"] == history[route], (route, snapshot, history)
            history[route] = snapshot["live"]
    model_bytes(page, 2, 180_000)
    page.emulate_media(reduced_motion="no-preference")
    page.locator(".room-guide-portrait[data-live]").wait_for()
    dims = page.locator(".room-world").evaluate("c => [c.width, c.height]")
    page.locator(".room-focus").click()
    page.locator('.campus-room[data-mode="desk"]').wait_for()
    check_paused(page, "desk")
    page.wait_for_function("document.querySelector('.room-world').width === 1")
    assert not page.locator(".room-guide-portrait[data-live]").count()
    check_resume(page, lambda: page.locator(".room-focus").click())
    page.locator(".room-guide-portrait[data-live]").wait_for()
    guide_bytes(page)
    assert dims == page.locator(".room-world").evaluate("c => [c.width, c.height]")
    page.evaluate("""() => {
        const portal = document.createElement("div");
        portal.className = "modal-backdrop";
        portal.id = "probe-modal";
        document.body.append(portal);
    }""")
    check_paused(page, "modal")
    check_resume(page, lambda: page.locator("#probe-modal").evaluate("el => el.remove()"))
    print("  eight room changes, stable resources, desk and modal suspend/resume", flush=True)


def check_sandbox_controls(page):
    trigger = page.locator(".heyu-sandbox .heyu-trigger")
    trigger.click()
    # Keyboard focus and pointer hover share the same building highlights.
    # Time the following frame to include React reconciliation of the map.
    times = page.evaluate("""async () => {
        const buttons = [...document.querySelectorAll(".heyu-buildings button")];
        const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
        const times = [];
        if (buttons.length < 7) throw Error("missing campus destinations");
        for (let i = 0; i < 24; i++) {
            const item = buttons[i % buttons.length];
            await frame();
            const start = performance.now();
            item.focus({preventScroll: true});
            await frame();
            times.push(performance.now() - start);
            if (item.dataset.hovered !== "true") throw Error("missing highlight on " + item.textContent);
        }
        return times;
    }""")
    assert median(times) < 34, times
    button = page.locator(".heyu-buildings button").first
    button.click()
    page.locator(".campus-focus-bar").wait_for()
    trigger.click()
    assert button.get_attribute("aria-pressed") == "true"
    page.keyboard.press("Escape")
    page.locator(".campus-focus-bar").wait_for(state="hidden")
    trigger.click()
    assert button.get_attribute("aria-pressed") == "false"
    page.keyboard.press("Escape")
    print(f"  sandbox focus to next frame {median(times):.1f} ms median, select and escape passed", flush=True)


def check_home(page):
    visit(page, "home", "garden")
    measure(page, "garden")
    model_bytes(page, 28, 2_500_000)
    page.keyboard.press("m")
    page.locator("dialog.academy-map-dialog[open]").wait_for()
    check_paused(page, "map")
    check_resume(page, lambda: page.keyboard.press("m"))
    loaded = """fragment => performance.getEntriesByType('resource').some(e => e.name.includes(fragment))"""
    assert not page.evaluate(loaded, "/CampusIslandScene-")
    assert not page.evaluate(loaded, "/roomView-")
    page.locator(".heyu-trigger").click()
    page.locator(".heyu-tabs").get_by_text("直达").click()
    page.locator(".heyu-direct").get_by_text("期末复习").focus()
    page.keyboard.press("Escape")
    page.wait_for_function(loaded, arg="/roomView-")
    model_bytes(page, 28, 2_500_000)
    sandbox = page.get_by_role("button", name="校园沙盘")
    sandbox.focus()
    page.wait_for_function(loaded, arg="/CampusIslandScene-")
    start = page.evaluate("performance.now()")
    sandbox.click()
    wait_for_scene(page, "sandbox")
    measure(page, "sandbox", start)
    check_sandbox_controls(page)
    page.emulate_media(reduced_motion="reduce")
    check_paused(page, "reduced-motion sandbox")
    check_resume(page, lambda: page.locator('button[aria-label="校园总览"]').click())
    page.emulate_media(reduced_motion="no-preference")
    page.set_viewport_size({"width": 1280, "height": 480})
    page.wait_for_function("document.documentElement.scrollHeight >= innerHeight * 2")
    page.evaluate("window.scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'})")
    page.wait_for_function("window.scrollY >= innerHeight")
    check_paused(page, "covered sandbox")
    check_resume(page, lambda: page.evaluate("window.scrollTo({top:0,behavior:'instant'})"))
    page.set_viewport_size({"width": 1440, "height": 900})


def walk_to(page, destination):
    page.locator(".heyu-trigger").click()
    if destination in ("course", "tasks"):
        page.get_by_role("button", name="今日", exact=True).click()
        page.locator(f'button[data-today="{destination}"]').click()
    else:
        page.locator(f'button[data-guide="{destination}"]').click()
    page.locator(".academy-world[data-gate]").wait_for()


def check_walkthroughs(page):
    # Navigation should hand over the active camera, rig, lighting and canvas.
    # The fixture has no course today, so the clock tower opens the registrar.
    paths = {"lab": "lab", "community": "commons", "innovation": "atelier", "study": "greenhouse",
             "profile": "quarters", "tasks": "board", "course": "registrar"}
    for destination, room in paths.items():
        visit(page, "home", "garden")
        page.locator(".heyu-live[data-ready]").wait_for()
        page.evaluate("""() => {
            window.outdoorCanvas = document.querySelector('.academy-world');
            const portrait = document.querySelector('.heyu-live[data-ready]').getContext('webgl2');
            window.dockContext = portrait.getExtension('WEBGL_lose_context') && portrait;
        }""")
        walk_to(page, destination)
        page.locator(".room-stage[data-status=ready] .room-world[data-walked]").wait_for()
        wait_for_scene(page, room)
        page.locator(".room-guide-portrait[data-live]").wait_for()
        page.wait_for_timeout(250)
        assert page.evaluate("""() => outdoorCanvas === document.querySelector('.room-world') &&
            !document.querySelector('.campus-crossing') && campusProbe.contexts === 1 &&
            !campusProbe.lost && campusProbe.copies === 1 && !campusProbe.pinned &&
            campusProbe.antialias && campusProbe.samples >= 2"""), destination
        # The radar and desk use the mini map. The counselor's ripple image
        # loads separately. CSS needs the full map only for a cold room entry.
        fallback_maps = page.evaluate("""() => performance.getEntriesByType('resource')
            .filter(e => e.initiatorType === 'css' && e.name.includes('/assets/campus/map/')
                && !e.name.endsWith('-mini.webp')).map(e => e.name)""")
        assert not fallback_maps, (destination, fallback_maps)
        data = page.evaluate("""() => {
            const { visits } = campusProbe;
            const [gate, reveal, room] = visits.slice(-3);
            return { owners: [gate.id, reveal.id, room.id], live: room.live,
              frames: [gate, reveal].map(v => v.frames.map(f => [f.start, f.gpuMs, f.draws, f.width, f.height])),
              ready: room.frames[0].start };
        }""")
        assert data["owners"] == ["gate", "crossing", room], (destination, data["owners"])
        assert data["live"]["Buffer"] <= BUDGETS["room"][1], (destination, data["live"])
        assert data["live"]["Texture"] <= 16, (destination, data["live"])
        gate, reveal = data["frames"]
        assert len(gate) >= 60 and len(reveal) >= 18, (destination, len(gate), len(reveal))
        assert max(f[2] for f in gate) <= 180 and max(f[2] for f in reveal) <= 35
        frames = gate + reveal
        assert all(f[3:] == [2160, 1350] for f in frames), f"resized the drawing buffer during {destination}"
        gpu = [f[1] for f in frames if (f[1] or 0) > 0]
        assert len(gpu) >= len(frames) // 2 and median(gpu) <= 1000 / 60, destination
        times = [f[0] for f in frames] + [data["ready"]]
        gaps = sorted(b - a for a, b in zip(times, times[1:]))
        p95 = gaps[int(len(gaps) * .95)]
        print(f"  {destination:10} → {room:11} | {len(gaps):3} frames | p95 {p95:4.1f} ms | "
              f"max {max(gaps):5.1f} ms | GPU median {median(gpu):4.2f} ms | {data['live']['Buffer']} buffers", flush=True)
        assert p95 < 34, (destination, gaps[-6:])
        model_bytes(page, 28, 2_500_000)
        page.wait_for_function("!dockContext || dockContext.isContextLost()", timeout=3000)


def check_cancelled_walk(page):
    visit(page, "home", "garden")
    page.locator(".heyu-live[data-ready]").wait_for()
    previous = None
    for attempt in range(3):
        walk_to(page, "lab")
        page.wait_for_timeout(1500)
        if not attempt:
            page.keyboard.press("m")
            page.locator("dialog.academy-map-dialog[open]").wait_for()
            check_paused(page, "an open doorway behind the map")
            check_resume(page, lambda: page.keyboard.press("m"))
        page.keyboard.press("Escape")
        wait_for_scene(page, "garden")
        page.locator(".heyu-guide[data-flight]").wait_for(state="detached")
        assert not page.locator(".campus-crossing,.academy-world[data-gate]").count()
        current = page.evaluate("campusProbe.visits.at(-1).live")
        if previous:
            assert current == previous, (previous, current)
        previous = current
    assert page.evaluate("campusProbe.contexts === 1 && !campusProbe.lost")
    print("  cancelled walks returned to a stable campus allocation", flush=True)


def check_density_under_load(page):
    # Exercise the slow-frame path without busy looping or changing the
    # machine's GPU settings. Navigation restores the native frame scheduler.
    visit(page, "home", "garden")
    page.evaluate("""() => {
        const next = window.requestAnimationFrame.bind(window);
        window.requestAnimationFrame = callback =>
            next(() => setTimeout(() => callback(performance.now()), 70));
    }""")
    page.wait_for_function("n => campusProbe.visits.at(-1).frames.length >= n + 12",
                           arg=frame_count(page), polling=100)
    size = page.locator(CANVAS["garden"]).evaluate("c => [c.width, c.height]")
    assert size == [2160, 1350], f"slow frames reduced the selected resolution to {size}"
    print("  high quality retained during slow frames", flush=True)


def check_island(page):
    visit(page, "island", "island")
    measure(page, "island")

    def grown(route):
        path = urlsplit(route.request.url).path
        if path.endswith("/health"):
            route.fulfill(json={"study_checkins_supported": True})
        elif path.endswith("/study/checkins"):
            route.fulfill(json={"total": 80, "items": [], "streak": 5, "today_checked": True})
        else:
            fixture(route)

    page.route("**/api/**", grown)
    visit(page, "island", "island")
    page.locator('.island-landscape[aria-label*="80 次打卡"]').wait_for()
    measure(page, "grown")
    page.emulate_media(reduced_motion="reduce")
    check_paused(page, "reduced-motion island")
    assert not page.locator(".island-landscape canvas[data-guide]").count()
    buttons = page.locator(".study-summer-scenes button")
    assert buttons.count() == 3
    for index in range(3):
        button = buttons.nth(index)
        if button.get_attribute("aria-pressed") != "true":
            check_resume(page, button.click)
        assert button.get_attribute("aria-pressed") == "true"
    canvas = page.locator(CANVAS["island"])
    bounds = canvas.bounding_box()
    x, y = bounds["x"] + bounds["width"] / 2, bounds["y"] + bounds["height"] / 2
    page.mouse.move(x, y)
    page.mouse.down()
    check_resume(page, lambda: page.mouse.move(x + 130, y, steps=8))
    page.mouse.up()
    print("  island palettes and pointer rotation responsive", flush=True)


def check_login(page):
    visit(page, "login", "login")
    measure(page, "login")
    assert not page.evaluate("campusProbe.portraits.length")
    assert not page.evaluate("""performance.getEntriesByType('resource')
        .some(e => e.name.includes('/heyu/') && !e.name.endsWith('.svg'))""")
    effect = page.locator(".login-panel-liquid")
    effect.evaluate("e => e.style.setProperty('display', 'none', 'important')")
    check_paused(page, "offscreen login effect")
    check_resume(page, lambda: effect.evaluate("e => e.style.removeProperty('display')"))
    page.locator(".login-atlas").hover()
    page.locator(".login-guide canvas[data-ready]").wait_for()
    page.wait_for_function("campusProbe.portraits[0]?.draws >= 5")
    guide_bytes(page)
    page.emulate_media(reduced_motion="reduce")
    page.locator(".login-guide canvas").wait_for(state="detached")
    count = page.evaluate("campusProbe.portraits[0].draws")
    page.wait_for_timeout(250)
    assert page.evaluate("campusProbe.portraits[0].draws") == count
    assert page.locator(".login-guide img").is_visible()
    page.mouse.move(0, 0)
    page.emulate_media(reduced_motion="no-preference")
    print("  login portrait deferred until map exploration, static fallback responsive", flush=True)


def check_guide_quality(page):
    # Compile only the test entry in memory. The shipping app has no test globals.
    build = """import { build } from "vite";
        const result = await build({
          configFile: false, logLevel: "silent",
          build: { write: false, lib: {
            entry: "tests/e2e/heyu-quality.js", name: "guideQuality", formats: ["iife"]
          }}
        });
        process.stdout.write((Array.isArray(result) ? result[0] : result).output[0].code);"""
    script = subprocess.check_output(["node", "--input-type=module", "--eval", build],
                                     cwd=Path(__file__).resolve().parents[2]).decode("utf-8")
    page.route("**/guide-quality.html", lambda route: route.fulfill(content_type="text/html", body="<body></body>"))
    page.goto(f"{BASE_URL}/guide-quality.html")
    page.add_script_tag(content=script)
    report = page.evaluate("guideQuality.compare()")
    assert report["frames"] >= 1404 and set(report["levels"]) == {512, 1024}, report
    # Allow one channel value of rounding on isolated pixels between submissions.
    assert report["max"] <= 1 and report["changed"] <= report["pixels"] / 100_000, report
    print(f"  {report['frames']} guide frames, {report['changed']}/{report['pixels']} differing pixels, "
          f"max channel delta {report['max']}", flush=True)


def run():
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True, executable_path=CHROME,
                                             channel=None if CHROME else "chrome")
        page = browser.new_page(viewport={"width": 1440, "height": 900}, device_scale_factor=1)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.set_default_timeout(20000)
        page.add_init_script("""
            if (location.pathname !== "/login") {
                localStorage.setItem('campus_access_token', 'performance-fixture');
                localStorage.setItem('campus_session', JSON.stringify({role:'student', name:'性能测试'}));
            }
        """)
        page.add_init_script(path=Path(__file__).with_name("campus_gpu_probe.js"))
        page.route("**/api/**", fixture)
        check_login(page)
        for route, scene in ROOMS.items():
            visit(page, route, scene)
            if route == "courses":
                renderer = page.evaluate("campusProbe.renderer")
                print(renderer, flush=True)
                assert not any(label in renderer.lower() for label in ("swiftshader", "llvmpipe", "software")), renderer
            measure(page, "room")
            model_bytes(page, 2, 180_000)
        check_live_guide(page)
        check_switches(page)
        check_model_fallback(page)
        check_static_guide(page)
        check_home(page)
        check_walkthroughs(page)
        check_cancelled_walk(page)
        check_density_under_load(page)
        check_island(page)
        check_guide_quality(page)
        assert not errors, errors
        print("Campus performance passed", flush=True)
        browser.close()


if __name__ == "__main__":
    run()
