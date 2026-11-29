import { describe, expect, it } from "vitest";
import {
  DASHBOARD_CAPABILITIES,
} from "./capabilities";

describe("gateway capabilities helpers", () => {

  describe("DASHBOARD_CAPABILITIES", () => {
    it("includes the four honestly-implemented capabilities", () => {
      expect(DASHBOARD_CAPABILITIES).toContain("agent-kind");
      expect(DASHBOARD_CAPABILITIES).toContain("tool-events");
      expect(DASHBOARD_CAPABILITIES).toContain("session-scoped-events");
      expect(DASHBOARD_CAPABILITIES).toContain("usage-refreshing");
    });

    it("does not advertise capabilities the dashboard does not implement", () => {
      // Read-only dashboard: never claim approval/ui-command surfaces.
      expect(DASHBOARD_CAPABILITIES).not.toContain("approvals");
      expect(DASHBOARD_CAPABILITIES).not.toContain("exec-approvals");
      expect(DASHBOARD_CAPABILITIES).not.toContain("ui-commands");
      // Progress cards are gated on runtime capability detection, not advertised unconditionally.
      expect(DASHBOARD_CAPABILITIES).not.toContain(
        "progress-card-agent-scope-v1",
      );
    });
  });


});
