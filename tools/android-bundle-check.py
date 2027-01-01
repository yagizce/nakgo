"""Offline check of the unsigned DEV rehearsal artifact. Never takes a signing key."""
import argparse
import hashlib
import json
import re
import subprocess
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

def check(ok, reason):
    if not ok:
        raise SystemExit("FAIL " + reason)

args = argparse.ArgumentParser()
args.add_argument("bundle", type=Path)
args.add_argument("bundletool")
opts = args.parse_args()
bundle = "--bundle=" + str(opts.bundle)
java = ["java", "-jar", opts.bundletool]
subprocess.run(java + ["validate", bundle], check=True, stdout=subprocess.DEVNULL)
root = ET.fromstring(subprocess.check_output(java + ["dump", "manifest", bundle]))
android = "{http://schemas.android.com/apk/res/android}"
package = "com.nakgo.app.dev"
check(root.get("package") == package, "DEV package")
sdk = root.find("uses-sdk")
check(sdk.get(android+"targetSdkVersion") == "36" and sdk.get(android+"minSdkVersion") == "24", "SDK")
app = root.find("application")
for key in ("debuggable", "testOnly", "usesCleartextTraffic", "allowBackup"):
    check(app.get(android+key, "false" if key in ("debuggable", "testOnly") else "") == "false", key)
internal = package+".DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION"
check({p.get(android+"name") for p in root if p.tag.startswith("uses-permission")} ==
      {"android.permission.INTERNET", internal}, "permissions")
check(any(p.get(android+"name")==internal and p.get(android+"protectionLevel") in ("signature","2","0x00000002")
          for p in root.findall("permission")), "internal signature")
for item in app:
    if item.get(android+"exported") == "true":
        check((item.tag, item.get(android+"name"), item.get(android+"permission")) in {
            ("activity", "com.nakgo.app.MainActivity", None),
            ("receiver", "androidx.profileinstaller.ProfileInstallReceiver", "android.permission.DUMP")
        }, "exported component")

with zipfile.ZipFile(opts.bundle) as z:
    check(z.testzip() is None and len(set(z.namelist())) == len(z.namelist()), "ZIP integrity")
    check(not any(re.search(r"(?i)(\.(p12|pem|key|keystore|jks|rsa|dsa|sf|ec)$|/\.env)", n)
                  for n in z.namelist()), "unexpected key, environment or signature")
    prefix = "base/assets/"
    config = json.loads(z.read(prefix+"capacitor.config.json"))
    check(config["server"] == {"androidScheme":"https"}, "local WebView")
    # Capacitor's shared www is overwritten by the next iOS sync.
    web = Path(__file__).resolve().parents[1] / "android/app/src/main/assets/public"
    expected = {f.relative_to(web).as_posix() for f in web.rglob("*") if f.is_file()}
    packaged = {n[len(prefix+"public/"):] for n in z.namelist()
                if n.startswith(prefix+"public/") and not n.endswith("/")}
    check({"index.html", "manifest.webmanifest", "supabase.js"} <= expected == packaged, "asset inventory")
    for f in web.rglob("*"):
        if f.is_file():
            check(z.read(prefix+"public/"+f.relative_to(web).as_posix()) == f.read_bytes(), "asset mismatch")
    html = z.read(prefix+"public/index.html").decode()
    check("nakgo.vercel.app" not in html and "sb_secret_" not in html and
          "https://nakgo-account-deletion-dev.yagizyedek8.workers.dev/hesap-silme" in html, "DEV endpoints")
    policy = re.search(r'Content-Security-Policy" content="([^"]+)"', html).group(1)
    check("connect-src 'self' https://axkotffqrsddbrazhcwj.supabase.co" in policy.split("; ") and
          "unsafe-" not in policy and "cdn.jsdelivr.net" not in policy, "CSP")
print("PASS DEV only", hashlib.sha256(opts.bundle.read_bytes()).hexdigest())
