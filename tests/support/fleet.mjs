/**
 * A sample fleet in raw OpenClaw wire format, one entry per RPC method.
 * Shapes were captured from a real 2026.12.21 gateway; names and numbers are
 * invented. Shared by the unit tests, the mock gateway and the screenshots.
 */
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const GB = 1e9;

export const VERSION = '2026.12.21';

const agent = (id, name, emoji, primary) => ({ id, kind: 'agent', name, identity: { name, emoji }, workspace: `/srv/openclaw/${id}`, model: { primary } });

const session = (now, agentId, key, displayName, minutesAgo, extra = {}) => ({
  key: `agent:${agentId}:${key}`, agentId, displayName, kind: 'direct', classification: 'direct',
  updatedAt: now - minutesAgo * MINUTE, hasActiveRun: false, activeRunIds: [], contextTokens: 200_000, totalTokens: 0, sessionId: `private-${agentId}-${key}`, ...extra,
});

const job = (id, name, schedule, state, extra = {}) => ({
  id, name, enabled: true, schedule, effectiveAgentId: 'main', payload: { kind: 'command', argv: ['private-command'] },
  state: { consecutiveErrors: 0, consecutiveSkipped: 0, lastDeliveryStatus: 'delivered', ...state }, ...extra,
});

const lane = (name, activeCount, queuedCount, maxConcurrent, extra = {}) => ({ lane: name, activeCount, queuedCount, maxConcurrent, draining: false, generation: 0, blockedBy: null, ...extra });

const audit = (now, minutesAgo, kind, action, status, extra = {}) => ({
  schemaVersion: 1, eventId: `evt-${minutesAgo}`, sequence: 1000 - minutesAgo, sourceSequence: 1, occurredAt: now - minutesAgo * MINUTE, redaction: 'metadata_only',
  kind, action, status, actor: { type: 'agent', id: 'main' }, agentId: 'main', runId: 'run-1', ...extra,
});

export function buildFleet(now = Date.now()) {
  const tokens = [2.1, 3.4, 2.8, 0.6, 0.9, 4.2, 5.1, 4.8, 3.9, 5.6, 1.2, 0.8, 6.3, 5.9, 7.1, 6.6, 8.2, 2.4, 1.9, 7.7, 8.8, 9.4, 7.9, 10.2, 3.1, 2.2, 9.8, 11.4, 6.7, 4.3];
  const daily = tokens.map((millions, i) => {
    const totalTokens = Math.round(millions * 1e6);
    return {
      date: new Date(now - (tokens.length - 1 - i) * DAY).toISOString().slice(0, 10),
      input: Math.round(totalTokens * 0.22), output: Math.round(totalTokens * 0.04), cacheRead: Math.round(totalTokens * 0.74), cacheWrite: 0,
      totalTokens, totalCost: millions * 0.38,
    };
  });
  const sum = (key) => daily.reduce((total, day) => total + day[key], 0);
  const eventLoop = { degraded: false, degradedSinceMs: null, reasons: [], intervalMs: 1000, delayP99Ms: 21.4, delayMaxMs: 38, utilization: 0.31 };

  return {
    status: {
      runtimeVersion: VERSION, failedPlugins: [], degradedPlugins: [], degradedSecretOwners: [], modelRuntime: { degraded: false, pendingAgents: [] },
      sessions: { count: 7, paths: ['/srv/openclaw/private-path'] }, eventLoop, recentCrashes: [],
    },
    health: {
      ok: true, ts: now, durationMs: 12, plugins: { loaded: ['anthropic', 'discord'], errors: [] },
      channelOrder: ['discord', 'telegram', 'email'], channelLabels: { discord: 'Discord', telegram: 'Telegram', email: 'Email' },
      channels: {
        discord: { configured: true, running: true, probe: { ok: true, elapsedMs: 84 } },
        telegram: { configured: true, running: true, probe: { ok: true, elapsedMs: 131 } },
        email: { configured: true, running: true, probe: { ok: false, elapsedMs: 5000 }, lastError: 'IMAP login failed for private-mailbox@example.com' },
        slack: { configured: false, running: false },
      },
      recentCrashes: [], eventLoop,
    },
    'channels.status': {
      ts: now, channelOrder: ['discord', 'telegram', 'email'], channels: {},
      channelAccounts: {
        discord: [{ accountId: 'default', enabled: true, connected: true, bot: { id: '1', username: 'sprawl-bot' }, botToken: 'private-bot-token', lastInboundAt: now - 2 * MINUTE, lastOutboundAt: now - MINUTE, reconnectAttempts: 0 }],
        telegram: [{ accountId: 'default', enabled: true, bot: { id: '2', username: 'sprawl_tg' }, lastInboundAt: now - 3 * HOUR, lastOutboundAt: now - 3 * HOUR, reconnectAttempts: 0 }],
        email: [{ accountId: 'ops', enabled: true, connected: false, reconnectAttempts: 4, lastError: 'IMAP login failed' }],
      },
      statusIssues: [],
    },
    'agents.list': {
      defaultId: 'main', mainKey: 'main', scope: 'per-sender',
      agents: [agent('main', 'Molt', '🦞', 'anthropic/claude-opus-5-6'), agent('ops', 'Patch', '🛠️', 'ollama/llama-4'), agent('scout', 'Scout', '🔭', 'openai/gpt-6-luna'), agent('scribe', 'Scribe', '📝', 'ollama/mistral-small')],
    },
    'sessions.list': {
      ts: now, count: 7, totalCount: 7, hasMore: false,
      sessions: [
        session(now, 'main', 'discord:ops-room', 'Incident: email channel', 1, { hasActiveRun: true, activeRunIds: ['r1'], channel: 'discord', model: 'claude-opus-5-6', totalTokens: 124_000 }),
        session(now, 'ops', 'cron:backup', 'Nightly backup check', 3, { hasActiveRun: true, activeRunIds: ['r2'], model: 'llama-4', totalTokens: 18_400, contextTokens: 256_000 }),
        session(now, 'main', 'main', 'Main session', 22, { yieldWaitReasons: ['children'], model: 'claude-opus-5-6', totalTokens: 61_000 }),
        session(now, 'scout', 'research', 'Release notes digest', 95, { model: 'gpt-6-luna', totalTokens: 143_000, contextTokens: 400_000 }),
        session(now, 'scribe', 'docs', 'Runbook rewrite', 240, { model: 'mistral-small', totalTokens: 9_800, contextTokens: 128_000 }),
        session(now, 'ops', 'telegram:oncall', 'On-call questions', 600, { channel: 'telegram', model: 'llama-4', totalTokens: 33_000, contextTokens: 256_000 }),
        session(now, 'scout', 'crawl', 'Dependency crawl', 1500, { status: 'failed', lastRunError: 'Model request timed out after 600s', model: 'gpt-6-luna', totalTokens: 212_000, contextTokens: 400_000 }),
      ],
    },
    'cron.list': {
      total: 6, hasMore: false,
      jobs: [
        job('job-1', 'heartbeat', { kind: 'every', everyMs: 30 * MINUTE }, { nextRunAtMs: now + 11 * MINUTE, lastRunAtMs: now - 19 * MINUTE, lastRunStatus: 'ok', lastDurationMs: 4_200 }),
        job('job-2', 'mail-digest', { kind: 'cron', expr: '0 8 * * *', tz: 'Europe/London' }, { nextRunAtMs: now + 9 * HOUR, lastRunAtMs: now - 15 * HOUR, lastRunStatus: 'error', lastError: 'IMAP login failed for private-mailbox@example.com', lastDurationMs: 5_100, consecutiveErrors: 3 }),
        job('job-3', 'backup-verify', { kind: 'cron', expr: '15 3 * * *', tz: 'UTC' }, { runningAtMs: now - 3 * MINUTE, nextRunAtMs: now + 20 * HOUR, lastRunAtMs: now - DAY, lastRunStatus: 'ok', lastDurationMs: 311_000 }, { effectiveAgentId: 'ops' }),
        job('job-4', 'release-watch', { kind: 'every', everyMs: 6 * HOUR }, { nextRunAtMs: now + 2 * HOUR, lastRunAtMs: now - 4 * HOUR, lastRunStatus: 'ok', lastDurationMs: 48_000 }, { effectiveAgentId: 'scout' }),
        job('job-5', 'renew-certs', { kind: 'at', at: new Date(now + 5 * DAY).toISOString() }, { nextRunAtMs: now + 5 * DAY }, { effectiveAgentId: 'ops' }),
        job('job-6', 'old-report', { kind: 'cron', expr: '0 0 * * 0' }, { lastRunAtMs: now - 40 * DAY, lastRunStatus: 'error', lastError: 'retired', consecutiveErrors: 1 }, { enabled: false }),
      ],
    },
    'cron.runs': {
      total: 60, hasMore: false,
      entries: [['job-1', 30 * MINUTE, 19 * MINUTE, []], ['job-2', DAY, 15 * HOUR, [0, 1, 2, 9]], ['job-3', DAY, DAY, [4]], ['job-4', 6 * HOUR, 4 * HOUR, []]].flatMap(([jobId, every, last, failed]) =>
        Array.from({ length: 15 }, (_, i) => ({
          ts: now - last - i * every, jobId, action: 'finished', runAtMs: now - last - i * every, durationMs: 4_000 + ((i * 7) % 5) * 300, summary: 'private-run-output',
          ...(failed.includes(i) ? { status: 'error', completionStatus: 'failed', error: 'private-run-output' } : jobId === 'job-4' && i === 6 ? { status: 'ok', completionStatus: 'failed', deliveryStatus: 'not-delivered' } : { status: 'ok', completionStatus: 'succeeded' }),
        }))),
    },
    'cron.status': { enabled: true, jobs: 5, nextWakeAtMs: now + 11 * MINUTE, sqlitePath: '/srv/openclaw/private-path.sqlite' },
    'system.info': {
      machineName: 'harbor', hostname: 'harbor', platform: 'linux', osLabel: 'Ubuntu 26.04 LTS', nodeVersion: 'v26.15.1', uptimeMs: 6 * DAY + 4 * HOUR, cpuCount: 16,
      loadAverage: [5.4, 4.9, 4.1], memoryTotalBytes: 64 * GB, memoryFreeBytes: 23.7 * GB, diskTotalBytes: 1000 * GB, diskAvailableBytes: 162 * GB, eventLoop, processMemory: { rssBytes: 1.24 * GB },
    },
    'systems.history': {
      sampledAtMs: now, intervalMs: MINUTE,
      nodes: [['n1', 24, 7.2], ['n2', 12, 1.1]].map(([nodeId, cores, load]) => ({ nodeId, samples: Array.from({ length: 24 }, (_, i) => ({ atMs: now - (24 - i) * 15 * MINUTE, loadAverage: [load * (0.6 + 0.4 * Math.sin(i / 3) ** 2), load, load], memoryTotalBytes: 64 * GB, memoryFreeBytes: cores * GB })) })),
      gateway: [3.1, 3.4, 3.2, 4.0, 4.4, 4.1, 5.2, 6.8, 7.4, 6.1, 5.5, 4.8, 4.6, 5.0, 5.4].map((load, i, all) => ({ atMs: now - (all.length - i) * 24 * MINUTE, loadAverage: [load, 4, 4], memoryTotalBytes: 64 * GB, memoryFreeBytes: (26 - i * 0.15) * GB, diskTotalBytes: 1000 * GB, diskAvailableBytes: (190 - i * 2) * GB })),
    },
    'diagnostics.lanes': { ts: now, lanes: [lane('main', 1, 0, 4), lane('cron', 1, 2, 2), lane('subagent', 0, 0, 8), lane('active-memory', 0, 0, 8), lane('delivery', 0, 1, 1, { blockedBy: null }), lane('compaction', 0, 0, 1)] },
    'system-presence': [
      { host: 'harbor', ip: '10.9.8.7', version: VERSION, platform: 'linux', mode: 'gateway', reason: 'self', instanceId: 'gw', ts: now - 20_000 },
      { host: 'workstation', ip: '10.9.8.8', version: VERSION, platform: 'windows', mode: 'webchat', deviceId: 'dev-1', connectionId: 'a', connectionLastActivityAt: now - 9 * MINUTE, ts: now },
      { host: 'workstation', ip: '10.9.8.8', version: VERSION, platform: 'windows', mode: 'webchat', deviceId: 'dev-1', connectionId: 'b', connectionLastActivityAt: now - MINUTE, ts: now },
      { host: 'phone', ip: '10.9.8.9', version: '2026.12.19', platform: 'android', mode: 'node', deviceId: 'dev-2', ts: now - 40 * MINUTE },
    ],
    'node.list': {
      ts: now,
      nodes: [
        { nodeId: 'n1', displayName: 'atlas', platform: 'linux', version: VERSION, connected: true, approvalState: 'approved', hostStats: { cpuCount: 24, loadAverage: [7.2, 6, 5], memoryTotalBytes: 128 * GB, memoryFreeBytes: 71 * GB, updatedAtMs: now } },
        { nodeId: 'n2', displayName: 'comet', platform: 'linux', version: '2026.12.12', connected: true, approvalState: 'approved', issues: [{ code: 'update-required', action: 'update-and-reconnect' }], hostStats: { cpuCount: 12, loadAverage: [1.1, 1, 1], memoryTotalBytes: 64 * GB, memoryFreeBytes: 40 * GB, updatedAtMs: now } },
        { nodeId: 'n3', displayName: 'travel-laptop', platform: 'darwin', version: '2026.12.9', connected: false, approvalState: 'approved', lastSeenAtMs: now - 3 * DAY },
      ],
    },
    'audit.activity.list': {
      events: [
        audit(now, 1, 'tool_action', 'tool.action.finished', 'succeeded', { toolName: 'exec' }),
        audit(now, 2, 'agent_run', 'agent.run.started', 'started'),
        audit(now, 3, 'message', 'message.inbound.processed', 'succeeded', { actor: { type: 'channel_sender', id: `hmac-sha256:v1:${'a'.repeat(32)}:${'b'.repeat(64)}` }, channel: 'discord', direction: 'inbound' }),
        audit(now, 19, 'tool_action', 'tool.action.finished', 'blocked', { toolName: 'browser', actor: { type: 'agent', id: 'scout' } }),
        audit(now, 44, 'agent_run', 'agent.run.finished', 'timed_out', { actor: { type: 'agent', id: 'scout' } }),
      ],
    },
    'usage.cost': { updatedAt: now, days: 30, daily, totals: { input: sum('input'), output: sum('output'), cacheRead: sum('cacheRead'), cacheWrite: 0, totalTokens: sum('totalTokens'), totalCost: sum('totalCost') } },
    'sessions.usage': {
      totals: { totalCost: sum('totalCost') },
      sessions: [['Incident: email channel', 14.2, 26e6], ['Dependency crawl', 11.75, 19e6], ['Release notes digest', 6.1, 9.4e6]].map(([label, totalCost, totalTokens], i) => ({ key: `agent:main:s${i}`, label, agentId: 'main', usage: { totalCost, totalTokens } })),
      aggregates: {
        byModel: [['anthropic', 'claude-opus-5-6', 0.52, 41.2], ['ollama', 'llama-4', 0.24, 0], ['openai', 'gpt-6-luna', 0.19, 17.81], ['ollama', 'mistral-small', 0.05, 0]].map(([provider, model, part, totalCost]) => ({ provider, model, count: 10, totals: { totalTokens: Math.round(sum('totalTokens') * part), totalCost } })),
        byAgent: [['main', 0.48, 36.4], ['scout', 0.27, 22.61], ['ops', 0.2, 0], ['scribe', 0.05, 0]].map(([agentId, part, totalCost]) => ({ agentId, totals: { totalTokens: Math.round(sum('totalTokens') * part), totalCost } })),
        tools: { totalCalls: 5188, uniqueTools: 5, tools: [['exec', 2140], ['read', 1602], ['web_fetch', 790], ['edit', 411], ['browser', 245]].map(([name, count]) => ({ name, count })) },
      },
    },
    'mcp.authStatus': { servers: [{ serverName: 'linear', state: 'authorized' }] },
    'usage.status': {
      updatedAt: now,
      providers: [
        { provider: 'anthropic', displayName: 'Anthropic', plan: 'Max', accountEmail: 'private-mailbox@example.com', windows: [{ label: '5h', usedPercent: 46, resetAt: now + 2 * HOUR }, { label: 'Week', usedPercent: 83, resetAt: now + 3 * DAY }] },
        { provider: 'openai', displayName: 'OpenAI', plan: 'Plus', windows: [{ label: '5h', usedPercent: 12, resetAt: now + 4 * HOUR }] },
      ],
    },
    'models.authStatus': {
      ts: now,
      providers: [
        { provider: 'anthropic', displayName: 'Anthropic', status: 'ok', expiry: { at: now + 28 * DAY, remainingMs: 28 * DAY, label: '28d' }, profiles: [{ email: 'private-mailbox@example.com' }] },
        { provider: 'openai', displayName: 'OpenAI', status: 'expiring', expiry: { at: now + 7 * HOUR, remainingMs: 7 * HOUR, label: '7h' }, profiles: [] },
        { provider: 'ollama', displayName: 'Ollama', status: 'static', profiles: [] },
      ],
    },
    'models.list': {
      models: [
        { id: 'claude-opus-5-6', name: 'Claude Opus 5.6', provider: 'anthropic', contextWindow: 200_000, reasoning: true },
        { id: 'gpt-6-luna', name: 'GPT-6 Luna', provider: 'openai', contextWindow: 400_000, reasoning: true },
        { id: 'llama-4', name: 'Llama 4', provider: 'ollama', contextWindow: 256_000, reasoning: true },
        { id: 'mistral-small', name: 'Mistral Small', provider: 'ollama', contextWindow: 128_000, reasoning: false },
      ],
    },
    'tools.catalog': {
      agentId: 'main',
      groups: [
        { id: 'fs', label: 'Files', source: 'core', tools: ['read', 'write', 'edit', 'apply_patch'].map((id) => ({ id, label: id })) },
        { id: 'runtime', label: 'Runtime', source: 'core', tools: ['exec', 'process'].map((id) => ({ id, label: id })) },
        { id: 'web', label: 'Web', source: 'core', tools: ['web_search', 'web_fetch', 'browser'].map((id) => ({ id, label: id })) },
        { id: 'sessions', label: 'Sessions', source: 'core', tools: ['sessions_list', 'sessions_send', 'sessions_spawn'].map((id) => ({ id, label: id })) },
      ],
    },
    'skills.status': {
      workspaceDir: '/srv/openclaw/private-path',
      skills: [
        ...[['github', '🐙'], ['weather', '🌦️'], ['summarize', '🧾'], ['tmux', '🖥️'], ['gog', '📮'], ['healthcheck', '🩺']].map(([name, emoji]) => ({ name, emoji, source: 'openclaw-bundled', eligible: true, disabled: false, missing: { bins: [], env: [] } })),
        { name: 'notion', source: 'openclaw-bundled', eligible: false, disabled: false, missing: { bins: [], env: ['NOTION_API_KEY'] } },
        { name: 'camsnap', source: 'openclaw-bundled', eligible: false, disabled: false, missing: { bins: ['camsnap'], env: [] } },
        { name: 'trello', source: 'openclaw-bundled', eligible: false, disabled: true, missing: { bins: [], env: ['TRELLO_API_KEY'] } },
      ],
    },
    'backup.status': {
      locations: [],
      targets: [
        { kind: 'git', target: '/srv/openclaw/private-path/workspace', latest: { id: 'b1', createdAt: now - 5 * HOUR, archivePath: '/srv/openclaw/private-path/b1', status: 'ok', kind: 'git', bytes: 48 * 1024 ** 2 } },
        { kind: 'sqlite-snapshot', target: 'state', latest: { id: 'b2', createdAt: now - 6 * HOUR, archivePath: '/srv/openclaw/private-path/b2', status: 'ok', kind: 'sqlite-snapshot', bytes: 312 * 1024 ** 2 } },
      ],
      schedules: [{ id: 's1', mode: 'git', target: '/srv/openclaw/private-path/workspace', enabled: true, everyMs: DAY, nextRunAtMs: now + 19 * HOUR }],
    },
    'doctor.memory.status': { agentId: 'main', provider: 'ollama', embedding: { ok: true, checked: true } },
  };
}

export const SAMPLE_EVENTS = [
  { event: 'sessions.changed', payload: { reason: 'run-started', sessionKey: 'agent:main:discord:ops-room' } },
  { event: 'session.tool', payload: { sessionKey: 'agent:main:discord:ops-room', tool: 'exec', phase: 'finished', durationMs: 840 } },
  { event: 'cron', payload: { action: 'started', jobId: 'job-3', name: 'backup-verify' } },
  { event: 'node.hostStats', payload: { nodeId: 'n1', cpuCount: 24 } },
  { event: 'skills.changed', payload: { reason: 'watch' } },
  { event: 'tick', payload: { ts: 1 } },
];
