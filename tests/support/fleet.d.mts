export const VERSION: string;
/** Raw payloads by RPC method. Loosely typed on purpose: this is wire data. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function buildFleet(now?: number): Record<string, any>;
export const SAMPLE_EVENTS: Array<{ event: string; payload: Record<string, unknown> }>;
