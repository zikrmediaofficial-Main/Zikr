// A panel boundary that has never fired is a claim. This fires four of them, in a real browser.
//
// It exists because the data-driven switch in scripts/admin-harness/boom.ts can only reach a panel
// that renders a value raw. The panels on the publishing screen take data rather than children, and
// the guarded ones have no data-driven throw left, so each case below hands a real panel a value
// whose getter throws: that is a throw inside the panel's own render, below its boundary, which is
// the only place a boundary can catch anything. The browser is the system Chrome, so no Playwright
// download is needed.
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { execSync } from "node:child_process";

const ROOT = process.cwd();
const OUT = join(ROOT, ".preview/out/boundary-test");
const CHROME = process.env.CHROME_PATH || "/usr/bin/google-chrome";

function esbuildEntry() {
  const dir = join(ROOT, "node_modules/.pnpm");
  const match = execSync(`ls ${dir} | grep -E "^esbuild@[0-9]"`).toString().trim().split("\n")[0];
  return join(dir, match, "node_modules/esbuild/lib/main.js");
}

const ENTRY = `
import { createRoot } from "react-dom/client";
import { AdminPanelBoundary } from "@/features/admin/components/ui/admin-panel-boundary";
import { QueueHealthPanel } from "@/app/(admin)/admin/social/queue-health-panel";
import { QueueSummaryTiles } from "@/app/(admin)/admin/social/queue-summary-tiles";
import { QueueCards } from "@/app/(admin)/admin/social/queue-cards";

function Boom(): never {
  throw new Error("boundary test: a child that cannot render");
}

// Every property read throws, so the panel's own render throws rather than the code that builds the
// value. That distinction is the whole point: a throw above the boundary is not the boundary's test.
function throwing(): never {
  return new Proxy({}, { get(): never { throw new Error("boundary test: this value cannot be read"); } }) as never;
}

function Page() {
  return (
    <div>
      <p id="sibling">sibling survives</p>
      <AdminPanelBoundary title="لوحة الاختبار">
        <Boom />
      </AdminPanelBoundary>
      <AdminPanelBoundary title="حالة النشر لكل منصة">
        <QueueHealthPanel platformStats={throwing()} loading={false} tiktokLinked={false} lastTikTokPost={null} />
      </AdminPanelBoundary>
      <AdminPanelBoundary title="ملخص الطابور">
        <QueueSummaryTiles
          tiles={[{ status: "queued", get label(): string { throw new Error("boundary test: tile label"); }, count: "1" }]}
          activeFilter="all"
          onToggle={() => {}}
        />
      </AdminPanelBoundary>
      <AdminPanelBoundary title="طابور النشر — بطاقات الهاتف">
        <QueueCards
          items={[{ id: "1", content_type: "video", get title(): string { throw new Error("boundary test: row title"); } } as never]}
          selected={[]}
          busy={false}
          loading={false}
          insightsGranted={false}
          onToggleSelect={() => {}}
        />
      </AdminPanelBoundary>
      <p id="after">after survives</p>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Page />);
`;

test("a throwing panel costs its panel, not the page", async (t) => {
  if (!existsSync(CHROME)) {
    t.skip(`no browser at ${CHROME}`);
    return;
  }

  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, "entry.tsx"), ENTRY);
  // The panels reach next/link through the app's own link wrapper; a browser bundle only needs the
  // anchor it renders, not the router.
  writeFileSync(join(OUT, "next-link.tsx"), `export default function Link({ href, children, ...rest }: any) { return <a href={typeof href === "string" ? href : "#"} {...rest}>{children}</a>; }`);
  writeFileSync(join(OUT, "next-navigation.ts"), `export function usePathname() { return "/"; }\nexport function useRouter() { return { push() {}, replace() {}, prefetch() {} }; }\n`);

  const { build } = await import(esbuildEntry());
  await build({
    entryPoints: [join(OUT, "entry.tsx")],
    outfile: join(OUT, "bundle.js"),
    bundle: true,
    format: "esm",
    jsx: "automatic",
    platform: "browser",
    absWorkingDir: ROOT,
    logLevel: "silent",
    plugins: [{
      name: "admin-alias",
      setup(b) {
        b.onResolve({ filter: /^next\/link$/ }, () => ({ path: join(OUT, "next-link.tsx") }));
        b.onResolve({ filter: /^next\/navigation$/ }, () => ({ path: join(OUT, "next-navigation.ts") }));
        b.onResolve({ filter: /^@\// }, (args) => {
          const base = join(ROOT, "src", args.path.slice(2));
          for (const candidate of [`${base}.tsx`, `${base}.ts`, `${base}/index.tsx`]) {
            if (existsSync(candidate)) return { path: candidate };
          }
          return { path: base };
        });
      },
    }],
  });

  writeFileSync(join(OUT, "index.html"), `<!doctype html><meta charset="utf-8"><div id="root"></div><script type="module" src="./bundle.js"></script>`);

  const server = createServer((req, res) => {
    const path = join(OUT, decodeURIComponent(req.url.split("?")[0]).replace(/^\/+/, "") || "index.html");
    if (!existsSync(path)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "content-type": path.endsWith(".js") ? "text/javascript" : "text/html" });
    res.end(readFileSync(path));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;

  const { chromium } = await import("playwright");
  const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage();
    // React catches the throw and reports it through console.error rather than letting it reach the
    // window. A silent catch would be the failure worth catching here: a panel that looks handled
    // with nothing recorded anywhere.
    const logged = [];
    page.on("console", (message) => { if (message.type() === "error") logged.push(message.text()); });
    page.on("pageerror", (error) => logged.push(error.message));
    await page.goto(`http://127.0.0.1:${port}/index.html`);
    await page.waitForFunction(() => document.querySelectorAll('[role="alert"]').length === 4, null, { timeout: 10_000 });

    const text = await page.innerText("body");
    for (const title of ["لوحة الاختبار", "حالة النشر لكل منصة", "ملخص الطابور", "طابور النشر — بطاقات الهاتف"]) {
      assert.ok(text.includes(title), `the panel names itself: ${title}`);
    }
    assert.equal((text.match(/بقية الصفحة تعمل/g) ?? []).length, 4, "each of the four panels says the rest of the page works");

    assert.equal(await page.textContent("#sibling"), "sibling survives", "content before the panels survives");
    assert.equal(await page.textContent("#after"), "after survives", "content after the panels survives");
    assert.ok(
      logged.some((line) => /cannot render|above error occurred/.test(line)),
      `the throw was reported somewhere, not swallowed: ${JSON.stringify(logged.slice(0, 3))}`,
    );
  } finally {
    await browser.close();
    server.close();
  }
});
