"""Exercise training, held-out scoring and confirmed publication through the UI."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get("CHROMIUM") or None,
        args=["--use-fake-ui-for-media-stream","--use-fake-device-for-media-stream"])
    page=b.new_page(permissions=["camera"])
    fixture=Path(__file__).with_name("fixture.mjs").read_text()
    page.route("**/assets/vision.mjs",lambda route:route.fulfill(body=fixture,content_type="text/javascript"))
    page.goto("http://127.0.0.1:4173")
    page.evaluate("window.sent=[];window.webkit={messageHandlers:{confirmedCaption:{postMessage:async m=>{if(m.action==='show')sent.push(m.phrase);return true}}}}")
    page.check("#consent");page.click("#camera")
    page.wait_for_function("document.querySelector('#status').textContent.includes('Camera active')")
    for i,label in enumerate(["Hello","Water","Rest"]):
        page.fill("#label",label)
        page.evaluate("v=>window.fixtureClass=v",i)
        for count in [1,2]:
            page.click("#train")
            page.wait_for_function(f"document.querySelector('#status').textContent.startsWith('Saved {count} examples of {label}')")
    page.click("#score")
    page.wait_for_function("document.querySelector('#metrics').textContent.includes('1/1')")
    page.click("#predict")
    page.wait_for_selector("#choices button")
    assert page.inner_text("#caption")=="" and page.evaluate("sent.length")==0
    assert "Rest" in page.locator("#choices button").first.inner_text()
    page.locator("#choices button").first.click()
    assert page.inner_text("#caption")=="Rest" and page.evaluate("sent")==["Rest"]
    print("PASS synthetic browser session: six enrollments, held-out ranking, recognition and explicit publication.",page.inner_text("#status"))
    b.close()
