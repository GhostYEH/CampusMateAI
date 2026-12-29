"""Regression checks for walkable campus interiors. Run against the local Vite preview."""
import os
from urllib.parse import urlsplit
from pathlib import Path

from playwright.sync_api import sync_playwright


BASE_URL = os.environ.get("WEB_BASE_URL", "http://127.0.0.1:5174")
ROOMS = {
    "courses": "lecture", "tasks": "board", "community": "commons",
    "exams": "clock", "notifications": "post", "learning-state": "lab",
    "counselor": "atelier", "agent/final-review": "studio", "study": "greenhouse",
    "docs": "archive", "profile": "quarters", "profile/academic": "registrar",
}
SCREENSHOTS = os.environ.get("CAMPUS_ROOM_SHOTS")


def capture(page, name):
    if SCREENSHOTS:
        target = Path(SCREENSHOTS)
        target.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(target / f"{name}.png"), animations="disabled")


def inspect_layout(page, route):
    page.goto(f"{BASE_URL}/{route}", wait_until="domcontentloaded")
    page.locator(".login-page" if route == "login" else ".floating-nav").wait_for()
    if route == "home":
        page.wait_for_selector('.academy-viewport:not([data-status="loading"])')
    elif route == "island":
        page.wait_for_selector(".island-landscape canvas")
    elif route not in ("login", "classroom", "classroom/live") and "/classroom" not in route:
        page.locator('.room-stage:not([data-status="loading"])').wait_for()
        page.locator(".room-workspace main").first.wait_for(state="attached")
    page.evaluate("document.fonts.ready")
    page.wait_for_function("() => !document.querySelector('.room-stage[data-status=ready] .room-pin:not([style])')")
    width = page.viewport_size["width"]
    capture(page, f"{route.replace('/', '-')}-{width}")
    info = page.evaluate("""() => {
        const room = document.querySelector('.campus-room')
        const body = document.documentElement
        const main = document.querySelector('.room-workspace main')
        const pins = [...document.querySelectorAll('.room-pin')].map(el => el.getBoundingClientRect())
        const overlaps = pins.some((a, i) => pins.slice(i + 1).some(b =>
            a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom))
        return {
            room: room?.dataset.room,
            status: document.querySelector('.room-stage')?.dataset.status,
            docOverflow: body.scrollWidth - body.clientWidth,
            mainOverflow: main ? main.scrollWidth - main.clientWidth : 0,
            overlaps,
            controls: pins.length,
        }
    }""")
    print(route, width, info, flush=True)
    return info


def fixture(route):
    """Keep all student actions local, including starting a study session."""
    path = urlsplit(route.request.url).path.split("/api/")[-1].removeprefix("v1/")
    if path == "study/sessions/active":
        return route.fulfill(content_type="application/json", body="null")
    if path == "study/sessions" and route.request.method == "POST":
        return route.fulfill(json={"id": 42, "status": "active", "goal": "整理笔记",
                                   "planned_minutes": 45, "elapsed_seconds": 0})
    courses = [{"id": 1, "name": "高等数学", "teacher_name": "任老师", "semester": "秋季学期"}]
    responses = {
        "agent-jobs": [], "dashboard/student": {"courses": courses}, "courses": courses,
        "courses/1": courses[0], "student/courses": courses, "study/sessions": [],
        "study/goals/daily": {"target_minutes": 90}, "community/posts/categories": ["校园生活"],
        "exams": [{"id": 1, "title": "高等数学", "exam_date": "2030-06-01"}],
        "student/exams": [{"id": 1, "title": "高等数学", "exam_date": "2030-06-01"}],
    }
    route.fulfill(json=responses.get(path, {"items": []}))


def check_hit_targets(page):
    # Scroll-free actions inside the viewport must not be covered by the
    # global toolbar or by a neighbouring marker. Count actual hit targets.
    blocked = page.evaluate("""() => {
        const targets = '.room-pin, .room-expand, .room-exit, .room-daylight'
        return [...document.querySelectorAll(targets)].filter(e => {
            const box = e.getBoundingClientRect()
            if (!box.width || !box.height || box.top >= innerHeight) return false
            return !e.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2))
        }).map(e => e.textContent)
    }""")
    assert not blocked, (page.url, page.viewport_size, blocked)


def journey(page):
    page.set_viewport_size({"width": 1350, "height": 810})
    inspect_layout(page, "home")
    page.locator('.academy-label[data-place="lab"]').click()
    page.wait_for_url("**/learning-state", timeout=60_000)
    page.wait_for_selector('.campus-room[data-room="lab"] .room-stage[data-status="ready"]')
    page.locator('.room-exit').click()
    page.wait_for_url("**/home")
    page.wait_for_selector('.academy-viewport[data-status="ready"]')
    capture(page, "return-to-campus")
    print("Entered the observatory and returned to campus", flush=True)


def room_controls(page):
    for width, height in [(1440, 900), (1024, 680), (900, 768), (360, 780), (740, 360)]:
        page.set_viewport_size({"width": width, "height": height})
        inspect_layout(page, "community/create")
        check_hit_targets(page)
        page.locator("#post-title").fill("图书馆一角")
        page.locator("#post-content").fill("还没发布的草稿")
        page.locator(".room-focus").click()
        page.wait_for_selector('.campus-room[data-mode="desk"]')
        assert not page.locator(".room-stage").is_visible()
        page.keyboard.press("Escape")
        page.wait_for_selector('.campus-room[data-mode="split"]')
        page.locator(".room-expand").click()
        page.wait_for_selector('.campus-room[data-mode="explore"]')
        assert not page.locator(".room-workspace").is_visible()
        check_hit_targets(page)
        phase = page.locator(".campus-room").get_attribute("data-phase")
        page.locator(".room-daylight").click()
        page.wait_for_function("p => document.querySelector('.campus-room').dataset.phase !== p", arg=phase)
        capture(page, f"explore-{width}")
        page.keyboard.press("Escape")
        page.wait_for_selector('.campus-room[data-mode="split"]')
        assert page.locator("#post-title").input_value() == "图书馆一角"
        assert page.locator("#post-content").input_value() == "还没发布的草稿"
    print("Desk, panoramic view, daylight and draft persistence passed", flush=True)

    page.set_viewport_size({"width": 1440, "height": 900})
    inspect_layout(page, "courses")
    page.locator(".room-guide summary").click()
    page.locator(".room-guide-card").wait_for()
    page.keyboard.press("Escape")
    page.locator(".room-guide-card").wait_for(state="hidden")
    page.locator(".room-world").focus()
    page.keyboard.down("ArrowUp")
    try:
        page.wait_for_selector('.room-pin[data-near="true"][href="/courses"]')
    finally:
        page.keyboard.up("ArrowUp")
    page.keyboard.press("e")
    page.wait_for_selector('.campus-room[data-mode="desk"]')
    page.locator(".room-focus").click()
    page.locator('.room-pin[href="/tasks"]').click()
    page.wait_for_url("**/tasks")
    page.wait_for_selector('.campus-room[data-room="board"] .room-stage[data-status="ready"]')
    print("Room guide, keyboard and station-to-station routing passed", flush=True)


def workspaces(page):
    page.set_viewport_size({"width": 1280, "height": 820})
    inspect_layout(page, "profile")
    tabs = page.locator(".profile-liquid-nav")
    tabs.get_by_text("我的工具", exact=True).first.click()
    page.locator(".profile-tools-view").get_by_text("我的大学", exact=True).first.wait_for()
    tabs.get_by_text("设置", exact=True).first.click()
    page.locator(".profile-settings-panel").wait_for()
    tabs.get_by_text("资料编辑", exact=True).first.click()
    page.get_by_role("button", name="编辑资料", exact=True).click()
    page.locator(".profile-edit-actions").get_by_text("取消", exact=True).click()
    print("Profile tools, settings and edit/cancel passed", flush=True)

    inspect_layout(page, "counselor")
    composer = page.locator(".reference-composer textarea")
    composer.fill("下周的复习计划")
    controls = page.locator(".workshop-tabs")
    controls.get_by_text("会话与问题").click()
    page.locator(".counselor-session-panel").wait_for()
    controls.get_by_text("数字人").click()
    page.locator(".counselor-reference-right").wait_for()
    controls.get_by_text("智能对话").click()
    assert composer.input_value() == "下周的复习计划"
    page.get_by_role("button", name="隐私政策").click()
    page.get_by_role("dialog").get_by_role("button", name="我知道了").click()
    page.get_by_role("dialog").wait_for(state="hidden")
    assert composer.input_value() == "下周的复习计划"
    print("Assistant panels and privacy dialog retained the unsent message", flush=True)

    page.set_viewport_size({"width": 360, "height": 780})
    inspect_layout(page, "exams")
    page.get_by_role("button", name="添加考试").click()
    form = page.get_by_role("dialog")
    form.get_by_label("课程名称").fill("线性代数")
    form.get_by_label("考试日期").fill("2030-01-01")
    toggle = form.get_by_label("保存提醒偏好")
    before = toggle.is_checked()
    form.get_by_text("保存提醒偏好").click()
    assert toggle.is_checked() != before
    page.keyboard.press("Escape")
    form.wait_for(state="hidden")
    inspect_layout(page, "notifications")
    page.locator(".notice-jump").click()
    page.locator("#notice-original:focus").wait_for()
    inspect_layout(page, "agent/final-review")
    page.locator(".exam-list input").first.check()
    page.locator(".form-rest input").first.check()
    assert page.locator(".final-review-form button[type=submit]").is_enabled()
    inspect_layout(page, "plans")
    page.get_by_text("打开拆解台").click()
    page.locator(".study-ai-planner textarea").first.fill("高数期末复习")
    page.get_by_text("收起拆解台").click()
    page.get_by_text("打开拆解台").click()
    assert page.locator(".study-ai-planner textarea").first.input_value() == "高数期末复习"
    print("Mobile notifications, exam selection and planning passed", flush=True)

    inspect_layout(page, "study")
    page.locator(".study-scene-gallery button").nth(1).click()
    assert page.locator(".study-summer-room").get_attribute("data-study-scene") == "snow"
    page.locator(".study-summer-presets").get_by_text("45 分钟").click()
    page.locator("#summer-study-goal").fill("整理笔记")
    page.locator(".study-summer-immersive-trigger").click()
    page.locator(".study-summer-immersive").wait_for()
    capture(page, "study-immersive")
    page.locator(".study-summer-immersive__exit").click(delay=1550)
    page.locator(".study-summer-immersive").wait_for(state="hidden")
    page.locator(".study-room-entry-bar .button").click()
    page.locator(".study-room-modal").first.wait_for()
    capture(page, "study-group")
    print("Study weather, immersive timer and group room passed", flush=True)


NO_WEBGL = """{
    const context = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function(type, ...args) {
        return type.startsWith('webgl') ? null : context.call(this, type, ...args)
    }
}"""


def login(browser, errors):
    guest = browser.new_page(viewport={"width": 1280, "height": 800})
    guest.set_default_timeout(18000)
    guest.on("pageerror", lambda error: errors.append(str(error)))
    guest.route("**/api/v1/**", lambda r: r.fulfill(status=401, json={}))
    guest.route("**/auth/qr/create", lambda r: r.fulfill(json={
        "qr_payload": "campus-test", "session_id": "test", "browser_token": "test"
    }))
    guest.route("**/auth/qr/test/status", lambda r: r.fulfill(json={"status": "pending"}))
    try:
        for mobile in (False, True):
            if mobile:
                guest.set_viewport_size({"width": 360, "height": 740})
                guest.add_init_script(NO_WEBGL)
            info = inspect_layout(guest, "login")
            assert info["docOverflow"] <= 1
            user = guest.locator('input[autocomplete="username"]')
            user.click()
            user.fill("test-student")
            guest.get_by_role("button", name="扫码登录").click()
            guest.get_by_role("img", name="CampusMate 登录二维码").wait_for()
            capture(guest, "qr-mobile" if mobile else "qr-desktop")
            guest.get_by_role("button", name="账号登录").click()
            assert user.input_value() == "test-student"
        print("Login methods switched with and without WebGL", flush=True)
    finally:
        guest.close()


def animated_walk(page):
    page.set_viewport_size({"width": 1120, "height": 760})
    page.emulate_media(reduced_motion="no-preference")
    info = inspect_layout(page, "study")
    assert info["status"] == "ready"
    pin = page.locator('.room-pin[href="/study"]')
    stage = page.locator(".room-world")
    canvas = stage.bounding_box()
    box = pin.bounding_box()

    # Hit the glass itself below the floating nameplate.
    x = box["x"] + box["width"] / 2
    y = box["y"] + box["height"] + canvas["height"] * 0.10
    assert page.evaluate("([x, y]) => document.elementFromPoint(x, y).matches('.room-world')", [x, y])
    page.mouse.click(x, y)
    page.wait_for_selector('.campus-room[data-mode="desk"]', timeout=25000)
    page.keyboard.press("Escape")
    stage.wait_for()
    # Switching between interiors keeps the same renderer and campus clock.
    original_canvas = stage.element_handle()
    phase = page.locator(".campus-room").get_attribute("data-phase")
    page.locator('.room-pin[href="/docs"]').click()
    page.wait_for_url("**/docs", timeout=25_000)
    page.locator('.campus-room[data-room="archive"] .room-pin').first.wait_for()
    assert original_canvas.evaluate("canvas => canvas === document.querySelector('.room-world')")
    assert phase == page.locator(".campus-room").get_attribute("data-phase")
    page.emulate_media(reduced_motion="reduce")
    print("The hourglass and archive sign both work with motion enabled", flush=True)


def fallback(page):
    page.add_init_script(NO_WEBGL)
    page.set_viewport_size({"width": 390, "height": 820})
    info = inspect_layout(page, "courses")
    assert info["status"] == "fallback"
    page.locator('.room-pin[href="/exams"]').click()
    page.wait_for_url("**/exams")
    page.locator(".room-focus").click()
    page.wait_for_selector('.campus-room[data-mode="desk"]')
    print("Map and desk remain usable without WebGL", flush=True)


def run():
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True, args=["--enable-unsafe-swiftshader"])
        page = browser.new_page(reduced_motion="reduce")
        page.set_default_timeout(20_000)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.add_init_script("""{
            localStorage.setItem("campus_access_token", "room-test");
            localStorage.setItem("campus_session", JSON.stringify({role: "student", name: "测试同学"}));
        }""")
        page.route("**/api/**", fixture)
        try:
            login(browser, errors)
            journey(page)
            animated_walk(page)
            room_controls(page)
            workspaces(page)
            for width, height in [(1440, 900), (360, 780)]:
                page.set_viewport_size({"width": width, "height": height})
                for route, room in ROOMS.items():
                    result = inspect_layout(page, route)
                    assert result["room"] == room and result["status"] == "ready"
                    assert not result["overlaps"] and result["controls"] == 3
                    assert result["mainOverflow"] <= 1 and result["docOverflow"] <= 1
                    check_hit_targets(page)
            fallback(page)
            assert not errors, errors
        except Exception:
            capture(page, "failure")
            print("Errors:", errors, flush=True)
            raise
        finally:
            browser.close()


if __name__ == "__main__":
    run()
