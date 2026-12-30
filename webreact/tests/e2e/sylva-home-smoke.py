import json
import os
from datetime import datetime, timedelta
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright


BASE_URL = os.environ.get("WEB_BASE_URL", "http://127.0.0.1:5174")


def build_fixture():
    now = datetime.now()
    deadline_a = (now + timedelta(hours=2)).isoformat()
    deadline_p = (now + timedelta(hours=5)).isoformat()
    weekday = now.isoweekday()  # 1 = Monday ... 7 = Sunday
    dashboard = {
        "due_soon_assignments": [
            {"id": "a1", "title": "高等数学作业", "course_name": "高等数学", "deadline": deadline_a},
        ],
        "due_soon_personal_tasks": [
            {"id": "p1", "title": "整理课堂笔记", "deadline": deadline_p},
        ],
        "pending_assignment_count": 1,
        "pending_personal_task_count": 1,
        "unread_announcement_count": 2,
        "enrolled_course_count": 4,
    }
    schedule_items = {
        "items": [
            {"id": "s1", "course_name": "高等数学", "weekday": weekday, "start_section": 1, "end_section": 2, "location": "教1-201"},
            {"id": "s2", "course_name": "大学英语", "weekday": weekday, "start_section": 3, "end_section": 3, "location": "教2-305"},
        ]
    }
    return dashboard, schedule_items


def run():
    dashboard_fixture, schedule_fixture = build_fixture()
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(
            headless=True,
            executable_path=os.environ.get("PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH"),
            args=["--enable-unsafe-swiftshader"],
        )
        page = browser.new_page(viewport={"width": 1440, "height": 900}, has_touch=True)
        page_errors = []
        failed_local_assets = []
        page.on("pageerror", lambda error: page_errors.append(str(error)))
        page.on(
            "requestfailed",
            lambda request: failed_local_assets.append(request.url)
            if "/assets/campus/" in request.url and request.failure != "net::ERR_ABORTED"
            else None,
        )

        def api_route(route):
            url = route.request.url
            if "/dashboard/student" in url:
                route.fulfill(status=200, content_type="application/json", body=json.dumps(dashboard_fixture))
            elif "/edu/schedule/items" in url:
                route.fulfill(status=200, content_type="application/json", body=json.dumps(schedule_fixture))
            elif "/agenda/today" in url:
                assignment = dashboard_fixture["due_soon_assignments"][0]
                route.fulfill(json={
                    "items": [{**assignment, "kind": "assignment", "route": "/tasks/assignment/a1"}],
                    "summary": {"pending": 1, "total": 1},
                })
            elif "/study/sessions" in url or "/student/exams" in url:
                route.fulfill(json=[])
            else:
                route.fulfill(json={"items": []})

        page.route("**/api/**", api_route)
        page.add_init_script(
            """
            if (window === window.top) {
                localStorage.setItem('campus_access_token', 'sylva-smoke-token');
                localStorage.setItem('campus_session', JSON.stringify({role: 'student', name: '测试同学'}));
            }
            """
        )

        def home():
            page.goto(f"{BASE_URL}/home", wait_until="domcontentloaded")
            page.locator('.academy-viewport[data-status="ready"]').wait_for(timeout=60000)
            assert page.locator(".academy-world").evaluate("el => el.width > 0 && el.height > 0")

        def position():
            return page.locator(".academy-mini .academy-player").evaluate(
                "el => { const m=el.transform.baseVal.getItem(0).matrix; return [m.e,m.f]; }"
            )

        def check_trip(route):
            assert page.url.endswith("/home")
            page.locator('.academy-world[data-walking="true"]').wait_for()
            page.wait_for_url(f"{BASE_URL}{route}", timeout=45000)
            print(f"entered {route}", flush=True)

        home()
        page.mouse.click(715, 433, button="right")
        page.wait_for_function("() => document.querySelector('.academy-mini .academy-player').transform.baseVal.getItem(0).matrix.f < 10")
        # Redirect before the first order finishes, then stop.
        page.mouse.click(885, 646, button="right")
        page.wait_for_function("() => document.querySelector('.academy-mini .academy-player').transform.baseVal.getItem(0).matrix.e > .2")
        page.keyboard.press("Escape")
        page.locator(".academy-trip").wait_for(state="detached")
        rest = position()
        page.wait_for_timeout(400)
        assert position() == rest
        print("right-click movement and stop verified", flush=True)

        # The Live2D guide uses the same walking and doorway logic as a sign.
        home()
        page.locator('.heyu-live[data-ready="true"]').wait_for()
        page.locator(".heyu-trigger").click()
        assert "测试同学" in page.locator(".heyu-dialog p").inner_text()
        page.locator(".heyu-tabs").get_by_text("今日", exact=True).click()
        task = page.locator('button[data-today="tasks"]')
        assert "高等数学作业" in task.inner_text()
        assert task.get_attribute("data-urgent") == "true"
        task.focus()
        assert page.locator(".heyu-guide").get_attribute("data-motion") == "Ring"
        task.press("Enter")
        check_trip("/tasks/assignment/a1")

        home()
        page.locator('.heyu-live[data-ready="true"]').wait_for()
        page.locator(".heyu-trigger").click()
        assert page.locator(".heyu-choices button").count() == 7
        page.locator(".heyu-tabs button").last.click()
        assert page.locator(".heyu-moves button").count() == 8
        for motion in ("Read", "Inspect", "Ring", "Cheer", "Stretch", "Stargaze", "Dash", "Drowse"):
            page.locator(f'[data-perform="{motion}"]').press("Enter")
            assert page.locator(".heyu-guide").get_attribute("data-motion") == motion
        page.locator(".heyu-tabs button").first.click()
        assert page.locator(".heyu-choices button").count() == 7
        page.locator('button[aria-label="收起向导"]').click()
        home()
        page.locator(".heyu-restore").click()
        page.locator('.heyu-live[data-ready="true"]').wait_for()
        page.locator(".heyu-trigger").press("Enter")
        page.locator('button[data-guide="library"]').press("Enter")
        page.locator('.heyu-guide[data-state="fly"]').wait_for()
        page.locator('.heyu-guide[data-flight="true"]').wait_for()
        assert not page.locator(".heyu-trigger").is_visible()
        check_trip("/classroom")

        # Redirect a flying guide, then recall it. The dock and the world
        # must not both show a portrait or retain a hidden click target.
        home()
        page.locator('.heyu-live[data-ready="true"]').wait_for()
        page.locator('.academy-label[data-place="library"]').click()
        page.locator('.heyu-guide[data-flight="true"]').wait_for()
        page.locator('.academy-label[data-place="teaching"]').press("Enter")
        page.locator(".academy-trip", has_text="前往教学楼").wait_for()
        page.keyboard.press("Escape")
        page.locator(".heyu-trigger").wait_for()
        assert page.locator(".heyu-guide").get_attribute("data-flight") is None
        assert page.locator(".heyu-live").count() == 1

        # Serve the actual studio UI but never publish a world into a developer's catalog.
        public = Path(__file__).resolve().parents[3] / "world-design-app" / "public"
        requests = []
        player_ready = False
        phase = "outline"
        notes = [
            {"title": "周期与测量", "summary": "周期是摆球完成一次往返的时间。"},
            {"title": "摆长与周期", "summary": "小摆角下，摆长越长，周期越长。"},
            {"title": "控制变量", "summary": "比较时保持初始摆角相同。"},
        ]

        def studio(route):
            url = urlsplit(route.request.url)
            if url.path in ("/voyage.html", "/voyage.css", "/voyage.js",
                            "/course-atlas.css", "/course-atlas.js", "/atlas-art.js", "/learning-fields.js", "/lesson-paths.js",
                            "/river-atlas.webp", "/river-atlas-portrait.webp", "/river-atlas-square.webp",
                            "/course-jobs.js", "/world-visits.js", "/course-notebook.js",
                            "/world-dialogue.js", "/world-arrival.js", "/lesson-speech.js",
                            "/course-notebook.css", "/course-notes.js", "/notebook-art.js"):
                return route.fulfill(path=public / url.path[1:])
            if url.path == "/api/ai-course/generate":
                requests.append(route.request.post_data_json)
                return route.fulfill(status=201, json={"jobId": str(len(requests))})
            if url.path == "/api/ai-course/jobs/1":
                return route.fulfill(json={"status": "failed", "error": {"code": "pipeline_failed"}})
            if url.path == "/api/ai-course/jobs/2":
                if phase == "offline":
                    return route.fulfill(status=503)
                if phase != "done":
                    draft = phase == "outline"
                    items = [dict(notes[0], title="周期 <b>草稿</b>")] if draft else notes
                    return route.fulfill(json={
                        "status": "running", "mode": "deterministic",
                        "stage": "world-compose" if phase == "island" else "course-parse",
                        "agents": [{"id": phase, "status": "running", "expected": 3}],
                        "notebook": {"draft": draft, "items": items},
                    })
                return route.fulfill(json={"status": "done", "result": {"published": True}, "worldId": "world.test"})
            if url.path == "/play/index.html":
                if not player_ready:
                    return route.fulfill(status=503)
                # Keep the real player UI. Only the canvas and its frame signals
                # are simulated here, so a Godot export is optional for Web CI.
                return route.fulfill(content_type="text/html", body="""<!doctype html><meta charset="utf-8">
                    <link rel="stylesheet" href="/course-notebook.css">
                    <canvas tabindex="0" id="canvas"></canvas>
                    <main id="status" class="garden"><svg id="shore"></svg>
                        <progress id="loading" max="100" value="100"></progress>
                        <p id="message"></p></main>
                    <script>
                      const studio = {title:'单摆周期', facts:[{title:'摆长与周期'}],
                        itinerary:[{start:'科学实验岛 · 物理实验台'}]};
                      window.learningWorldBundle = {worldSpec:{extensions:{teaching:{studio}}}};
                    </script>
                    <script type="module" src="/world-dialogue.js"></script>""")
            route.fallback()

        page.route("**/*", studio)
        # Exercise direct mesh hit, keyboard sign selection and the map landmarks.
        backdrops = []
        page.on("request", lambda req: backdrops.append(req.url)
                if req.url.endswith("/campus/teaching-hall.webp") else None)
        home()
        page.mouse.click(715, 270, button="right")
        page.locator('.academy-world[data-gate][data-entering="teaching"]').wait_for(timeout=45000)
        assert page.url.endswith("/home")
        page.locator('.world-entry[data-scene="hall"]').wait_for()
        assert page.url.endswith("/classroom/world")
        # Keep the real garden at the end of the walk, without fetching a substitute.
        hall = page.locator(".teaching-backdrop canvas")
        assert hall.evaluate("""canvas => {
            const ctx = canvas.getContext("2d");
            const sample = (x, y) => ctx.getImageData(canvas.width * x, canvas.height * y, 1, 1).data;
            return sample(.5, .2).some((c, i) => i < 3 && c !== sample(.5, .7)[i]);
        }""")
        assert not backdrops
        world = page.frame_locator(".world-entry iframe")
        assert world.locator("body.hall").is_visible()
        atlas = world.locator(".course-atlas")
        assert atlas.get_attribute("aria-hidden") == "true"
        assert atlas.locator(".atlas-bay").is_hidden()
        assert atlas.locator(".atlas-study").is_hidden()
        for sample, theme in [("欧姆定律", "circuit"), ("二分查找", "binary"), ("英语问路", "directions")]:
            world.get_by_text(sample, exact=True).click()
            assert atlas.get_attribute("data-theme") == theme
        world.locator("#topic").fill("光的折射")
        assert atlas.get_attribute("data-theme") == "prism"
        world.locator('button[type="submit"]').click()
        world.locator("#error").wait_for()
        assert atlas.locator(".atlas-bay").is_hidden()
        assert world.locator("#topic").input_value() == "光的折射"
        world.get_by_text("单摆周期", exact=True).click()
        world.locator('button[type="submit"]').click()
        book = world.locator(".field-book")
        book.locator(".nb-written").wait_for()
        assert book.locator(".nb-topic").text_content() == "摆长如何影响单摆周期"
        assert book.locator(".nb-number").all_text_contents() == ["1.", "2.", "3."]
        assert book.locator(".nb-list b").count() == 0
        assert book.locator(".nb-written strong").text_content() == "周期 <b>草稿</b>"
        assert atlas.get_attribute("data-theme") == "pendulum"
        assert atlas.locator(".atlas-bay").is_visible()
        assert atlas.locator(".atlas-legend").text_content() == "周期 <b>草稿</b>"
        assert atlas.locator("b").count() == 0
        swing = atlas.locator(".atlas-pendulum").element_handle()
        assert swing.evaluate("el => el.getAnimations().some(a => a.animationName === 'atlas-swing')")
        page.emulate_media(reduced_motion="reduce")
        assert not atlas.evaluate("el => el.getAnimations({subtree: true}).length")
        assert atlas.locator(".atlas-study").is_visible()
        desktop = page.viewport_size
        page.set_viewport_size({"width": 390, "height": 844})
        assert atlas.evaluate("""el => {
            const figure = el.querySelector(".atlas-study svg").getBoundingClientRect();
            const book = document.querySelector(".field-book").getBoundingClientRect();
            const bay = getComputedStyle(el.querySelector(".atlas-bay"));
            return bay.backgroundImage.includes("river-atlas-portrait.webp")
                && figure.width > 0 && figure.bottom <= book.top;
        }""")
        page.set_viewport_size(desktop)
        page.emulate_media(reduced_motion="no-preference")
        assert book.locator(".nb-next").count() == 1
        assert book.get_attribute("data-art") == "outline"
        phase = "offline"
        book.get_by_text("正在恢复连接").wait_for()
        assert book.locator(".nb-written p").text_content() == notes[0]["summary"]
        phase = "teacher"
        book.get_by_text("正在编写导师讲解").wait_for()
        assert book.locator(".nb-written strong").all_text_contents() == [item["title"] for item in notes]
        assert atlas.locator(".atlas-legend").text_content() == notes[-1]["title"]
        assert swing.evaluate("el => el.isConnected")
        assert book.get_attribute("data-art") == "lesson"
        phase = "island"
        book.get_by_text("正在规划探索路线").wait_for()
        assert book.locator(".nb-stage").text_content() == "世界建设中"
        assert book.locator("[aria-current=step]").text_content() == "布景"
        assert book.get_attribute("data-art") == "island"
        phase = "done"
        world.locator("#recovery").wait_for()
        assert book.locator(".nb-written").count() == 3
        player_ready = True
        world.locator("#retry").click()
        world.get_by_text("世界建设中 · 正在绘制岛屿").wait_for()
        page.locator('.world-entry[data-scene="player"]').wait_for()
        assert hall.is_hidden()
        assert world.locator("#shore").is_hidden()
        assert atlas.get_attribute("data-theme") == "pendulum"
        assert atlas.locator(".atlas-legend").text_content() == "摆长与周期"
        player = page.frame(url="**/play/index.html?world=world.test&meet=1")
        assert player and player.evaluate("!window.riverArrival.ready")
        player.evaluate("window.riverArrival.phase = 'paper'")
        assert world.locator(".arrival").count() == 0
        player.evaluate("document.getElementById('status').hidden = true")
        player.wait_for_function("window.riverArrival.ready")
        assert world.locator(".arrival-place strong").text_content() == "科学实验岛 · 物理实验台"
        player.evaluate("window.riverArrival.phase = 'paint'")
        world.get_by_role("button", name="跳过动画").tap()
        assert player.evaluate("window.riverArrival.skip")
        player.evaluate("window.riverArrival.phase = 'done'")
        assert world.locator(".arrival").count() == 0
        assert player.evaluate("document.activeElement.id === 'canvas'")
        assert requests == [
            {"courseName": "光的折射", "mode": "ai", "worldShell": "shell.hewang"},
            {"courseName": "摆长如何影响单摆周期", "mode": "deterministic", "worldShell": "shell.hewang"},
        ]
        page.get_by_role("button", name="换个课题").click()
        world.locator("#topic").wait_for()
        assert hall.is_visible()
        assert atlas.locator(".atlas-bay").is_hidden()
        assert atlas.locator(".atlas-study").is_hidden()
        assert page.get_by_role("link", name="我的课程").get_attribute("href") == "/courses"
        assert page.get_by_role("link", name="网页自学").get_attribute("href") == "/classroom"
        # A reload has no live garden and uses the same model's offline render.
        page.reload(wait_until="domcontentloaded")
        page.locator('.world-entry[data-scene="hall"]').wait_for()
        art = page.locator(".teaching-backdrop img")
        art.evaluate("img => img.decode()")
        assert len(backdrops) == 1
        home()
        campus_map = page.locator("dialog.academy-map-dialog[open]")
        mini_art = page.locator(".academy-mini image")
        assert mini_art.get_attribute("href").endswith("/map/day-mini.webp")
        assert page.evaluate("""() => !performance.getEntriesByType("resource")
            .some(r => r.name.endsWith("/map/day.webp"))""")

        # Only the route from spawn is guaranteed to go around the pond.
        page.keyboard.press("m")
        lab = campus_map.locator('button[data-place="lab"]')
        lab.hover()
        preview = campus_map.locator(".academy-preview polyline").first
        preview.wait_for()
        assert len(preview.get_attribute("points").split()) > 2
        page.keyboard.press("Escape")
        campus_map.wait_for(state="hidden")

        def tap_map(x, z):
            page.locator(".academy-mini").tap()
            point = campus_map.locator(".academy-map-sheet > svg").evaluate(
                "(svg, [x,z]) => new DOMPoint(x,z).matrixTransform(svg.getScreenCTM()).toJSON()", [x, z]
            )
            page.touchscreen.tap(point["x"], point["y"])
            campus_map.wait_for(state="hidden")

        tap_map(0, 3)  # Compass plaza
        page.locator('.academy-world[data-walking="true"]').wait_for()
        page.locator('.academy-world[data-walking="false"]').wait_for()
        assert abs(position()[1] - 3) < .2
        tap_map(7, -7)  # Teaching building rooftop, away from the label
        check_trip("/classroom/world")
        home()
        page.locator('.academy-label[data-place="library"]').press("Enter")
        page.locator('.academy-world[data-walking="true"]').wait_for()
        page.locator(".academy-mini").click()
        campus_map.wait_for()
        paused = position()
        route_line = page.locator(".academy-mini .academy-route")
        points = route_line.get_attribute("points")
        assert campus_map.locator(".academy-map-sheet > svg > image").get_attribute("href").endswith("/map/day.webp")
        lab.hover()
        preview.wait_for()
        assert "观星台 · 步行约" in campus_map.locator("p").inner_text()
        assert len(preview.get_attribute("points").split()) >= 2
        page.mouse.move(0, 0)
        preview.wait_for(state="detached")
        lab.focus()
        preview.wait_for()
        page.wait_for_timeout(400)
        assert points and route_line.get_attribute("points") == points
        assert position() == paused
        page.keyboard.press("Escape")
        campus_map.wait_for(state="hidden")
        check_trip("/classroom")
        for place, route in [("lab", "/learning-state"), ("community", "/community"),
                             ("innovation", "/counselor"), ("study", "/study"), ("profile", "/profile")]:
            home()
            page.keyboard.press("m")
            page.locator(f".academy-index button[data-place={place}]").click()
            check_trip(route)

        home()
        background = page.locator(".sylva-home-hero.sylva-scene-background")
        assert background.evaluate("el => getComputedStyle(el).position") == "fixed"
        assert background.locator("iframe").count() == 0
        assert page.locator(".academy-label").count() == 7
        assert page.locator(".campus-shortcuts button").count() == 5
        assert page.locator(".campus-wordmark").is_visible()
        quality = page.locator(".academy-quality")
        assert quality.inner_text() == "高清"
        origin = position()
        quality.click()
        page.wait_for_function("""() => {
            const canvas = document.querySelector('.academy-world');
            return canvas.width === 2880 && canvas.height === 1800;
        }""")
        assert quality.inner_text() == "超清"
        quality.click()
        page.wait_for_function("document.querySelector('.academy-world').width === 1440")
        assert quality.inner_text() == "流畅"
        quality.click()
        assert quality.inner_text() == "高清"
        assert position() == origin
        print("quality switching without moving the player verified", flush=True)

        # Observe just the walk canvas, independently of the guide and dashboard.
        page.locator(".academy-world").evaluate("""canvas => {
            const gl = canvas.getContext("webgl2");
            const clear = gl.clear.bind(gl);
            window.gardenDraws = 0;
            gl.clear = mask => {
                if (mask & gl.COLOR_BUFFER_BIT) window.gardenDraws++;
                clear(mask);
            };
        }""")
        page.emulate_media(reduced_motion="reduce")
        page.wait_for_function("window.gardenDraws > 0")
        page.wait_for_timeout(500)
        idle = page.evaluate("window.gardenDraws")
        page.wait_for_timeout(500)
        assert page.evaluate("window.gardenDraws") == idle
        page.locator('[aria-label="切换俯视"]').click()
        page.wait_for_function("n => window.gardenDraws > n", arg=idle)
        page.locator('[aria-label="定位角色"]').click()
        page.keyboard.down("s")
        page.locator('.academy-world[data-walking="true"]').wait_for()
        page.keyboard.up("s")
        page.locator('.academy-world[data-walking="false"]').wait_for()
        page.wait_for_timeout(1000)
        idle = page.evaluate("window.gardenDraws")
        page.wait_for_timeout(500)
        assert page.evaluate("window.gardenDraws") == idle
        page.emulate_media(reduced_motion="no-preference")
        page.wait_for_function("n => window.gardenDraws > n + 5", arg=idle)
        print("reduced motion idles and responds to camera input", flush=True)

        page.locator('button[aria-label="隐藏地标"]').click()
        assert not page.locator(".academy-label:visible").count()
        page.locator('button[aria-label="显示地标"]').click()
        page.locator('button[aria-label="校园光线"]').click()
        for phase in ("dawn", "dusk"):
            page.locator(f'[data-light="{phase}"]').click()
            assert mini_art.get_attribute("href").endswith(f"/map/{phase}-mini.webp")
        page.locator('[data-light="night"]').click()
        assert background.get_attribute("data-phase") == "night"
        assert mini_art.get_attribute("href").endswith("/map/night-mini.webp")
        page.locator('.heyu-guide[data-motion="Drowse"]').wait_for()
        page.locator('[data-light="day"]').click()
        page.keyboard.press("Escape")
        assert not page.locator(".campus-time-control").is_visible()

        global_nav = page.locator(".floating-nav")
        global_nav.wait_for(state="visible")
        assert global_nav.locator(".floating-nav-button").count() == 10
        assert global_nav.get_by_role("button", name="首页").get_attribute("aria-current") == "page"
        assert global_nav.get_attribute("data-contrast") is None
        assert global_nav.get_attribute("data-ogui-tone") is None
        assert global_nav.locator(".floating-nav-glass").count() == 1
        assert global_nav.locator(".sylva-liquid-plate, canvas").count() == 0
        assert page.locator(".floating-nav-glass, .topbar-chrome-glass, .campus-journal, .sylva-agent-entry").evaluate_all(
            "controls => controls.every(el => getComputedStyle(el).backdropFilter === 'none')"
        )
        nav_color = page.locator(".floating-nav-button").first.evaluate("el => getComputedStyle(el).color")
        assert nav_color and nav_color != "rgba(0, 0, 0, 0)", nav_color
        print(f"global primary navigation color={nav_color}", flush=True)

        for row, title, route in [(0, "高等数学", "/profile/academic"), (1, "高等数学作业", "/tasks")]:
            page.locator(".campus-journal").click()
            assert page.locator(".sylva-overview-primary").is_visible()
            entry = page.locator(".campus-brief-row").nth(row)
            entry.get_by_text(title, exact=False).first.wait_for()
            entry.click()
            page.wait_for_url(f"{BASE_URL}{route}")
            home()

        page.evaluate("window.scrollTo(0, window.innerHeight)")
        page.wait_for_function("() => window.scrollY > 100")
        assert abs(background.bounding_box()["y"]) < 2
        page.locator('.heyu-footer .heyu-live[data-ready="true"]').wait_for()
        assert page.locator(".heyu-live").count() == 1
        page.locator(".home-footer-top").click()
        page.wait_for_function("() => window.scrollY < 1")
        page.locator('.heyu-trigger .heyu-live[data-ready="true"]').wait_for()

        for width, height in [(1440, 900), (844, 390), (320, 720), (390, 844)]:
            page.set_viewport_size({"width": width, "height": height})
            box = background.bounding_box()
            assert abs(box["width"] - width) < 2 and abs(box["height"] - height) < 2
            assert page.locator(".floating-nav").is_visible()
            assert page.locator(".campus-journal").is_visible()
            assert page.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth")
            assert page.locator(".campus-view-switch > button + button, .academy-zoom button:not(.academy-quality)").evaluate_all(
                """buttons => buttons.length === 4 && buttons.every(button => {
                    const {x, y, width, height} = button.getBoundingClientRect();
                    return width === height && parseFloat(getComputedStyle(button).borderRadius) >= height / 2 &&
                        button.contains(document.elementFromPoint(x + width / 2, y + height / 2));
                })"""
            ), (width, height)
            page.wait_for_function("""() => {
                const labels = [...document.querySelectorAll('.academy-label:not([hidden])')];
                return labels.length && labels.every(label => {
                    const box = label.getBoundingClientRect();
                    return box.left >= 0 && box.right <= innerWidth &&
                        label.contains(document.elementFromPoint(box.x + box.width/2, box.y + box.height/2));
                });
            }""")
            page.keyboard.press("m")
            campus_map.wait_for()
            assert campus_map.locator(".academy-index button[data-place]").evaluate_all("""buttons => {
                const boxes = buttons.map(button => button.getBoundingClientRect());
                return boxes.length === 7 && boxes.every((box, i) =>
                    box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight &&
                    buttons[i].contains(document.elementFromPoint(box.x + box.width/2, box.y + box.height/2)) &&
                    boxes.slice(0, i).every(other => box.left >= other.right || box.right <= other.left ||
                        box.top >= other.bottom || box.bottom <= other.top));
            }"""), (width, height)
            page.keyboard.press("m")
            campus_map.wait_for(state="hidden")

        page.locator('[aria-label="切换俯视"]').tap()
        page.locator('[aria-label="定位角色"]').tap()
        # Hold the touch stick, release, and then sprint through the front gate.
        session = page.context.new_cdp_session(page)
        stick = page.locator(".academy-stick").bounding_box()
        def aim_north():
            session.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{
                "x": stick["x"] + stick["width"]/2, "y": stick["y"] + stick["height"]*.1,
            }]})
        def release():
            session.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
        aim_north()
        page.wait_for_function("() => document.querySelector('.academy-mini .academy-player').transform.baseVal.getItem(0).matrix.f < 10")
        release()
        page.locator('.academy-world[data-walking="false"]').wait_for()
        rest = position()
        page.wait_for_timeout(400)
        assert position() == rest
        page.locator('[aria-label="疾跑"]').tap()
        aim_north()
        check_trip("/classroom/world")
        release()
        print("touch controls and manual entry verified", flush=True)

        page.set_viewport_size({"width": 1440, "height": 900})
        for kind, title, route in [("priority", "优先事项", "/tasks"), ("schedule", "今日课程表", "/profile/academic")]:
            home()
            page.get_by_role("button", name="校园沙盘").click()
            canvas = background.locator(".campus-canvas canvas")
            canvas.wait_for(timeout=45000)
            assert canvas.evaluate("el => el.width > 0 && el.height > 0")
            assert page.locator(".campus-dock-item").count() >= 7
            page.locator(".heyu-sandbox .heyu-trigger").click()
            page.locator('[data-guide="library"]').click()
            assert "图书馆" in page.locator(".campus-focus-bar").inner_text()
            page.locator('button[aria-label="校园总览"]').click()
            board = page.locator(f".campus-board-panel--{kind}")
            board.wait_for(timeout=45000)
            assert title in board.inner_text()
            board.press("Enter")
            page.wait_for_url(f"{BASE_URL}{route}")

        # A device without WebGL must still have a working map and direct links.
        page.add_init_script("""
            const original = HTMLCanvasElement.prototype.getContext;
            HTMLCanvasElement.prototype.getContext = function(kind, ...args) {
                return kind.startsWith("webgl") ? null : original.call(this, kind, ...args);
            };
        """)
        page.goto(f"{BASE_URL}/home", wait_until="domcontentloaded")
        page.locator('.academy-viewport[data-status="failed"]').wait_for()
        campus_map.wait_for()
        page.keyboard.press("Escape")
        campus_map.wait_for(state="hidden")
        page.keyboard.press("m")
        campus_map.locator('button[data-place="study"]').tap()
        page.wait_for_url(f"{BASE_URL}/study")

        assert not failed_local_assets, failed_local_assets
        assert not page_errors, page_errors
        browser.close()
        print("Sylva homepage smoke passed")


if __name__ == "__main__":
    run()
