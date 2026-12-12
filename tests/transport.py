"""Emulate WebKit messages only. Never opens a camera or SDK session."""
import os
from playwright.sync_api import sync_playwright
from pathlib import Path
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get("CHROMIUM") or None)
    page=b.new_page()
    page.add_init_script("""window.calls=[];window.lens=[];
      const blank=document.createElement('canvas').toDataURL('image/jpeg').split(',')[1];
      window.webkit={messageHandlers:{
        glassesCamera:{postMessage:async action=>{calls.push(action);return action==='frame'?blank:true}},
        confirmedCaption:{postMessage:async m=>{if(m.action==="show")lens.push(m.phrase);return true}}
      }};""")
    fixture=Path(__file__).with_name("fixture.mjs").read_text()
    page.route("**/assets/vision.mjs",lambda r:r.fulfill(body=fixture,content_type="text/javascript"))
    page.goto("http://127.0.0.1:4173")
    assert page.is_visible("#source") and page.evaluate("calls.length")==0
    page.check("#consent");page.click("#camera")
    page.wait_for_function("calls.includes('frame') && !document.querySelector('#preview').hidden")
    page.click("#pause")
    assert "stop" in page.evaluate("calls")
    assert page.is_hidden("#preview")
    page.fill("#manual","Yes");page.click("#draft");page.click("#reject")
    assert page.evaluate("lens")==[]
    page.click("#draft");page.locator("#choices button").click()
    assert page.evaluate("lens")==["Yes"]
    print("PASS simulated glasses transport: permission gate, JPEG decode, privacy stop, confirmed-only caption messages")
    b.close()
