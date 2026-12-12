"""Original fixture and simulated HRS only. Exercise user entry points with no camera."""
import json, os, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright

board={"format":"open-board-0.1","id":"example","name":"Workshop","locale":"en",
       "grid":{"rows":1,"columns":2,"order":[[None,1]]},
       "buttons":[{"id":1,"label":"Again","vocalization":"Please repeat the last step"}],"images":[],"sounds":[]}
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get("CHROMIUM") or None)
    page=browser.new_page(viewport={"width":375,"height":667},accept_downloads=True)
    page.add_init_script("""window.stopped=false;window.latest=null;
       window.webkit={messageHandlers:{pulse:{postMessage:async x=>{
         if(x.action==='stop')stopped=true;
         if(x.action==='state')return {scanning:true,devices:[{id:'fixture',name:'Test strap'}],sample:latest};
         return true;
       }}}}""")
    requests=[]
    page.on("request",lambda r: requests.append(r.url))
    page.clock.install()
    page.goto("http://127.0.0.1:4173")
    page.click("summary")
    def upload(value):
        page.set_input_files("#boardFile",{"name":"test.obf","mimeType":"application/json","buffer":json.dumps(value).encode()})
    upload(board)
    page.get_by_role("button",name="Again",exact=True).click()
    assert not page.inner_text("#caption")
    page.locator("#choices button").click()
    assert page.inner_text("#caption")=="Please repeat the last step"
    upload({**board,"images":[{"url":"https://example.invalid/no-fetch"}]})
    page.wait_for_function("boardStatus.textContent.includes('Could not load')")
    assert page.get_by_role("button",name="Again",exact=True).count()==1
    assert not any("example.invalid" in url for url in requests)
    with page.expect_download() as download: page.click("#boardSave")
    with tempfile.TemporaryDirectory() as directory:
        target=Path(directory)/"export.obf";download.value.save_as(target)
        assert json.loads(target.read_bytes())==board
    page.click("#boardReset")
    page.click("#tabPrivate")
    assert not page.is_checked("#diaryOpt") and not page.is_checked("#pulseOpt")
    page.get_by_role("button",name="Happy",exact=True).click()
    assert "Self-reported: Happy" in page.inner_text("#checkValue")
    assert page.evaluate("localStorage.length")==0
    page.check("#diaryOpt");assert page.evaluate("localStorage.length")==0
    page.check("#moodRatingOpt");page.select_option("#moodRating","4")
    page.click("#saveFeeling");assert "Happy" in page.inner_text("#monthEntries")
    assert "4.0/5" in page.inner_text("#moodTrend")
    page.get_by_role("button",name="Calm",exact=True).click()
    page.click("#saveFeeling");assert page.locator("#monthEntries li").count()==1
    page.check("#pulseOpt");page.click("#samplePulse")
    assert "Simulated sample" in page.inner_text("#pulseValue")
    page.clock.fast_forward(11000);assert not page.inner_text("#pulseValue")
    page.click("#scanPulse");page.get_by_role("button",name="Test strap").click()
    page.evaluate("latest={bytes:[0,70],time:Date.now()}")
    page.wait_for_function("pulseValue.textContent.includes('Bluetooth HRS sensor')")
    page.evaluate("dispatchEvent(new Event('voiceback-pulse-lost'))")
    assert not page.inner_text("#pulseValue") and not page.is_checked("#pulseOpt")
    page.click("#pause");assert not page.inner_text("#checkValue") and page.is_hidden("#diaryPanel")
    page.reload();page.click("#tabPrivate");assert not page.is_checked("#diaryOpt")
    page.check("#diaryOpt");assert "Calm" in page.inner_text("#monthEntries")
    page.click("#deleteDiary");assert page.evaluate("localStorage.length")==0
    assert page.locator("#monthEntries li").count()==0
    print("PASS text-board import/review/rejection/export; private diary opt-in, replacement and deletion; simulated and emulated HRS expiry/disconnect")
    browser.close()
