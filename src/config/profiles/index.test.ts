import { describe, expect, it } from 'vitest';
import { registerLocalProfiles, resolveMainframeProfile } from './index';
import type { MainframeProfile } from './types';

describe('mainframe profiles', () => {
  it('defaults to sprawl-lab profile for unknown ids', () => {
    const profile = resolveMainframeProfile('unknown-profile');
    expect(profile.id).toBe('sprawl-lab');
  });

  it('resolves named public profile when requested', () => {
    const profile = resolveMainframeProfile('sprawl-lab');
    expect(profile.id).toBe('sprawl-lab');
    expect(profile.heroTitle).toBe('Sprawl Lab');
  });

  it('registers local profiles with valid ids', () => {
    const target = {} as Record<string, MainframeProfile>;
    const localProfile: MainframeProfile = {
      id: 'private-local',
      label: 'Private Local',
      heroTitle: 'x',
      heroDescription: 'x',
    };

    registerLocalProfiles(target, {
      './private.local.ts': { localProfile },
    });

    expect(target['private-local']).toBe(localProfile);
  });

  it('skips local modules without profile ids', () => {
    const target = {} as Record<string, MainframeProfile>;

    registerLocalProfiles(target, {
      './empty.local.ts': {},
    });

    expect(Object.keys(target)).toHaveLength(0);
  });
});
