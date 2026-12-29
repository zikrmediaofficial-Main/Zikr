import { existsSync, readFileSync } from "node:fs";
import { getIosAssociatedDomainAppIdStatus } from "./lib/ios-associated-domain-contract.mjs";

const requiredFiles = [
  "capacitor.config.json",
  "mobile-shell/index.html",
  "android/app/src/main/AndroidManifest.xml",
  "android/app/src/main/res/xml/file_paths.xml",
  "android/gradle/wrapper/gradle-wrapper.properties",
  "android/app/src/main/java/com/zikr/app/MainActivity.java",
  "android/app/src/main/res/drawable/ic_stat_zikr.xml",
  "android/app/src/main/res/drawable/splash.xml",
  "ios/App/App/Info.plist",
  "ios/App/App/AppDelegate.swift",
  "ios/App/App/App.entitlements",
  "ios/App/App.xcodeproj/project.pbxproj",
  "ios/App/Podfile",
  "android/variables.gradle",
  "android/capacitor.settings.gradle",
  "android/app/capacitor.build.gradle",
  "pnpm-lock.yaml",
  "mobile/capacitor-dependencies.json",
  "src/app/.well-known/assetlinks.json/route.ts",
  "src/app/.well-known/apple-app-site-association/route.ts",
  "src/components/layout/native-capacitor-bridge.tsx",
  "src/components/layout/native-google-oauth-handler.tsx",
  "public/sw.js",
  "public/audio/adhan.mp3",
  "public/audio/salawat.m4a",
  "android/app/src/main/res/raw/adhan.wav",
  "android/app/src/main/res/raw/salawat.wav",
  "ios/App/App/Resources/adhan.wav",
  "ios/App/App/Resources/salawat.wav",
  "public/manifest.webmanifest",
  "public/offline-content/v1/manifest.json",
  "src/lib/offline-pack.ts",
];

const failures = [];
const releaseCheck = process.env.MOBILE_RELEASE_CHECK === "1";
const releasePlatform = process.env.MOBILE_RELEASE_PLATFORM || "all";
const releaseChannel = process.env.MOBILE_RELEASE_CHANNEL || "store";

for (const file of requiredFiles) {
  if (!existsSync(file)) failures.push(`Missing required mobile/offline file: ${file}`);
}

const read = file => (existsSync(file) ? readFileSync(file, "utf8") : "");
let capacitor = {};
let capacitorDeps = {};
let packageJson = {};
try {
  capacitor = JSON.parse(read("capacitor.config.json") || "{}");
  capacitorDeps = JSON.parse(read("mobile/capacitor-dependencies.json") || "{}");
  packageJson = JSON.parse(read("package.json") || "{}");
} catch (error) {
  failures.push(`Mobile configuration JSON is invalid: ${error instanceof Error ? error.message : "unknown error"}`);
}
const packageDependencies = { ...(packageJson.dependencies || {}), ...(packageJson.devDependencies || {}) };
if (!packageDependencies["@capgo/capacitor-social-login"]) failures.push("package.json is missing @capgo/capacitor-social-login required for Android native Google login");

const pnpmLock = read("pnpm-lock.yaml");
const androidCapacitorSettings = read("android/capacitor.settings.gradle");
const androidCapacitorBuild = read("android/app/capacitor.build.gradle");
const capacitorCoreVersion = packageDependencies["@capacitor/core"];
const capacitorAndroidVersion = packageDependencies["@capacitor/android"];
const socialLoginLock = pnpmLock.match(/^      '@capgo\/capacitor-social-login':\n        specifier: [^\n]+\n        version: ([^(]+)\(@capacitor\/core@([^)]+)\)/m);
if (!socialLoginLock) {
  failures.push("pnpm-lock.yaml must resolve @capgo/capacitor-social-login against the installed @capacitor/core version");
} else {
  const expectedSocialLoginPath = `../node_modules/.pnpm/@capgo+capacitor-social-login@${socialLoginLock[1]}_@capacitor+core@${socialLoginLock[2]}/node_modules/@capgo/capacitor-social-login/android`;
  if (!androidCapacitorSettings.includes("include ':capgo-capacitor-social-login'") ||
      !androidCapacitorSettings.includes(`new File('${expectedSocialLoginPath}')`)) {
    failures.push("Android Capacitor settings must link the locked Capgo Social Login plugin");
  }
}
if (!capacitorCoreVersion || !capacitorAndroidVersion ||
    !androidCapacitorSettings.includes(`@capacitor+android@${capacitorAndroidVersion}_@capacitor+core@${capacitorCoreVersion}`)) {
  failures.push("Android Capacitor settings must use the exact @capacitor/android and @capacitor/core versions from package.json");
}
const linkedCoreVersions = [...androidCapacitorSettings.matchAll(/@capacitor\+core@([0-9]+\.[0-9]+\.[0-9]+)/g)].map(match => match[1]);
if (!capacitorCoreVersion || linkedCoreVersions.length === 0 || linkedCoreVersions.some(version => version !== capacitorCoreVersion)) {
  failures.push("Android Capacitor plugin paths must all use the locked @capacitor/core version");
}
if (androidCapacitorSettings.includes("include ':capacitor-cli'")) failures.push("Capacitor CLI must not be registered as an Android native plugin project");
if (androidCapacitorSettings.endsWith("\n\n")) failures.push("Android Capacitor settings must not retain the extra trailing blank line removed by cap sync");
if (!androidCapacitorBuild.includes("implementation project(':capgo-capacitor-social-login')")) {
  failures.push("Android Capacitor build must depend on capgo-capacitor-social-login for native Google login");
}

const mobileWebDir = typeof capacitor.webDir === "string" ? capacitor.webDir.trim() : "";
if (!mobileWebDir || !existsSync(`${mobileWebDir}/index.html`)) {
  failures.push("Capacitor webDir must resolve to a directory containing a root index.html entry point.");
}
if (capacitor.appId !== "com.zikr.app") failures.push("Capacitor appId must be com.zikr.app");
if (capacitor.appName !== "ZIKR | ذِكرٌ") failures.push("Capacitor appName must be ZIKR | ذِكرٌ");
// Same rule as verify-release-metadata: the canonical origin is declared once, in
// src/lib/site.ts. A literal copy here went stale the moment the site moved to the
// Cloudflare custom domain, and the native shell kept loading the retired host.
const canonicalOrigin = (() => {
  try {
    const match = readFileSync("src/lib/site.ts", "utf8").match(/CUSTOM_DOMAIN_URL\s*=\s*"([^"]+)"/);
    return match ? match[1] : null;
  } catch {
    return null;
  }
})();
const canonicalHost = canonicalOrigin ? canonicalOrigin.replace(/^https?:\/\//, "").replace(/\/$/, "") : "";
if (!canonicalOrigin) failures.push("src/lib/site.ts must declare CUSTOM_DOMAIN_URL");
// The app is its own product: it carries its own screens and data pack and must
// not load the website inside a WebView. A server.url here would turn the APK
// back into the site in a shell, which the owner ruled out.
else if (capacitor.server?.url) {
  failures.push("capacitor.config.json must not set server.url; the app ships its own bundle in mobile-shell");
} else {
  for (const file of ["mobile-shell/index.html", "mobile-shell/app.js", "mobile-shell/styles.css", "scripts/build-app-pack.mjs"]) {
    if (!existsSync(file)) failures.push(`the app bundle is missing ${file}`);
  }
}

for (const dependency of ["@capacitor/core", "@capacitor/android", "@capacitor/ios", "@capacitor/app"]) {
  if (!capacitorDeps.dependencies?.[dependency] && !capacitorDeps.devDependencies?.[dependency]) failures.push(`Mobile dependency manifest missing ${dependency}`);
  if (!packageDependencies[dependency]) failures.push(`package.json is missing installed mobile dependency ${dependency}`);
}
if (!packageDependencies["@capacitor/cli"]) failures.push("package.json is missing @capacitor/cli; native sync cannot run from the repository");

const mobileDependencies = { ...(capacitorDeps.dependencies || {}), ...(capacitorDeps.devDependencies || {}) };
const nativeDependencyNames = Object.keys(packageDependencies).filter(name =>
  /^(?:@capacitor|@capawesome|@capgo)\//.test(name),
);
for (const dependency of nativeDependencyNames) {
  if (!mobileDependencies[dependency]) {
    failures.push(`Mobile dependency manifest missing ${dependency}`);
  } else if (mobileDependencies[dependency] !== packageDependencies[dependency]) {
    failures.push(`Mobile dependency manifest version for ${dependency} does not match package.json`);
  }
}
for (const dependency of Object.keys(mobileDependencies)) {
  if (!nativeDependencyNames.includes(dependency)) {
    failures.push(`Mobile dependency manifest contains uninstalled native package ${dependency}`);
  }
}
if (capacitorDeps.dependencies?.["@capacitor-community/biometric-auth"]) failures.push("Mobile dependency manifest references the nonexistent @capacitor-community/biometric-auth package");

for (const host of ["*.supabase.co", "accounts.google.com", "api.alquran.cloud", "hadithapi.com"]) {
  if (!capacitor.server?.allowNavigation?.includes(host)) failures.push(`Capacitor allowNavigation missing ${host}`);
}

const androidManifest = read("android/app/src/main/AndroidManifest.xml");
for (const token of [
  "android.permission.POST_NOTIFICATIONS",
  "android.permission.CAMERA",
  "android.permission.RECORD_AUDIO",
  'android:autoVerify="true"',
  `android:host="${canonicalHost}"`,
  'android:pathPrefix="/kids"',
  'android:scheme="com.zikr.app"',
  'android:supportsRtl="true"',
]) {
  if (!androidManifest.includes(token)) failures.push(`Android manifest missing ${token}`);
}
const httpsCallbackHost = new RegExp(
  `android:scheme="https"[\\s\\S]*?android:host="${canonicalHost.replace(/\./g, "\\.")}"[\\s\\S]*?android:pathPrefix="/auth/callback"`,
);
if (httpsCallbackHost.test(androidManifest)) {
  failures.push("Android must leave the HTTPS OAuth callback in the browser for the server-side code exchange.");
}
for (const routePrefix of ["/quran", "/hadith", "/library", "/dua", "/stories", "/kids"]) {
  if (!androidManifest.includes('android:pathPrefix="' + routePrefix + '"')) {
    failures.push("Android App Links missing public route prefix " + routePrefix);
  }
}

for (const permission of ["android.permission.READ_MEDIA_AUDIO", "android.permission.WRITE_EXTERNAL_STORAGE"]) {
  if (androidManifest.includes(permission)) failures.push(`Android manifest must not request unused broad storage permission ${permission}`);
}


const fileProviderPaths = read("android/app/src/main/res/xml/file_paths.xml");
if (fileProviderPaths.includes("<external-path")) {
  failures.push("Android FileProvider must not expose the shared external-storage root; keep files app-private.");
}
for (const token of [
  '<files-path name="my_app_files" path="." />',
  '<cache-path name="my_cache_images" path="." />',
]) {
  if (!fileProviderPaths.includes(token)) failures.push("Android FileProvider must retain the app-private path " + token);
}

const gradleProperties = read("android/gradle.properties");
const circleCiConfig = read(".circleci/config.yml");
const configuredMetaspace = Number(gradleProperties.match(/MaxMetaspaceSize=([0-9]+)m/)?.[1] ?? 0);
const circleCiMetaspaceCaps = [...circleCiConfig.matchAll(/MaxMetaspaceSize=([0-9]+)m/g)].map(match => Number(match[1]));
if (configuredMetaspace <= 0) failures.push("Android Gradle project must declare an explicit MaxMetaspaceSize.");
if (circleCiMetaspaceCaps.some(cap => cap < configuredMetaspace)) {
  failures.push("CircleCI Android release overrides must not lower MaxMetaspaceSize below android/gradle.properties.");
}

const plist = read("ios/App/App/Info.plist");
const appBoundDomainBlock = plist.split("<key>WKAppBoundDomains</key>")[1]?.split("</array>")[0] ?? "";
const appBoundDomains = new Set(
  appBoundDomainBlock.split("<string>").slice(1).map(value => value.split("</string>")[0]).filter(Boolean),
);
if (appBoundDomains.size > 10) failures.push("iOS WKAppBoundDomains must stay within Apple’s 10-domain limit");
for (const host of ["www.youtube.com", "www.youtube-nocookie.com"]) {
  if (capacitor.server?.allowNavigation?.includes(host) && !appBoundDomains.has(host)) {
    failures.push(`iOS WKAppBoundDomains missing ${host} required by embedded video routes`);
  }
}
if (plist.includes("<key>NSFaceIDUsageDescription</key>")) {
  failures.push("Do not request Face ID permission until a supported native biometric feature is implemented.");
}
const mobileReadme = read("mobile/README.md");
if (!mobileReadme.includes("does not request Face ID permission")) {
  failures.push("The mobile runtime guide must state that no Face ID permission is requested while biometric UI is unavailable.");
}
const biometricDependencies = Object.keys(capacitorDeps.dependencies ?? {}).filter(name => /biometric/i.test(name));
if (biometricDependencies.length > 0) {
  failures.push("Do not add a biometric plugin until the native biometric feature is implemented and reviewed.");
}
for (const token of [
  "<string>com.zikr.app</string>",
  "<key>NSCameraUsageDescription</key>",
  "<key>NSLocationWhenInUseUsageDescription</key>",
  "<key>NSPhotoLibraryUsageDescription</key>",
  "<key>NSPhotoLibraryAddUsageDescription</key>",
  "<key>NSMicrophoneUsageDescription</key>",
  "<string>audio</string>",
  "<string>remote-notification</string>",
  "<key>WKAppBoundDomains</key>",
]) {
  if (!plist.includes(token)) failures.push(`iOS Info.plist missing ${token}`);
}
for (const token of ["<key>NSPhotoLibraryUsageDescription</key>", "<key>NSPhotoLibraryAddUsageDescription</key>"]) {
  const occurrences = plist.split(token).length - 1;
  if (occurrences !== 1) failures.push(`Info.plist must declare ${token} exactly once`);
}

const entitlements = read("ios/App/App/App.entitlements");
if (!entitlements.includes(`applinks:${canonicalHost}`)) failures.push(`iOS entitlements missing production associated domain ${canonicalHost}`);

const pbxproj = read("ios/App/App.xcodeproj/project.pbxproj");
const iosPodfile = read("ios/App/Podfile");
const iosPodPackages = {
  Capacitor: "@capacitor/ios",
  CapacitorCordova: "@capacitor/ios",
  CapacitorApp: "@capacitor/app",
  CapacitorBrowser: "@capacitor/browser",
  CapacitorCamera: "@capacitor/camera",
  CapacitorFilesystem: "@capacitor/filesystem",
  CapacitorGeolocation: "@capacitor/geolocation",
  CapacitorHaptics: "@capacitor/haptics",
  CapacitorKeyboard: "@capacitor/keyboard",
  CapacitorLocalNotifications: "@capacitor/local-notifications",
  CapacitorNetwork: "@capacitor/network",
  CapacitorPreferences: "@capacitor/preferences",
  CapacitorPushNotifications: "@capacitor/push-notifications",
  CapacitorShare: "@capacitor/share",
  CapacitorSplashScreen: "@capacitor/splash-screen",
  CapacitorStatusBar: "@capacitor/status-bar",
  CapawesomeCapacitorBackgroundTask: "@capawesome/capacitor-background-task",
};
if (!iosPodfile.includes("require_relative '../../node_modules/@capacitor/ios/scripts/pods_helpers'")) {
  failures.push("iOS CocoaPods helpers must resolve through the stable node_modules symlink.");
}
if (iosPodfile.includes("node_modules/.pnpm/")) {
  failures.push("iOS Podfile must not pin transient pnpm store paths that change when Capacitor packages are upgraded.");
}
for (const [pod, packageName] of Object.entries(iosPodPackages)) {
  if (!packageDependencies[packageName]) failures.push(`iOS CocoaPods dependency is missing from package.json: ${packageName}`);
  if (!iosPodfile.includes(`pod '${pod}', :path => '../../node_modules/${packageName}'`)) {
    failures.push(`iOS CocoaPods path for ${pod} must resolve through ../../node_modules/${packageName}.`);
  }
}
const configuredIosScheme = capacitor.ios?.scheme ?? "App";
if (configuredIosScheme !== "App") {
  failures.push(`Capacitor iOS scheme must match the Xcode App target; received "${configuredIosScheme}".`);
}
if (!pbxproj.includes("name = App;") || !iosPodfile.includes("target 'App' do")) {
  failures.push("The iOS Xcode target and CocoaPods target must remain aligned on App.");
}
const iosDeploymentTargets = [...pbxproj.matchAll(/IPHONEOS_DEPLOYMENT_TARGET = ([0-9.]+);/g)]
  .map(match => match[1]);
if (
  !iosPodfile.includes("platform :ios, '15.0'") ||
  iosDeploymentTargets.length === 0 ||
  iosDeploymentTargets.some(target => target !== "15.0")
) {
  failures.push("Capacitor 7 iOS deployment must be consistently set to iOS 15.0 in CocoaPods and every Xcode build configuration.");
}
for (const token of ["adhan.wav in Resources", "salawat.wav in Resources", "CODE_SIGN_ENTITLEMENTS = App/App.entitlements;"]) {
  if (!pbxproj.includes(token)) failures.push(`iOS Xcode project missing ${token}`);
}

const bridge = read("src/components/layout/native-capacitor-bridge.tsx");
for (const token of ["zikrNative", "networkStatusChange", "Share", "Camera", "Filesystem", "Haptics", "scheduleLocalNotification", "cancelLocalNotifications"]) {
  if (!bridge.includes(token)) failures.push(`Native bridge missing ${token}`);
}
const nativePluginImports = [
  ["App", "@capacitor/app"],
  ["Browser", "@capacitor/browser"],
  ["Camera", "@capacitor/camera"],
  ["Filesystem", "@capacitor/filesystem"],
  ["Geolocation", "@capacitor/geolocation"],
  ["Haptics", "@capacitor/haptics"],
  ["LocalNotifications", "@capacitor/local-notifications"],
  ["Network", "@capacitor/network"],
  ["Share", "@capacitor/share"],
  ["SplashScreen", "@capacitor/splash-screen"],
  ["StatusBar", "@capacitor/status-bar"],
];
for (const [plugin, packageName] of nativePluginImports) {
  if (!packageDependencies[packageName]) failures.push(`package.json is missing native plugin ${packageName}`);
  if (!bridge.includes(`import { ${plugin} } from "${packageName}";`)) failures.push(`Native bridge must import ${plugin} directly from ${packageName}`);
  if (!bridge.includes(`${plugin}: ${plugin} as unknown as CapacitorPlugin`)) failures.push(`Native bridge must register the direct ${plugin} export`);
}
if (bridge.includes("capacitor.Plugins") || bridge.includes("Capacitor.Plugins")) {
  failures.push("Native bridge must not depend on the deprecated Capacitor.Plugins registry");
}
if (bridge.includes('parsed.protocol === "com.zikr.app:"') && bridge.includes("exchangeCodeForSession")) {
  failures.push("Native bridge must not exchange the Google OAuth session; NativeGoogleOAuthHandler is the single callback owner");
}

const mainActivity = read("android/app/src/main/java/com/zikr/app/MainActivity.java");
for (const token of [
  "ModifiedMainActivityForSocialLoginPlugin",
  "REQUEST_AUTHORIZE_GOOGLE_MIN",
  "handleGoogleLoginIntent",
]) {
  if (!mainActivity.includes(token)) failures.push(`Android MainActivity missing native Google plugin integration: ${token}`);
}

const nativeOAuth = read("src/components/layout/native-google-oauth-handler.tsx");
for (const token of ["Capacitor.isNativePlatform", "appUrlOpen", "getLaunchUrl", "exchangeCodeForSession", "com.zikr.app:", "/callback"]) {
  if (!nativeOAuth.includes(token)) failures.push(`Native Google OAuth handler missing ${token}`);
}

const googleButton = read("src/features/auth/components/google-oauth-button.tsx");
for (const token of [
  'import { SocialLogin } from "@capgo/capacitor-social-login"',
  'Capacitor.getPlatform() === "android"',
  "SocialLogin.initialize({",
  'provider: "google"',
  "signInWithIdToken({",
  "window.location.replace(safeNext)",
  "NEXT_PUBLIC_GOOGLE_WEB_CLIENT_ID",
  "response.result.responseType !== \"online\"",
]) {
  if (!googleButton.includes(token)) failures.push(`Android native Google sign-in is missing ${token}`);
}
for (const token of [
  "Capacitor.isNativePlatform()",
  'new URL("/auth/callback", PRODUCTION_URL)',
  'url.searchParams.set("native", "1")',
  'url.searchParams.set("next", nextPath)',
  "Browser.open({ url: data.url })",
]) {
  if (!googleButton.includes(token)) failures.push(`Google OAuth button missing HTTPS native callback bridge behavior: ${token}`);
}
if (!googleButton.includes("skipBrowserRedirect: true")) failures.push("Google OAuth button must keep browser redirect disabled so the native callback remains app-owned.");

const callbackRoute = read("src/app/(ar)/auth/callback/route.ts");
for (const pattern of [
  /searchParams\.get\(['"]native['"]\)\s*===\s*['"]1['"]/, 
  /new URL\(\s*['"]com\.zikr\.app:\/\/auth\/callback['"]\s*\)/,
  /nativeUrl\.searchParams\.set\(\s*['"]code['"]\s*,\s*code\s*\)/,
]) {
  if (!pattern.test(callbackRoute)) failures.push(`Auth callback route missing native bridge behavior: ${pattern}`);
}

const assetLinksRoute = read("src/app/.well-known/assetlinks.json/route.ts");
if (!assetLinksRoute.includes("CURRENT_RELEASE_FINGERPRINT")) {
  failures.push("Android App Links endpoint has no production certificate fallback");
}
if (!assetLinksRoute.includes('package_name: \'com.zikr.app\'')) {
  failures.push("Android App Links endpoint is not bound to com.zikr.app");
}

const loader = read("src/components/layout/native-capacitor-bridge-loader.tsx");
if (!loader.includes("NativeGoogleOAuthHandler")) failures.push("Native bridge loader must mount NativeGoogleOAuthHandler");

const offlineManifestPath = "public/offline-content/v1/manifest.json";
try {
  const manifest = JSON.parse(read(offlineManifestPath));
  if (!manifest.version || !manifest.generatedAt) failures.push("Offline manifest is missing version/generatedAt");
  if (!manifest.datasets || typeof manifest.datasets !== "object") failures.push("Offline manifest has no datasets map");
  if (!Array.isArray(manifest.routes) || manifest.routes.length < 20) failures.push("Offline manifest must contain the public route inventory");
  for (const [dataset, definition] of Object.entries(manifest.datasets || {})) {
    if (!definition?.path || !definition?.count) { failures.push(`Offline dataset ${dataset} is missing path/count metadata`); continue; }
    if (!definition.path.startsWith("/offline-content/")) { failures.push(`Offline dataset ${dataset} path is outside /offline-content/`); continue; }
    const localPath = definition.path.replace(/^\//, "");
    if (!existsSync(`public/${localPath}`)) failures.push(`Offline dataset file missing: public/${localPath}`);
  }
} catch (error) {
  failures.push(`Offline manifest is invalid JSON: ${error instanceof Error ? error.message : "unknown error"}`);
}

const offlinePack = read("src/lib/offline-pack.ts");
for (const token of ["offline_manifest", "requestOfflineRouteCache", "cacheRoutes?: boolean", "offline-content-version-v7", "fullyComplete", "additionalRoutes"]) {
  if (!offlinePack.includes(token)) failures.push(`Offline pack is missing ${token}`);
}

const serviceWorker = read("public/sw.js");
const swCacheVersion = serviceWorker.match(/const CACHE_NAME = "([^"]+)"/)?.[1] ?? "";
if (!/^zikr-v\d+$/.test(swCacheVersion)) failures.push("Service worker must declare a versioned app-shell cache name");
for (const token of [`CACHE_NAME = "${swCacheVersion}"`, 'APP_SHELL_CACHE_PATTERN = /^zikr-v\\d+$/', 'APP_SHELL_CACHE_PATTERN.test(cacheName)', '"/settings"', "OFFLINE_CONTENT_PREFIX", "CACHE_OFFLINE_ROUTES", "cacheReferencedStaticAssets"]) {
  if (!serviceWorker.includes(token)) failures.push(`Service worker missing ${token}`);
}

if (serviceWorker.includes('if (request.headers.get("accept")?.includes("text/html"))') && serviceWorker.includes('cache.put(request, response.clone())')) {
  const htmlHandlerStart = serviceWorker.indexOf('if (request.headers.get("accept")?.includes("text/html"))');
  const htmlHandlerEnd = serviceWorker.indexOf('\n  event.respondWith(', htmlHandlerStart + 10);
  const htmlHandler = serviceWorker.slice(htmlHandlerStart, htmlHandlerEnd === -1 ? htmlHandlerStart + 2500 : htmlHandlerEnd);
  if (htmlHandler.includes('cache.put(request, response.clone())')) {
    failures.push("Service worker must not cache generic HTML responses");
  }
}
if (serviceWorker.match(/const CORE_INSTALL_ASSETS = \[([\s\S]*?)\];/)) {
  const coreAssets = serviceWorker.match(/const CORE_INSTALL_ASSETS = \[([\s\S]*?)\];/)[1];
  if (coreAssets.includes('"/"')) failures.push("Service worker must not pre-cache the root HTML route");
}

if (releaseCheck && releaseChannel === "store" && ["all", "android"].includes(releasePlatform) && !process.env.NEXT_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim()) failures.push("NEXT_PUBLIC_GOOGLE_WEB_CLIENT_ID is required for Android native Google sign-in in store builds.");
if (releaseCheck && releaseChannel === "store" && ["all", "android"].includes(releasePlatform) && !process.env.ANDROID_APP_LINKS_SHA256) failures.push("ANDROID_APP_LINKS_SHA256 is required for a Play Store release; provide the real release signing certificate SHA-256 fingerprint.");
if (releaseCheck && releaseChannel === "store" && ["all", "ios"].includes(releasePlatform)) {
  const iosAppIdStatus = getIosAssociatedDomainAppIdStatus({
    appId: process.env.IOS_ASSOCIATED_DOMAIN_APP_ID,
    vercelEnv: "production",
  });
  if (iosAppIdStatus.status !== "pass") failures.push(iosAppIdStatus.detail);
}
if (releaseCheck && !["all", "android", "ios"].includes(releasePlatform)) failures.push("MOBILE_RELEASE_PLATFORM must be one of: all, android, ios.");

if (failures.length) {
  for (const failure of failures) console.error(`❌ ${failure}`);
  process.exit(1);
}

console.log("✅ Mobile readiness, offline pack, and native OAuth checks passed");
