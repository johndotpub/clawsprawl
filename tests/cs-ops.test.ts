import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const dir = mkdtempSync(join(tmpdir(), 'cs-ops-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function csOps(...args: string[]): string {
  return execFileSync('bash', ['scripts/cs-ops.sh', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

function envFile(contents: string): string {
  const path = join(dir, `env-${Math.random().toString(36).slice(2)}`);
  writeFileSync(path, contents);
  return path;
}

describe('cs-ops.sh', () => {
  it('routes theme subcommands instead of rejecting them as options', () => {
    expect(csOps('theme', 'list')).toContain('built-in themes:');
  });

  it('parses .env like dotenv: quoted # kept, inline comments dropped', () => {
    expect(csOps('theme', 'get', '--env-file', envFile('PUBLIC_CLAWSPRAWL_THEME="ember#1" # note\n'))).toContain(': ember#1');
    expect(csOps('theme', 'get', '--env-file', envFile("PUBLIC_CLAWSPRAWL_THEME='mono'\n"))).toContain(': mono');
    expect(csOps('theme', 'get', '--env-file', envFile('# comment\nPUBLIC_CLAWSPRAWL_THEME=slate # note\n'))).toContain(': slate\n');
  });

  it('rejects stray arguments for commands that take none', () => {
    expect(() => csOps('status', 'oops')).toThrow(/unexpected argument: oops/);
  });
});
