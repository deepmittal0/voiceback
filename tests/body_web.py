"""Run the real local Pose Lite model against a generated, empty camera view."""
import os
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path=os.environ.get("CHROMIUM") or None,
        args=["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream",
              "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    )
    page = browser.new_page(permissions=["camera"])
    requests = []
    page.on("request", lambda request: requests.append(request.url))
    page.goto("http://127.0.0.1:4173")
    page.click("#tabTrain")
    assert not page.is_checked("#bodyOpt") and page.is_hidden("#bodyControls")
    page.check("#consent")
    page.click("#camera")
    page.wait_for_function("document.querySelector('#status').textContent.includes('Camera active')")
    assert not any("pose_landmarker_lite.task" in url for url in requests)
    page.check("#bodyOpt")
    page.fill("#bodyPhrase", "Synthetic test only")
    page.click("#bodyMap")
    page.click("#bodyRecognize")
    page.wait_for_function("document.querySelector('#bodyMetrics').textContent.includes('1 rejected')", timeout=15000)
    assert any("pose_landmarker_lite.task" in url for url in requests)
    assert page.locator("#choices button").count() == 0
    assert not page.inner_text("#caption")
    assert all(url.startswith("http://127.0.0.1:4173/") for url in requests)
    page.click("#pause")
    assert not page.inner_text("#caption")
    print("PASS opt-in local Pose Lite initialization, empty-scene abstention and no public caption or network transfer")
    browser.close()
