import { describe, expect, it } from 'vitest';
import {
  DASHBOARD_PANEL_DEFINITIONS,
  DASHBOARD_SECTIONS,
  PANEL_SIZE_CLASS,
  PRIVATE_DASHBOARD_PANELS,
  PUBLIC_DASHBOARD_PANELS,
  visibleSections,
} from './panel-config';

describe('panel registry', () => {
  it('has unique keys and DOM ids', () => {
    const keys = DASHBOARD_PANEL_DEFINITIONS.map((panel) => panel.key);
    const ids = DASHBOARD_PANEL_DEFINITIONS.map((panel) => panel.id);
    expect(new Set(keys).size).toBe(keys.length);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('places every panel in a declared section with a known size', () => {
    const sections = new Set(DASHBOARD_SECTIONS.map((section) => section.id));
    for (const panel of DASHBOARD_PANEL_DEFINITIONS) {
      expect(sections.has(panel.section), panel.key).toBe(true);
      expect(PANEL_SIZE_CLASS[panel.size], panel.key).toBeTruthy();
    }
  });

  it('splits public and private panels without overlap', () => {
    expect(PUBLIC_DASHBOARD_PANELS.length + PRIVATE_DASHBOARD_PANELS.length).toBe(DASHBOARD_PANEL_DEFINITIONS.length);
  });

  it('keeps titles plain text (no emoji: screen readers read them aloud)', () => {
    for (const panel of DASHBOARD_PANEL_DEFINITIONS) {
      expect(panel.title, panel.key).toMatch(/^[\w &-]+$/);
    }
  });
});

describe('visibleSections', () => {
  it('public view lists only sections with public panels, and no activity feed', () => {
    const sections = visibleSections(false);
    expect(sections.map((section) => section.id)).toEqual(['overview', 'agents', 'schedules', 'usage', 'capabilities']);
    expect(sections.every((section) => !section.hasFeed)).toBe(true);
    expect(sections.flatMap((section) => section.panels).every((panel) => panel.visibility === 'public')).toBe(true);
  });

  it('private view lists every section and the activity feed', () => {
    const sections = visibleSections(true);
    expect(sections.map((section) => section.id)).toEqual(DASHBOARD_SECTIONS.map((section) => section.id));
    expect(sections.find((section) => section.id === 'activity')?.hasFeed).toBe(true);
    expect(sections.flatMap((section) => section.panels)).toHaveLength(DASHBOARD_PANEL_DEFINITIONS.length);
  });
});
