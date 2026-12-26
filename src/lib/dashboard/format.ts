/** Display formatters shared by normalizers and renderers. */

/** `45s`, `5m`, `3h`, `2d`: the largest whole unit. */
export function formatDuration(ms: number): string {
  const seconds = Math.floor(Math.abs(ms) / 1000);
  if (seconds < 1) return `${Math.round(Math.abs(ms))}ms`;
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return hours < 48 ? `${hours}h` : `${Math.floor(hours / 24)}d`;
}

/** `5m ago` for the past, `in 5m` for the future; sub-second skew is `just now`. */
export function formatAge(epochMs: number, now = Date.now()): string {
  const delta = now - epochMs;
  if (Math.abs(delta) < 1000) return "just now";
  return delta > 0 ? `${formatDuration(delta)} ago` : `in ${formatDuration(delta)}`;
}

/** `30.4M`, `1.2k`, `1M`: compact counts with no trailing `.0`. */
export function formatCount(value: number): string {
  for (const [size, suffix] of [[1e9, "B"], [1e6, "M"], [1e3, "k"]] as const) {
    if (value >= size) return `${(value / size).toFixed(1).replace(/\.0$/, "")}${suffix}`;
  }
  return String(value);
}

/** `8.4 GB`, `512 MB`. */
export function formatBytes(bytes: number): string {
  if (bytes >= 1e12) return `${(bytes / 1e12).toFixed(1)} TB`;
  return bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.round(bytes / 1e6)} MB`;
}

/** `3 agents`, `1 agent`. */
export function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}
