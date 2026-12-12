"""Copy only the checked-in web shell and locally installed MediaPipe assets."""
import argparse
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WASM = [
    "vision_wasm_internal.js",
    "vision_wasm_internal.wasm",
    "vision_wasm_nosimd_internal.js",
    "vision_wasm_nosimd_internal.wasm",
]
CORE = [
    "vision.mjs",
    "face_landmarker.task",
    "hand_landmarker.task",
    *(f"wasm/{name}" for name in WASM),
]


def copy_assets(target):
    web = ROOT / "web"
    assets = ROOT / "assets"
    mandatory = [web / "index.html", web / "app.js", *(assets / name for name in CORE)]
    missing = [str(path.relative_to(ROOT)) for path in mandatory if not path.is_file()]
    if missing:
        raise SystemExit("Run npm ci and npm run setup from the repo root first. Missing: " + ", ".join(missing))
    files = [
        path for path in web.iterdir()
        if path.is_file() and path.suffix in {".html", ".js", ".css", ".svg", ".webmanifest"}
    ]
    files.extend(assets / name for name in CORE)
    pose = assets / "pose_landmarker_lite.task"
    if pose.is_file():
        files.append(pose)
    for path in files:
        if path.is_symlink():
            raise SystemExit("Refusing to follow an asset symlink: " + str(path.relative_to(ROOT)))
    if target.exists():
        shutil.rmtree(target)
    for path in files:
        destination = target / path.relative_to(ROOT)
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(path, destination)
    print(f"Packaged {len(files)} app assets; Pose model {'included' if pose.is_file() else 'not bundled'}.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("target", type=Path)
    args = parser.parse_args()
    target = args.target.resolve()
    approved = (ROOT / "android" / "app" / "build").resolve()
    if not target.is_relative_to(approved) or target == approved:
        parser.error("target must be below android/app/build")
    copy_assets(target)
