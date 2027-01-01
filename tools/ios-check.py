"""Fail closed before running the DEV simulator build."""
import base64
import hashlib
import json
import plistlib
import re
import struct
import xml.etree.ElementTree as ET
from pathlib import Path

root = Path(__file__).resolve().parents[1]
project = root / "ios/App"
app = project / "App"
web = app / "public"


def check(ok, label):
    if not ok:
        raise SystemExit("FAIL iOS DEV " + label)


pbx = (project / "App.xcodeproj/project.pbxproj").read_text(encoding="utf8")
check(re.findall(r"PRODUCT_BUNDLE_IDENTIFIER = ([^;]+);", pbx) == ["com.nakgo.app.dev"] * 2, "bundle")
check("DEVELOPMENT_TEAM =" not in pbx and "PrivacyInfo.xcprivacy in Resources */," in pbx, "target")
scene = (app / "SceneDelegate.swift").read_text(encoding="utf8")
check('#if !DEBUG\n#error(' in scene and 'registerPluginInstance(DevLinks())' in scene, "DEV guard")
check('window?.rootViewController = NakGoController()' in scene, "native controller")
info = plistlib.loads((app / "Info.plist").read_bytes())
check(info["CFBundleDisplayName"] == "NakGo DEV" and "NSAppTransportSecurity" not in info, "ATS")
check({k for k in info if k.endswith("UsageDescription")} == {
    "NSCameraUsageDescription", "NSLocationWhenInUseUsageDescription", "NSPhotoLibraryUsageDescription"
}, "permissions")
privacy = plistlib.loads((app / "PrivacyInfo.xcprivacy").read_bytes())
check(not privacy["NSPrivacyTracking"] and not privacy["NSPrivacyTrackingDomains"]
      and len(privacy["NSPrivacyCollectedDataTypes"]) >= 8, "privacy")
for story in ("Main", "LaunchScreen"):
    ET.parse(app / ("Base.lproj/" + story + ".storyboard"))
for folder in ("AppIcon.appiconset", "Splash.imageset"):
    assets = app / "Assets.xcassets" / folder
    for entry in json.loads((assets / "Contents.json").read_bytes())["images"]:
        data = (assets / entry["filename"]).read_bytes()
        size = 1024 if folder.startswith("AppIcon") else 128 * int(entry["scale"][0])
        check(struct.unpack(">IIBB", data[16:26]) == (size, size, 8, 2), folder)
cfg = json.loads((app / "capacitor.config.json").read_bytes())
check(cfg["appId"] == "com.nakgo.app.dev" and cfg["server"] == {"androidScheme": "https"}
      and cfg["loggingBehavior"] == "none" and cfg["ios"]["webContentsDebuggingEnabled"] is False,
      "native config")
html = (web / "index.html").read_text(encoding="utf8")
check(set(re.findall(r"https://([\w.-]+)\.supabase\.co", html)) == {"axkotffqrsddbrazhcwj"}
      and not any(s in html for s in ("nakgo.vercel.app", "sb_secret_", "service_role", "unsafe-eval"))
      and "https://nakgo-account-deletion-dev.yagizyedek8.workers.dev/hesap-silme" in html, "endpoints")
policy = re.search(r'Content-Security-Policy" content="([^"]+)"', html).group(1)
check("connect-src 'self' https://axkotffqrsddbrazhcwj.supabase.co" in policy.split("; ")
      and "unsafe-" not in policy and "cdn.jsdelivr.net" not in policy, "CSP")
sdk = (web / "supabase.js").read_bytes()
sri = base64.b64encode(hashlib.sha384(sdk).digest()).decode()
check("script.integrity = 'sha384-" + sri + "'" in html and "script.src = '/supabase.js'" in html, "SRI")
check("detectSessionInUrl:false" in html and "DevLinks.openContact" in html, "auth and contact")
check(not any(f.suffix.lower() in {".p8", ".p12", ".pem", ".mobileprovision"} or f.name.startswith(".env")
              for f in app.rglob("*")), "signing material")
print("PASS iOS DEV project, privacy, assets, transport, auth, CSP and SDK integrity")
