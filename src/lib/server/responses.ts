/** Response helpers shared by the API routes. */

const KEEPALIVE_INTERVAL_MS = 30_000;
/**
 * A stream ends after this much data. Astro's Node adapter buffers whatever a
 * client does not read and never says so, which makes this the only bound on
 * a stalled one. Browsers reconnect at once and the server replays recent
 * events, so a live page does not notice.
 */
export const MAX_STREAM_BYTES = 2 * 1024 * 1024;
const RECONNECT_MS = 250;

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

export type SseSend = (event: string, data: unknown) => void;

/**
 * Server-sent event stream with a keepalive ping.
 *
 * `subscribe` wires the sources and returns their cleanup. `isAllowed` is
 * re-checked on every ping, so an expired session ends the stream.
 */
export function sse(subscribe: (send: SseSend) => () => void, isAllowed: () => boolean = () => true): Response {
  let cleanup = (): void => {};
  const stream = new ReadableStream({
    start(controller) {
      const encoder = new TextEncoder();
      let sent = 0;
      controller.enqueue(encoder.encode(`retry: ${RECONNECT_MS}\n\n`));
      const send: SseSend = (event, data) => {
        const chunk = encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
        try {
          controller.enqueue(chunk);
        } catch {
          return; // The client went away; cancel() cleans up.
        }
        sent += chunk.byteLength;
        if (sent > MAX_STREAM_BYTES) {
          cleanup();
          controller.close();
        }
      };
      const unsubscribe = subscribe(send);
      const keepalive = setInterval(() => {
        if (isAllowed()) {
          send("ping", { ts: Date.now() });
          return;
        }
        cleanup();
        controller.close();
      }, KEEPALIVE_INTERVAL_MS);
      cleanup = () => {
        clearInterval(keepalive);
        unsubscribe();
      };
    },
    cancel: () => cleanup(),
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", "X-Accel-Buffering": "no" },
  });
}
