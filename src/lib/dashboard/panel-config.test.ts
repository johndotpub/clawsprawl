import { describe, expect, it } from 'vitest';
import { computePanelCount, DASHBOARD_PANEL_COUNT, PRIVATE_DASHBOARD_PANELS, PUBLIC_DASHBOARD_PANELS } from './panel-config';

describe('computePanelCount', () => {
  it('counts the agent list publicly but not the private-only activity feed', () => {
    expect(computePanelCount(false)).toBe(PUBLIC_DASHBOARD_PANELS.length + 1);
  });

  it('adds private panels plus the activity feed when unlocked, matching the total', () => {
    expect(computePanelCount(true)).toBe(PUBLIC_DASHBOARD_PANELS.length + PRIVATE_DASHBOARD_PANELS.length + 2);
    expect(computePanelCount(true)).toBe(DASHBOARD_PANEL_COUNT);
  });
});
