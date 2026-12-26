/** Response helpers shared by the API routes. */

const KEEPALIVE_INTERVAL_MS = 30_000;
/** Unread bytes after which a client is dropped. Browsers reconnect and catch up. */
const MAX_BACKLOG_BYTES = 1024 * 1024;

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
  const source: UnderlyingDefaultSource<Uint8Array> = {
    start(controller) {
      const encoder = new TextEncoder();
      const send: SseSend = (event, data) => {
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          return; // The client went away; cancel() cleans up.
        }
        if ((controller.desiredSize ?? 0) < 0) {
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
  };
  const stream = new ReadableStream(source, new ByteLengthQueuingStrategy({ highWaterMark: MAX_BACKLOG_BYTES }));
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", "X-Accel-Buffering": "no" },
  });
}
