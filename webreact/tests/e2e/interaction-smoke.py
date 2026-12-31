import os

from playwright.sync_api import sync_playwright

from campus_fixture import fixture

BASE_URL = os.environ.get("WEB_BASE_URL", "http://127.0.0.1:5174")


def run():
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(
            headless=True, executable_path=os.environ.get("PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH"),
        )
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.route("**/api/**", fixture)
        page.add_init_script("""
          localStorage.setItem('campus_access_token', 'interaction-fixture');
          localStorage.setItem('campus_session', JSON.stringify({role:'student',name:'测试同学'}));
        """)
        page.goto(f"{BASE_URL}/home", wait_until="domcontentloaded")
        page.locator(".heyu-trigger").click()
        page.locator(".heyu-tabs").get_by_text("直达").click()
        direct = page.get_by_role("navigation", name="校园直达")
        direct.get_by_role("button", name="待办与作业", exact=True).press("Enter")
        page.wait_for_url("**/tasks")
        nav = page.get_by_role("navigation", name="主导航")
        tasks = nav.get_by_role("button", name="待办与作业", exact=True)
        nav.locator('.floating-nav-button[aria-current="page"]').filter(has_text="待办与作业").wait_for()
        assert tasks.get_attribute("aria-current") == "page"
        assert tasks.evaluate("b => b.closest('li').classList.contains('active')")
        assert tasks.evaluate("b => getComputedStyle(b).backgroundImage") != "none"
        assert nav.locator("canvas").count() == 0
        page.locator(".tasks-page .page-heading").get_by_role("button", name="新建待办", exact=True).click()
        page.get_by_label("事项名称").fill("Playwright 回归任务")
        assert page.get_by_role("dialog").is_visible()
        page.get_by_role("button", name="取消").click()
        assert page.locator("[role=dialog]").count() == 0

        page.goto(f"{BASE_URL}/study")
        page.get_by_role("button", name="自定义", exact=True).click()
        page.get_by_label("自定义专注分钟数").fill("50")
        page.locator(".study-summer-timer strong", has_text="50:00").wait_for()
        goal = page.get_by_label("这次想完成什么")
        goal.fill("准备数据结构实验报告")
        page.get_by_role("button", name="AI 拆解本次目标").click()
        dialog = page.get_by_role("dialog")
        assert dialog.get_by_label("任务分解目标").input_value() == goal.input_value()
        assert dialog.get_by_role("button", name="生成步骤").is_enabled()
        dialog.get_by_role("button", name="关闭目标拆解").click()
        dialog.wait_for(state="hidden")
        assert goal.input_value() == "准备数据结构实验报告"

        page.goto(f"{BASE_URL}/community/create")
        page.get_by_label("标题").fill("校园经验分享")
        page.get_by_role("button", name="预览").click()
        assert page.get_by_role("dialog").is_visible()
        page.get_by_role("button", name="继续编辑").click()
        assert page.locator("[role=dialog]").count() == 0

        page.set_viewport_size({"width": 320, "height": 720})
        page.goto(f"{BASE_URL}/home", wait_until="domcontentloaded")
        page.locator(".heyu-trigger").click()
        page.locator(".heyu-tabs").get_by_text("直达").click()
        assert page.locator(".floating-nav").count() == 0
        assert direct.is_visible()
        assert not errors, errors
        browser.close()


if __name__ == "__main__":
    run()
