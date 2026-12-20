import { connect } from "cloudflare:sockets";

// One route, one socket, one byte. The question it answers: can the Workers runtime open a TCP
// connection to the Supabase pooler at all? It sends the smallest thing a Postgres server replies
// to - an SSLRequest, length 8, code 80877103 - and the server answers with one byte, 'S' or 'N'.
// Either byte means a live server is on the other end.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const host = url.searchParams.get("host") ?? env.POOLER_HOST;
    const port = Number(url.searchParams.get("port") ?? 5432);
    const started = Date.now();
    try {
      const socket = connect({ hostname: host, port });
      const writer = socket.writable.getWriter();
      await writer.write(new Uint8Array([0, 0, 0, 8, 4, 210, 22, 47]));
      writer.releaseLock();
      const reader = socket.readable.getReader();
      const { value, done } = await reader.read();
      const byte = done || !value || value.length === 0 ? null : value[0];
      return Response.json({
        connected: true,
        host,
        port,
        replyByte: byte === null ? null : String.fromCharCode(byte),
        accepted: byte === 0x53 || byte === 0x4e,
        ms: Date.now() - started,
      });
    } catch (error) {
      return Response.json({
        connected: false,
        host,
        port,
        error: String(error && error.message ? error.message : error),
        ms: Date.now() - started,
      });
    }
  },
};
