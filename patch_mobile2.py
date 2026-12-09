import io

p = "scripts/verify-mobile-readiness.mjs"
s = io.open(p, encoding="utf-8").read()

# token list: build the host token from the canonical origin
old = """  'android:host="zikrmediaofficial.vercel.app"',"""
new = """  `android:host="${canonicalHost}"`,"""
assert old in s
s = s.replace(old, new, 1)

old = """if (/android:scheme="https"[\\s\\S]*?android:host="zikrmediaofficial\\.vercel\\.app"[\\s\\S]*?android:pathPrefix="\\/auth\\/callback"/.test(androidManifest)) {"""
new = """const httpsCallbackHost = new RegExp(
  `android:scheme="https"[\\\\s\\\\S]*?android:host="${canonicalHost.replace(/\\./g, "\\\\.")}"[\\\\s\\\\S]*?android:pathPrefix="/auth/callback"`,
);
if (httpsCallbackHost.test(androidManifest)) {"""
assert old in s, "callback regex not found"
s = s.replace(old, new, 1)

old = """if (!entitlements.includes("applinks:zikrmediaofficial.vercel.app")) failures.push("iOS entitlements missing production associated domain");"""
new = """if (!entitlements.includes(`applinks:${canonicalHost}`)) failures.push(`iOS entitlements missing production associated domain ${canonicalHost}`);"""
assert old in s
s = s.replace(old, new, 1)

# define canonicalHost next to canonicalOrigin
old = """if (!canonicalOrigin) failures.push("src/lib/site.ts must declare CUSTOM_DOMAIN_URL");"""
new = """const canonicalHost = canonicalOrigin ? canonicalOrigin.replace(/^https?:\\/\\//, "").replace(/\\/$/, "") : "";
if (!canonicalOrigin) failures.push("src/lib/site.ts must declare CUSTOM_DOMAIN_URL");"""
assert old in s
s = s.replace(old, new, 1)

io.open(p, "w", encoding="utf-8").write(s)
print("mobile readiness now derives every host binding from src/lib/site.ts")
