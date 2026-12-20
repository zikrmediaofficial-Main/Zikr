/**
 * The page a creator lands on when an OAuth flow comes back.
 *
 * It is deliberately plain HTML rather than a React page: the callback runs on
 * the public Worker, may fail before any session is read, and has to be able to
 * say exactly what happened without depending on the app's shell. Every line it
 * is given is text, never markup, so a provider's error message cannot become
 * part of the document.
 */
export type OAuthResultPageInput = {
  /** Shown in the small eyebrow line: "ZIKR · YouTube" and so on. */
  platform: string;
  ok: boolean;
  title: string;
  lines: string[];
  back?: { href: string; label: string };
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function oauthResultPage(input: OAuthResultPageInput): Response {
  const color = input.ok ? "#0a332b" : "#3a1212";
  const accent = input.ok ? "#c7a86b" : "#e9b4b4";
  const body = input.lines
    .filter((line) => line.trim().length > 0)
    .map((line) => `<p>${escapeHtml(line)}</p>`)
    .join("");
  const back = input.back ?? { href: "/profile", label: "العودة إلى الملف الشخصي" };
  const html =
    `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(input.title)}</title></head>` +
    `<body style="margin:0;background:${color};color:#f3efe6;font-family:system-ui,'Noto Sans Arabic',sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center">` +
    `<main style="max-width:34rem;padding:2.5rem;text-align:center">` +
    `<div style="font-size:0.8rem;letter-spacing:0.2em;color:${accent};text-transform:uppercase">ZIKR · ${escapeHtml(input.platform)}</div>` +
    `<h1 style="margin:0.75rem 0 1rem;font-size:1.6rem;color:${accent}">${escapeHtml(input.title)}</h1>` +
    `<div style="line-height:2;color:#f3efe6">${body}</div>` +
    `<p style="margin-top:2rem"><a href="${escapeHtml(back.href)}" style="color:${accent}">${escapeHtml(back.label)}</a></p>` +
    `</main></body></html>`;
  return new Response(html, {
    status: input.ok ? 200 : 400,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}
