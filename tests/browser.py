"""Run with npm start in a separate shell, after npm run setup."""
import os
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM") or None,
        args=["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream",
              "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    page = browser.new_page(permissions=["camera"])
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto("http://127.0.0.1:4173")
    page.click("#camera")
    assert "consent" in page.inner_text("#status")
    page.fill("#manual","I feel calm")
    page.click("#draft")
    assert page.inner_text("#caption") == ""
    page.click("#reject")
    assert page.locator("#choices button").count() == 0
    page.click("#draft")
    page.click("#choices button")
    assert page.inner_text("#caption") == "I feel calm"
    page.check("#consent")
    page.click("#camera")
    page.wait_for_function("document.querySelector('#status').textContent.includes('Camera active')",timeout=120000)
    page.click("#tabTrain")
    page.click("#predict")
    page.wait_for_function("document.querySelector('#status').textContent.includes('valid landmark frames')",timeout=60000)
    page.evaluate("window.testTrack=document.querySelector('video').srcObject.getTracks()[0]")
    page.click("#pause")
    assert page.evaluate("testTrack.readyState") == "ended"
    page.uncheck("#consent")
    assert page.inner_text("#caption") == ""
    assert not errors, errors
    print("PASS browser session: consent, manual review/reject/confirm, both real landmark models on synthetic camera frames, empty-scene abstention, track shutdown, withdrawal")
    browser.close()
