#!/usr/bin/env node
/**
 * Mock OpenClaw gateway: the real wire protocol, a sample fleet, no install.
 *
 *   node tests/support/mock-gateway.mjs [port]
 *
 * `overrides` replaces replies by method: a payload, `{ refuse }`, `{ hang }`,
 * or `undefined` for a method this gateway does not have.
 *
 * Used by the e2e suite and `npm run demo`. Test control over HTTP:
 *   POST /emit   {"event": "...", "payload": {...}}   broadcast an event
 *   POST /drop                                         close every connection
 */
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { WebSocketServer } from 'ws';
import { buildFleet, SAMPLE_EVENTS, VERSION } from './fleet.mjs';

export function startMockGateway({ port = 0, overrides = {} } = {}) {
  const fleet = () => ({ ...buildFleet(), ...overrides });
  const server = createServer(async (request, response) => {
    let body = '';
    for await (const chunk of request) body += chunk;
    if (request.url === '/emit') broadcast(JSON.parse(body));
    if (request.url === '/drop') for (const client of sockets.clients) client.terminate();
    response.end('ok');
  });
  const sockets = new WebSocketServer({ server });
  /** Every request received, so tests can check what was asked for. */
  const calls = [];
  const broadcast = (frame) => {
    for (const client of sockets.clients) {
      // The real gateway sends session events to subscribers only.
      if (/^session[s.]/.test(frame.event) && !client.subscribed) continue;
      client.send(JSON.stringify({ type: 'event', ...frame }));
    }
  };

  sockets.on('connection', (socket) => {
    const reply = (id, payload) => socket.send(JSON.stringify({ type: 'res', id, ok: true, payload }));
    const refuse = (id, error) => socket.send(JSON.stringify({ type: 'res', id, ok: false, error }));
    socket.send(JSON.stringify({ type: 'event', event: 'connect.challenge', payload: { nonce: 'nonce', ts: Date.now() } }));
    socket.on('message', (raw) => {
      const { id, method, params } = JSON.parse(raw);
      calls.push({ method, params });
      const data = fleet();
      if (method === 'connect') {
        if (overrides.connect?.hang) return;
        if (overrides.connect) return refuse(id, overrides.connect);
        reply(id, {
          type: 'hello-ok', protocol: 4, server: { version: VERSION, connId: 'mock' },
          features: { methods: overrides.methods ?? Object.keys(data).filter((key) => data[key] !== undefined), events: [] }, auth: { role: 'operator', scopes: ['operator.read'] },
          snapshot: { health: data.health, presence: [], uptimeMs: 1, stateVersion: { presence: 1, health: 1 } },
          policy: { maxPayload: 1e7, maxBufferedBytes: 1e7, tickIntervalMs: 30_000 },
        });
        return;
      }
      if (method === 'sessions.subscribe') {
        socket.subscribed = true;
        reply(id, { subscribed: true });
        SAMPLE_EVENTS.forEach((event) => socket.send(JSON.stringify({ type: 'event', ...event })));
        return;
      }
      const result = data[method];
      if (result?.hang) return; // a read that never answers
      if (result?.refuse) refuse(id, result.refuse);
      else if (result === undefined) refuse(id, { code: 'UNKNOWN_METHOD', message: `unknown method: ${method}` });
      else reply(id, result);
    });
  });

  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => {
      const url = `127.0.0.1:${server.address().port}`;
      resolve({
        url: `ws://${url}/ws`,
        calls,
        emit: broadcast,
        drop: () => sockets.clients.forEach((client) => client.terminate()),
        close: () => {
          sockets.clients.forEach((client) => client.terminate());
          return new Promise((done) => server.close(done));
        },
      });
    });
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { url } = await startMockGateway({ port: Number(process.argv[2] ?? 18790) });
  console.log(`mock gateway: ${url}`);
}
