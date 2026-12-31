import json
import os

from playwright.sync_api import sync_playwright


BASE_URL = os.environ.get("WEB_BASE_URL", "http://127.0.0.1:5174")


def install_session_and_api_fixtures(page):
    dashboard = {
        "due_soon_assignments": [],
        "due_soon_personal_tasks": [],
        "pending_assignment_count": 0,
        "pending_personal_task_count": 0,
        "unread_announcement_count": 0,
        "enrolled_course_count": 0,
    }

    def handle(route):
        url = route.request.url
        if "/dashboard/student" in url:
            body = dashboard
        elif "/edu/schedule/items" in url:
            body = {"items": []}
        elif "/study/goals/daily" in url:
            body = {"target_minutes": 60, "updated_at": "2026-09-09T00:00:00Z"}
        elif "/study/checkins" in url:
            body = {"items": [], "total": 0, "streak": 0, "longest_streak": 0, "week_count": 0, "today_checked": False}
        elif "/study/sessions/active" in url:
            body = None
        elif "/study/sessions" in url:
            body = []
        else:
            body = {"items": []}
        route.fulfill(status=200, content_type="application/json", body=json.dumps(body))

    page.route("**/api/v1/**", handle)
    page.add_init_script(
        """
        localStorage.setItem('campus_access_token', 'navigation-regression');
        localStorage.setItem('campus_session', JSON.stringify({role: 'student', name: '测试同学'}));
        """
    )


def bounds(page, selector):
    box = page.locator(selector).bounding_box()
    assert box, selector
    return box


def assert_controls(page, width, height):
    page.set_viewport_size({"width": width, "height": height})
    page.evaluate("document.fonts.ready")
    page.wait_for_function("""() => document.querySelector('.floating-nav').getBoundingClientRect().height > 0""")
    buttons = page.locator(".floating-nav-button:visible")
    assert buttons.count() == 8
    assert page.locator(".floating-nav canvas").count() == 0
    assert page.locator(".floating-nav-button[aria-current=page]:visible").count() == 1
    assert page.locator(".topbar-account:visible").count() == 1
    assert page.locator(".topbar-notification:visible").count() == 1
    nav = bounds(page, ".floating-nav")
    account = bounds(page, ".topbar-info-surface")
    search = bounds(page, ".search-wrap")
    assert search["x"] + search["width"] < account["x"]
    assert account["x"] + account["width"] <= width
    compact = width < 900
    landscape = compact and height <= 540
    if compact and not landscape:
        clearance = height - nav["y"] - nav["height"]
        assert 10 <= clearance <= 28, (width, nav)
    else:
        assert 0 <= nav["y"] < 28
        assert nav["x"] + nav["width"] <= search["x"], (width, nav, search)
    visible_labels = page.locator(".floating-nav-label:visible").count()
    assert visible_labels == (0 if compact else 1 if width <= 1100 else 8), (width, visible_labels)
    boxes = buttons.evaluate_all("""items => items.map(button => {
        const {x, y, width, height} = button.getBoundingClientRect()
        const hit = document.elementFromPoint(x + width/2, y + height/2)
        return {x, y, width, height, hit: button.contains(hit), name: button.getAttribute('aria-label')}
    })""")
    for box in boxes:
        assert box["hit"] and box["height"] >= 30 and box["width"] >= 30, (width, box)
    assert len({box["height"] for box in boxes}) == 1
    left = boxes[0]["x"] - nav["x"]
    right = nav["x"] + nav["width"] - boxes[-1]["x"] - boxes[-1]["width"]
    assert abs(left - right) < 2 and min(left, right) >= -1, (width, left, right)
    print(f"Campus toolbar {width}x{height} passed", flush=True)
    return boxes


def surface_signature(page):
    return page.locator(".floating-nav-glass").evaluate("""node => {
        const style = getComputedStyle(node)
        return [style.backgroundImage, style.backgroundColor, style.borderRadius, style.boxShadow]
    }""")


def run():
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True, args=["--enable-unsafe-swiftshader"],
                                             executable_path=os.environ.get("PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH"))
        page = browser.new_page(viewport={"width": 1440, "height": 900}, reduced_motion="reduce")
        page.set_default_timeout(20_000)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        install_session_and_api_fixtures(page)
        page.goto(f"{BASE_URL}/home", wait_until="domcontentloaded")
        page.locator(".academy-viewport").wait_for()
        assert page.locator(".floating-nav, .campus-shortcuts").count() == 0
        page.locator(".heyu-trigger").click()
        page.locator(".heyu-tabs").get_by_text("直达").click()
        direct = page.get_by_role("navigation", name="校园直达")
        assert direct.locator("button").count() == 10
        for width, height in [(320, 720), (568, 320), (1440, 900)]:
            page.set_viewport_size({"width": width, "height": height})
            assert direct.locator("button").evaluate_all("""buttons => buttons.every(button => {
                const box = button.getBoundingClientRect();
                const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
                return button.contains(hit) && button.scrollWidth <= button.clientWidth &&
                    parseFloat(getComputedStyle(button).borderRadius) >= box.height / 2;
            })"""), (width, height)
        page.locator(".heyu-tabs").get_by_text("今日").click()
        assert page.locator(".heyu-today button").first.evaluate("""button => {
            const radius = parseFloat(getComputedStyle(button).borderTopLeftRadius);
            return radius > 0 && radius < button.offsetHeight / 2;
        }""")
        page.locator(".heyu-tabs").get_by_text("直达").click()
        direct.get_by_role("button", name="待办与作业").press("Enter")
        page.wait_for_url("**/tasks")
        page.locator('.room-stage[data-status="ready"]').wait_for()
        before = assert_controls(page, 1440, 900)
        room_surface = surface_signature(page)
        assert float(room_surface[2].removesuffix("px")) >= bounds(page, ".floating-nav-glass")["height"] / 2
        tasks = page.locator('.floating-nav-button[aria-label="待办与作业"]')
        tasks.hover()
        assert before == assert_controls(page, 1440, 900), "悬停时导航位置或尺寸变化"
        if path := os.environ.get("NAV_SCREENSHOT_PATH"):
            page.screenshot(path=path, clip={"x": 0, "y": 0, "width": 1440, "height": 96})
        assert tasks.get_attribute("aria-current") == "page"
        page.keyboard.press("Control+k")
        page.locator(".topbar-search input:focus").wait_for()
        assert bounds(page, ".search-wrap")["width"] >= 250
        page.keyboard.press("Escape")
        page.locator(".topbar-search input").blur()
        page.locator('.floating-nav-button[aria-label="学习陪伴"]').click()
        page.wait_for_url("**/study")
        page.locator(".study-summer-dock").wait_for()
        for width, height in [(1439, 900), (1321, 850), (1101, 800), (900, 700),
                              (899, 820), (360, 780), (320, 640), (740, 360), (1440, 900)]:
            assert_controls(page, width, height)
            assert surface_signature(page) == room_surface
            dock = bounds(page, ".study-summer-dock")
            nav = bounds(page, ".floating-nav")
            assert dock["y"] >= nav["y"] + nav["height"] or dock["y"] + dock["height"] <= nav["y"], (width, dock, nav)
        # The online classroom has a wider search field than the campus rooms.
        page.locator('.floating-nav-button[aria-label="在线课堂"]').click()
        page.wait_for_url("**/classroom")
        page.locator(".online-classroom").wait_for()
        search = bounds(page, ".topbar-search-surface")
        nav = bounds(page, ".floating-nav")
        account = bounds(page, ".topbar-info-surface")
        assert search["x"] + search["width"] < nav["x"], (search, nav)
        assert nav["x"] + nav["width"] < account["x"], (nav, account)
        assert page.locator(".online-experiments button").first.evaluate(
            "button => parseFloat(getComputedStyle(button).borderRadius) >= button.offsetHeight / 2"
        )
        assert not errors, errors
        browser.close()


if __name__ == "__main__":
    run()
