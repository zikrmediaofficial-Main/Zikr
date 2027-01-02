/**
 * Content-Security-Policy builder.
 *
 * The policy is static on purpose. It used to carry a per-request nonce with
 * 'strict-dynamic', which only works while every response is rendered per
 * request: once prerendered HTML is served from the Worker cache, the nonce
 * baked into that HTML no longer matches the nonce in the response header, and
 * the browser blocks every script on the page (no hydration, dead menus).
 * A static policy keeps the host allow-lists and inline-style rules and drops
 * the nonce machinery.
 */

const SCRIPT_HOSTS = "https://static.cloudflareinsights.com https://pagead2.googlesyndication.com https://partner.googleadservices.com https://www.googletagservices.com https://adservice.google.com https://fundingchoicesmessages.google.com https://www.googletagmanager.com https://va.vercel-scripts.com";

export function buildContentSecurityPolicy(): string {
  const dev = process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : "";
  // No hash and no nonce in script-src on purpose: per CSP, a hash or nonce in
  // the directive makes browsers ignore 'unsafe-inline', and Next.js ships inline
  // bootstrap scripts that a prerendered (cached) page cannot be re-hashed for.
  // A hash here silently killed hydration on every cached page.
  const script = `script-src 'self' 'unsafe-inline'${dev} ${SCRIPT_HOSTS};`;
  // img-src carries https://*.ytimg.com (not only i.ytimg.com) because YouTube
  // serves thumbnails from i1..i4.ytimg.com as well as i.ytimg.com; the exact
  // host alone blocked those variants in the browser console on /stories.
  return `default-src 'self'; ${script} style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' blob: data: https://ep1.adtrafficquality.google https://ep2.adtrafficquality.google https://*.supabase.co https://res.cloudinary.com https://github.com https://objects.githubusercontent.com https://i.ytimg.com https://*.ytimg.com https://img.youtube.com https://pagead2.googlesyndication.com https://www.googletagmanager.com https://www.google-analytics.com https://analytics.google.com https://*.googleusercontent.com https://*.gstatic.com https://yt3.ggpht.com https://*.fbcdn.net https://*.fbsbx.com; media-src 'self' blob: https://*.supabase.co https://res.cloudinary.com https://github.com https://objects.githubusercontent.com https://cdn.islamic.network https://www.islamcan.com https://everyayah.com https://quranaudio.pages.dev https://*.mp3quran.net https://download.quranicaudio.com https://archive.org https://*.archive.org https://server6.mp3quran.net https://server8.mp3quran.net https://stream.radiojar.com https://qurango.net https://service.webvideocore.net https://cdnvideo.webvideocore.net; connect-src 'self' https://cloudflareinsights.com https://ep2.adtrafficquality.google https://va.vercel-scripts.com https://*.supabase.co https://www.googleapis.com https://accounts.google.com https://oauth2.googleapis.com https://generativelanguage.googleapis.com https://api.hadith.gading.dev https://ummahapi.com https://api.aladhan.com https://api.alquran.cloud https://everyayah.com https://quranaudio.pages.dev https://*.mp3quran.net https://download.quranicaudio.com https://archive.org https://*.archive.org https://pagead2.googlesyndication.com https://adservice.google.com https://fundingchoicesmessages.google.com https://www.googletagmanager.com https://www.google-analytics.com https://*.google-analytics.com https://analytics.google.com https://ep1.adtrafficquality.google https://mp3quran.net https://api.quran.com https://www.hisnmuslim.com https://mp3quran.net/api https://service.webvideocore.net https://cdnvideo.webvideocore.net; frame-src 'self' https://ep1.adtrafficquality.google https://ep2.adtrafficquality.google https://www.google.com https://www.googletagmanager.com https://www.youtube.com https://www.youtube-nocookie.com https://googleads.g.doubleclick.net https://tpc.googlesyndication.com https://fundingchoicesmessages.google.com https://accounts.google.com; font-src 'self' data: https://fonts.gstatic.com;`;
}
