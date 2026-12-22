/**
 * The queue gateway, as its own Worker.
 *
 * It exists separately from the site Worker for one reason: the factory's path to D1 must not
 * depend on a full site deploy. The code it runs is the same module the site Worker mounts at
 * /api/internal/queue (src/lib/queue-gateway), so there is one translator and one boundary list,
 * not two. If the site route is later preferred, this Worker can be deleted and QUEUE_GATEWAY_URL
 * pointed at the site; nothing else changes.
 *
 * It is secret-gated and refuses everything except POST /api/internal/queue and GET /health.
 */
import { handleQueueRequest } from "../../src/lib/queue-gateway";

function secretsMatch(provided: string, expected: string): boolean {
  if (!provided || !expected || provided.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < provided.length; i += 1) diff |= provided.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

export default {
  async fetch(request: Request, env: Record<string, unknown>): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/health") {
      return Response.json({ ok: true, service: "zikr-queue-gateway" });
    }
    if (url.pathname !== "/api/internal/queue") return new Response("not found", { status: 404 });
    if (request.method !== "POST") return new Response("method not allowed", { status: 405 });

    const secret = typeof env.QUEUE_GATEWAY_SECRET === "string" ? env.QUEUE_GATEWAY_SECRET : "";
    if (!secret) return Response.json({ error: "queue gateway is not configured" }, { status: 404 });
    if (!secretsMatch(request.headers.get("x-zikr-queue") ?? "", secret)) {
      return Response.json({ error: "forbidden" }, { status: 403 });
    }

    let payload: unknown;
    try {
      payload = await request.json();
    } catch {
      return Response.json({ error: "body must be JSON" }, { status: 400 });
    }
    const body = payload as { method?: string; path?: string; body?: unknown; prefer?: Record<string, string> } | null;
    if (!body || typeof body.path !== "string") {
      return Response.json({ error: "body must be { path, method?, body?, prefer? }" }, { status: 400 });
    }
    const result = await handleQueueRequest(env, {
      method: body.method,
      path: body.path,
      body: body.body,
      prefer: body.prefer as { return?: string; count?: string; resolution?: string } | undefined,
    });
    return Response.json(result);
  },
};
