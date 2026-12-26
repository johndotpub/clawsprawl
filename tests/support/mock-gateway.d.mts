export interface MockGateway {
  url: string;
  calls: Array<{ method: string; params?: Record<string, unknown> }>;
  emit(frame: { event: string; payload?: unknown }): void;
  drop(): void;
  close(): Promise<void>;
}
export function startMockGateway(options?: { port?: number; overrides?: Record<string, unknown> }): Promise<MockGateway>;
