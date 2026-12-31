import json
import os

from playwright.sync_api import sync_playwright


BASE_URL = os.environ.get("WEB_BASE_URL", "http://127.0.0.1:5174")


def install_fixtures(page):
    page.route(
        "**/api/v1/**",
        lambda route: route.fulfill(
            status=200,
            content_type="application/json",
            body=json.dumps({"items": []}),
        ),
    )
    page.add_init_script(
        """
        localStorage.setItem('campus_access_token', 'floating-nav-collapse-regression');
        localStorage.setItem('campus_session', JSON.stringify({role: 'student', name: '测试同学'}));
        """
    )


def run():
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(
            headless=True, executable_path=os.environ.get("PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH"),
        )
        desktop = int(os.environ.get("WEB_VIEWPORT_WIDTH", "1440"))
        page = browser.new_page(viewport={"width": desktop, "height": 900})
        page.set_default_timeout(10_000)
        install_fixtures(page)

        page.goto(f"{BASE_URL}/courses", wait_until="networkidle", timeout=30_000)
        page.locator(".floating-nav").wait_for()
        page.evaluate("document.fonts.ready")
        nav = page.locator(".floating-nav")
        courses = nav.get_by_role("button", name="我的课程", exact=True)
        tasks = nav.get_by_role("button", name="待办与作业", exact=True)

        # The campus toolbar collapses labels at responsive breakpoints.
        # Hover and keyboard focus must not shift any of its hit targets.
        def layout(width):
            state = nav.evaluate("""nav => {
              const rect = nav.getBoundingClientRect();
              const buttons = [...nav.querySelectorAll(".floating-nav-button")].filter(b => b.offsetWidth);
              const boxes = buttons.map(b => {
                const {x, y, width, height} = b.getBoundingClientRect();
                const icon = b.querySelector(".floating-nav-icon").getBoundingClientRect();
                const label = b.querySelector(".floating-nav-label").getBoundingClientRect();
                const gap = icon.width && label.width ? label.left - icon.right : null;
                const target = document.elementFromPoint(x + width/2, y + height/2);
                // Compare layout positions since hover intentionally floats the button up by 1px.
                return {x, y, top: b.offsetTop, width, height, gap, label: !!label.width, hit: b.contains(target)};
              });
              return {boxes, left: rect.left, right: rect.right, overflow: nav.scrollWidth - nav.clientWidth};
            }""")
            boxes = state["boxes"]
            assert len(boxes) == 8 and state["overflow"] <= 1, state
            assert 0 <= state["left"] and state["right"] <= width, state
            assert boxes[0]["x"] >= state["left"] - 1, state
            assert boxes[-1]["x"] + boxes[-1]["width"] <= state["right"] + 1, state
            assert sum(b["label"] for b in boxes) == (0 if width < 900 else 1 if width <= 1100 else 8), state
            for index, box in enumerate(boxes):
                assert box["hit"] and min(box["width"], box["height"]) >= 32, box
                assert box["gap"] is None or box["gap"] >= 4, box
                if index:
                    assert box["x"] >= boxes[index - 1]["x"] + boxes[index - 1]["width"] - 0.5, state
            assert courses.get_attribute("aria-current") == "page"
            assert nav.locator("canvas").count() == 0
            assert max(b["y"] for b in boxes) - min(b["y"] for b in boxes) <= 1.1, state
            return [(b["x"], b["top"], b["width"], b["height"]) for b in boxes]

        for width in (desktop, 1100, 900, 899, 360, 320, desktop):
            page.set_viewport_size({"width": width, "height": 900})
            page.mouse.move(width - 1, 450)
            page.wait_for_function("w => innerWidth === w", arg=width)
            page.evaluate("document.fonts.ready")
            before = layout(width)
            tasks.hover()
            courses.focus()
            page.evaluate("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
            focused = layout(width)
            assert before == focused, (width, before, focused)
            page.mouse.move(width - 1, 450)
            courses.blur()
            assert before == layout(width), f"toolbar shifted after blur at {width}px"
        browser.close()
        print("Campus toolbar collapse and focus passed")


if __name__ == "__main__":
    run()
