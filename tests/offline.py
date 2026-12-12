"""Real Chromium Service Worker and airplane-mode reload against the app server."""
import json
import os
from playwright.sync_api import sync_playwright

base = os.environ.get("VOICEBACK_URL", "http://127.0.0.1:4173")
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM") or None)
    context = browser.new_context()
    page = context.new_page()
    page.goto(base + "/web/index.html")
    page.locator("#offlineInstall").click()
    page.get_by_text("Offline files ready.", exact=False).wait_for(timeout=90000)
    page.wait_for_function("navigator.serviceWorker.controller !== null", timeout=90000)
    manifest = json.loads(page.request.get(base + "/web/voiceback.webmanifest").text())
    assert manifest["display"] == "standalone" and len(manifest["icons"]) == 2
    for icon in manifest["icons"]:
        r = page.request.get(base + icon["src"])
        assert r.ok and "image/svg+xml" in r.headers["content-type"]
    has_pose = page.request.get(base + "/assets/pose_landmarker_lite.task").ok
    context.set_offline(True)
    page.reload()
    assert page.title() == "Voiceback"
    assert page.locator("#caption").count() == 1
    results = page.evaluate("""async () => Promise.all([
      fetch("/assets/face_landmarker.task").then(r => r.ok),
      fetch("/assets/hand_landmarker.task").then(r => r.ok),
      fetch("/web/app.js").then(r => r.ok),
      fetch("/web/index.html?not-a-cached-route=1").then(() => false, () => true),
      fetch("/private-check-ins.json").then(() => false, () => true),
    ])""")
    assert all(results), results
    assert page.evaluate('fetch("/assets/pose_landmarker_lite.task").then(r => r.ok, () => false)') == has_pose
    browser.close()
    print("PASS PWA manifest, scoped service worker, offline app and models, private paths uncached")
