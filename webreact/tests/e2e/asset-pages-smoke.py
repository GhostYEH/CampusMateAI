import os

from playwright.sync_api import sync_playwright


BASE_URL = os.environ.get("WEB_BASE_URL", "http://127.0.0.1:5174")


def run():
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True, args=["--enable-unsafe-swiftshader"])
        page = browser.new_page(viewport={"width": 1440, "height": 900}, reduced_motion="reduce")

        def fulfill(route):
            url = route.request.url
            if "/trusted-device" in url or url.endswith("/health"):
                route.fulfill(status=404, content_type="application/json", body='{"detail":"fixture"}')
                return
            if "/active" in url:
                route.fulfill(status=200, content_type="application/json", body="null")
                return
            route.fulfill(status=200, content_type="application/json", body="[]")

        page.route("**/api/v1/**", fulfill)
        page.goto(f"{BASE_URL}/login", wait_until="domcontentloaded")
        page.wait_for_selector(".login-panel-head h2", timeout=10000)
        page.evaluate("""() => {
          localStorage.setItem('campus_access_token', 'smoke-token');
          localStorage.setItem('campus_session', JSON.stringify({role: 'student', name: '测试同学'}));
        }""")
        missing = []
        page.on("response", lambda response: missing.append(response.url)
                if "/assets/" in response.url and response.status >= 400 else None)
        cases = {
            "notifications": ".notice-hero .postmark svg",
            "profile": ".profile-banner-art",
            "study": ".study-scene-gallery",
            "courses": ".courses-page",
            "tasks": ".tasks-page",
        }
        for route, selector in cases.items():
            page.goto(f"{BASE_URL}/{route}", wait_until="domcontentloaded")
            page.locator(selector).first.wait_for()
            page.locator('.room-stage[data-status="ready"]').wait_for()
            image_urls = page.evaluate(r"""async () => {
                const urls = new Set()
                const elements = document.querySelectorAll('.room-guide img, .profile-banner-art, .study-scene-gallery *')
                for (const el of elements) {
                    if (el.currentSrc) urls.add(el.currentSrc)
                    const css = getComputedStyle(el).backgroundImage
                    for (const match of css.matchAll(/url\("([^"]+)"\)/g)) urls.add(match[1])
                }
                await Promise.all([...urls].map(async src => {
                    const img = new Image()
                    img.src = src
                    await img.decode()
                }))
                return [...urls]
            }""")
            assert any("Heyu.svg" in url for url in image_urls)
            if route == "profile":
                assert any("/assets/campus/map/" in url for url in image_urls)
            if route == "study":
                assert len([url for url in image_urls if "/assets/study/" in url]) == 5
            print(route, len(image_urls), "images decoded", flush=True)

        page.get_by_role("button", name="导入材料").click()
        image = page.locator(".import-hero img")
        image.wait_for(timeout=10000)
        image.evaluate("img => img.decode()")
        assert image.get_attribute("src").endswith("/campus/heyu/Heyu.svg")
        assert not missing, missing
        browser.close()


if __name__ == "__main__":
    run()
