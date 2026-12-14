// A switch that makes a panel throw on purpose, so a panel boundary can be tested instead of trusted.
//
// A boundary that exists and has never fired is a claim, not a guard. This is how the render harness
// fires one: `?boom=analytics` makes the first published post's title something React cannot render,
// which throws inside the analytics panel component, below its boundary.
//
// The obvious version of this does not work, and it fails in a way that looks like the boundary
// being broken. A getter that throws is never reached, because the stub serialises the payload with
// JSON.stringify and stringify invokes the getter: the throw lands in the transport, the screen's own
// error handling catches it, and the panel never renders at all. So the throw has to happen in a
// component's render, and a value that is invalid to render but valid to serialise, like an object
// where text is expected, is the only data-driven way to get there.
//
// The limit worth knowing: this can only fire a panel that renders a data value directly. A panel
// whose every value passes through a guard (queue-health renders numbers through count(), which
// returns a string for anything that is not finite) has no data-driven throw left to inject, and
// testing its boundary needs a component-level throw in a real renderer.
type Payload = Record<string, unknown>;

export function applyBoom(path: string, payload: unknown, flag: string | null): unknown {
  if (!flag || path !== "/api/admin/social" || !payload || typeof payload !== "object") return payload;
  const value = payload as Payload;

  if (flag === "analytics") {
    const analytics = value.socialAnalytics as Payload | undefined;
    const posts = analytics?.posts as Array<Payload> | undefined;
    if (!Array.isArray(posts) || !posts.length) return payload;
    posts[0] = { ...posts[0], title: { fixtureBoom: "analytics panel" } };
    return payload;
  }

  if (flag === "queue") {
    // A row title the table cannot render. AdminTable calls each column's render inside its own
    // render, which is below the boundary, so this fires the queue panel rather than the screen.
    const items = value.items as Array<Payload> | undefined;
    if (!Array.isArray(items) || !items.length) return payload;
    items[0] = { ...items[0], title: { fixtureBoom: "queue table" } };
    return payload;
  }

  if (flag === "queue-health") {
    value.platformStats = new Proxy({}, { get(): never { throw new Error("fixture: queue health panel boom"); } });
    return payload;
  }

  return payload;
}

/**
 * The other half of the same idea: make a *read* fail, so a screen's unavailable path renders.
 *
 * `applyBoom` throws inside a component's render and tests a boundary. This one throws inside the
 * server-read stub, which the screen's own `readAdminRows` catches and turns into `ok: false`. That
 * is the only way to see the state that matters most on a data screen, the one where the numbers on
 * screen are not real: a page that reports zeros because a read failed reads exactly like a page
 * reporting zeros because the table is empty.
 */
export function boomFlag(): string | null {
  if (typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get("boom");
}

export function applyReadBoom(path: string): void {
  const flag = boomFlag();
  if (!flag) return;
  if (flag === "adhan" && path.includes("site_audio_assets")) {
    throw new Error("fixture: the adhan read fails on purpose");
  }
  if (flag === "quran" && (path.includes("quran_reciters") || path.includes("quran_audio"))) {
    throw new Error("fixture: the quran reads fail on purpose");
  }
}
