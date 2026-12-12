"""Generate a separate iPhone project from the pinned official Meta sample."""
from pathlib import Path
import argparse, plistlib, shutil, subprocess
root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument("checkout", type=Path)
parser.add_argument("destination", type=Path)
args = parser.parse_args()
rev = "09602d1a9983a9e9635b4d582f20ca784908200f"
actual = subprocess.check_output(["git","-C",str(args.checkout),"rev-parse","HEAD"],text=True).strip()
if actual != rev: raise SystemExit("Check out the documented Meta revision first.")
if args.destination.exists(): raise SystemExit("Choose a fresh output directory.")
for f in ["face_landmarker.task","hand_landmarker.task","vision.mjs","wasm"]:
    if not (root/"assets"/f).exists(): raise SystemExit("Run npm ci and npm run setup first.")
shutil.copytree(args.checkout/"samples/DisplayAccess",args.destination)
app=args.destination/"DisplayAccess"
site=app/"VoicebackSite"
# Keep local recordings, stray files and development artifacts out of the phone bundle.
resources = [
    "web/index.html", "web/app.js", "web/core.js", "web/glasses.js", "web/board.js", "web/signals.js", "web/diary.js", "web/vault.js", "web/experience.js", "web/experience.css", "web/lab-signals.js", "web/local-translation.js", "web/languages.js", "web/body-movements.js",
    "assets/vision.mjs", "assets/face_landmarker.task", "assets/hand_landmarker.task",
]
for variant in ["internal", "nosimd_internal"]:
    for ext in ["js", "wasm"]:
        resources.append(f"assets/wasm/vision_wasm_{variant}.{ext}")
if (root/"assets/pose_landmarker_lite.task").exists():
    resources.append("assets/pose_landmarker_lite.task")
for relative in resources:
    destination = site/relative
    destination.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(root/relative, destination)
swift=app/"DisplayAccessApp.swift"
source=swift.read_text()
anchor="TabView(selection: $selectedTab) {"
source=source.replace(anchor, anchor+'\n        VoicebackPhoneView(display: displayViewModel).tabItem { Label("Voiceback", systemImage: "captions.bubble") }.tag(AppTab.voiceback)')
source=source.replace("case samples", "case voiceback\n    case samples",1).replace("AppTab = .samples","AppTab = .voiceback")
assert "case voiceback" in source and "VoicebackPhoneView(display:" in source
swift.write_text(source+"\n"+(root/"ios/PhoneView.swift").read_text()+"\n"+(root/"ios/Pulse.swift").read_text()+"\n"+(root/"ios/Diary.swift").read_text()+"\n"+(root/"ios/PhraseVault.swift").read_text()+"\n"+(root/"ios/LocalSpeech.swift").read_text()+"\n"+(root/"ios/LocalTranslation.swift").read_text())
pb=args.destination/"DisplayAccess.xcodeproj/project.pbxproj"
s=pb.read_text()
for anchor,line in [
("/* Begin PBXBuildFile section */","A10000000000000000000001 = {isa = PBXBuildFile; fileRef = A10000000000000000000002; };"),
("/* Begin PBXFileReference section */","A10000000000000000000002 = {isa = PBXFileReference; lastKnownFileType = folder; path = VoicebackSite; sourceTree = \"<group>\"; };"),
("DB0200000000000B /* Info.plist */,","A10000000000000000000002,"),
("DB01000000000008 /* Assets.xcassets in Resources */,","A10000000000000000000001,")]:
    assert s.count(anchor)==1,anchor
    s=s.replace(anchor,anchor+"\n\t\t"+line)
for anchor,line in [
    ("/* Begin PBXBuildFile section */","A10000000000000000000003 = {isa = PBXBuildFile; productRef = A10000000000000000000004; };"),
    ("DB01000000000009 /* MWDATCore in Frameworks */,","A10000000000000000000003,"),
    ("DB0A000000000001 /* MWDATCore */,","A10000000000000000000004,"),
    ("/* Begin XCSwiftPackageProductDependency section */","A10000000000000000000004 = {isa = XCSwiftPackageProductDependency; package = DB09000000000001; productName = MWDATCamera; };")]:
    assert s.count(anchor)==1,anchor
    s=s.replace(anchor,anchor+"\n\t\t"+line)
pb.write_text(s)
vm=app/"ViewModels/DisplayViewModel.swift"
vm.write_text(vm.read_text()+"\n"+(root/"ios/GlassesCamera.swift").read_text())
info=app/"Info.plist"
p=plistlib.loads(info.read_bytes())
p.update(CFBundleDisplayName="Voiceback",NSCameraUsageDescription="Use this iPhone camera for local phrase recognition with your consent.")
p["NSMicrophoneUsageDescription"] = "Use the microphone only when you start on-device listener transcription."
p["NSSpeechRecognitionUsageDescription"] = "Recognize listener speech only on this device. No network fallback."
p["NSBluetoothAlwaysUsageDescription"] = "Connect Meta glasses or an optional heart rate sensor that you select. Pulse stays on this phone."
info.write_bytes(plistlib.dumps(p))
shutil.copy2(args.checkout/"LICENSE",args.destination/"META-LICENSE")
print(args.destination/"DisplayAccess.xcodeproj")
