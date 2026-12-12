"""Mobile-sized keyboard flow and acknowledged delivery using a simulated lens."""
import os
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM") or None)
    page = browser.new_page(viewport={"width": 375, "height": 667}, is_mobile=True)
    page.add_init_script("""window.messages=[];window.online=false;
      window.webkit={messageHandlers:{confirmedCaption:{postMessage:async m=>{
        messages.push(m);
        if(m.action==='connect')online=true;
        if(!online)throw Error('disconnected');
        return true;
      }}}}""")
    page.goto("http://127.0.0.1:4173")
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    assert page.locator("#sourceLabel").is_hidden()
    board = page.get_by_role("group",name="Quick phrases")
    board.get_by_role("button",name="Please repeat that").click()
    assert page.evaluate("document.activeElement.parentElement.id") == "choices"
    assert page.evaluate("messages")==[]
    page.keyboard.press("Enter")
    assert page.inner_text("#caption") == "Please repeat that"
    assert "unavailable" in page.inner_text("#delivery")
    page.click("#connectLens")
    assert [m["action"] for m in page.evaluate("messages")] == ["show","connect"]
    board.get_by_role("button",name="No",exact=True).click()
    page.keyboard.press("Enter")
    assert "accepted" in page.inner_text("#delivery")
    page.click("#pause")
    assert page.inner_text("#caption")==""
    assert page.evaluate("messages.at(-1).action")=="clear"
    page.clock.install()
    board.get_by_role("button",name="Yes",exact=True).click()
    page.clock.fast_forward(31_000)
    assert page.locator("#choices button").count()==0
    page.select_option("#reviewTime","0")
    board.get_by_role("button",name="Yes",exact=True).click()
    page.clock.fast_forward(120_000)
    assert page.locator("#choices button").count()==1
    page.click("#reject")
    page.fill("#manual","<img src=x onerror=alert(1)>")
    page.click("#draft")
    assert page.locator("#choices img").count()==0
    page.locator("#choices button").click()
    page.evaluate("online=false")
    page.click("#erase")
    assert "unverified" in page.inner_text("#delivery")
    page.click("#connectLens")
    page.click("#erase")
    assert "accepted the clear" in page.inner_text("#delivery")
    print("PASS 375px AAC, keyboard review, deadline, extended review, disconnect/clear/retry, literal user text")
    browser.close()
