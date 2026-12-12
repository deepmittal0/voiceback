"""Create an original no-camera GIF from the local Voiceback web UI.

Start the local Node server first. Install Python playwright and Pillow, and
install Chromium or point CHROMIUM to your Chromium executable.
"""
import argparse
from io import BytesIO
import os
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("output", type=Path)
parser.add_argument("--url", default="http://127.0.0.1:4173")
args = parser.parse_args()

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM") or None)
    page = browser.new_page(viewport={"width": 440, "height": 820}, device_scale_factor=1, reduced_motion="reduce")
    page.goto(args.url)
    caption, choices = page.locator("#caption"), page.locator("#choices")
    help_button = page.locator("#needHelp")
    if help_button.is_visible():
        help_button.scroll_into_view_if_needed()
        assert not caption.inner_text()
        before = page.screenshot(animations="disabled")
        help_button.click()
    else:
        page.locator("#manual").fill("Please give me time")
        page.locator("#draft").scroll_into_view_if_needed()
        before = page.screenshot(animations="disabled")
        page.locator("#draft").click()
    confirm = choices.get_by_role("button").first
    confirm.wait_for(state="visible")
    assert not caption.inner_text()
    confirm.scroll_into_view_if_needed()
    review = page.screenshot(animations="disabled")
    confirm.click()
    assert caption.inner_text().strip()
    caption.scroll_into_view_if_needed()
    after = page.screenshot(animations="disabled")
    browser.close()

frames = [Image.open(BytesIO(frame)).convert("P", palette=Image.Palette.ADAPTIVE, colors=96)
          for frame in [before, review, after]]
args.output.parent.mkdir(parents=True, exist_ok=True)
frames[0].save(args.output, format="GIF", save_all=True, append_images=frames[1:],
               duration=[1700, 2100, 2400], loop=0, optimize=True, disposal=2)
print(f"Saved camera-free Voiceback demo: {args.output} ({args.output.stat().st_size} bytes).")
