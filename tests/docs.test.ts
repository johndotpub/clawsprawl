import { execFileSync } from "node:child_process";
import { createHash, createPublicKey } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { FAST_READS, SLOW_READS } from "../src/lib/gateway/server-service";

const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { encoding: "utf8" }).trim().split("\n").filter((file) => existsSync(file));
const read = (file: string) => readFileSync(file, "utf8");
/** GitHub's heading anchors. */
const anchors = (markdown: string) => [...markdown.matchAll(/^#+ (.+)$/gm)].map(([, title]) => title.toLowerCase().replace(/[^\w\- ]/g, "").trim().replaceAll(" ", "-"));

describe("docs match the code", () => {
  it.each(files.filter((file) => file.endsWith(".md") && file !== "CHANGELOG.md"))("%s links to things that exist", (file) => {
    for (const [, target] of read(file).matchAll(/\]\((?!https?:|mailto:)([^)\s]+)\)/g)) {
      const [path, anchor] = target.split("#");
      const linked = path ? join(dirname(file), path) : file;
      expect(existsSync(linked), `${file} -> ${target}`).toBe(true);
      if (anchor) expect(anchors(read(linked)), `${file} -> ${target}`).toContain(anchor);
    }
  });

  it("list every gateway method we call, under its tier", () => {
    const rows = read("docs/architecture.md").split("\n");
    const documented = (tier: string) => rows.filter((row) => row.startsWith(`| ${tier} |`)).flatMap((row) => [...row.split("|")[2].matchAll(/`([^`]+)`/g)].map(([, name]) => name)).sort();
    expect(documented("fast")).toEqual(FAST_READS.map((rpc) => rpc.method).sort());
    expect(documented("slow")).toEqual(SLOW_READS.map((rpc) => rpc.method).sort());
  });

  it("describe every setting the code reads", () => {
    const sources = files.filter((file) => /^(src|astro\.config)/.test(file) && /\.(ts|astro|mjs)$/.test(file) && !file.endsWith(".test.ts"));
    const used = new Set(sources.flatMap((file) => [...read(file).matchAll(/\benv\.((?:CLAWSPRAWL|OPENCLAW|PUBLIC|CORS)_\w+)/g)].map(([, name]) => name)));
    expect(used.size).toBeGreaterThan(15);
    for (const doc of [".env.example", "docs/deployment-guide.md"]) for (const name of used) expect(read(doc), `${doc}: ${name}`).toContain(name);
  });

  it("agree on the version", () => {
    const { version, engines } = JSON.parse(read("package.json"));
    expect(read("README.md")).toContain(`version-${version}-`);
    expect(read("docs/deployment-guide.md")).toContain(`clawsprawl:v${version}`);
    expect(read("CHANGELOG.md")).toMatch(new RegExp(`^## \\[${version.replaceAll(".", "\\.")}`, "m"));
    expect(engines.node).toBe(`>=${read(".nvmrc").trim()}`);
  });
});

describe("setup:device", () => {
  it("prints an identity the client can load from .env", () => {
    const lines = execFileSync("node", ["scripts/setup-device-identity.mjs"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim().split("\n");
    const values = Object.fromEntries(lines.map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1).replaceAll('"', "").replaceAll("\\n", "\n")]));
    const der = createPublicKey(values.CLAWSPRAWL_DEVICE_PUBLIC_KEY).export({ type: "spki", format: "der" });
    expect(values.CLAWSPRAWL_DEVICE_ID).toBe(createHash("sha256").update(der.subarray(-32)).digest("hex"));
    expect(createPublicKey(values.CLAWSPRAWL_DEVICE_PRIVATE_KEY).export({ type: "spki", format: "der" })).toEqual(der);
  });
});
