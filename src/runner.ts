import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { performance } from "node:perf_hooks";
import type { RunArtifact, RuntimeConfig } from "./types.js";
import { writeRunReport } from "./report.js";

export interface RunOptions {
  seed: string;
  maxDelayMs: number;
  probability: number;
  command: string[];
  outDir: string;
  perturbTimers: boolean;
  perturbFetch: boolean;
  perturbFs: boolean;
  timeoutMs: number;
}

export async function runOnce(options: RunOptions): Promise<RunArtifact> {
  const seedDir = resolve(options.outDir, options.seed);
  const timelineFile = resolve(seedDir, "timeline.jsonl");
  const reportDir = resolve(seedDir, "report");
  mkdirSync(dirname(timelineFile), { recursive: true });
  writeFileSync(timelineFile, "", "utf8");

  const hookFile = fileURLToPath(new URL("./runtime-hook.js", import.meta.url));
  const config: RuntimeConfig = {
    seed: options.seed,
    maxDelayMs: options.maxDelayMs,
    probability: options.probability,
    timelineFile,
    perturbTimers: options.perturbTimers,
    perturbFetch: options.perturbFetch,
    perturbFs: options.perturbFs
  };

  const nodeOptions = [
    process.env.NODE_OPTIONS ?? "",
    `--import=${pathToFileURL(hookFile).href}`
  ].filter(Boolean).join(" ");

  const started = performance.now();

  const result = spawnSync(options.command[0], options.command.slice(1), {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_OPTIONS: nodeOptions,
      MURMURGLASS_CONFIG: JSON.stringify(config)
    },
    encoding: "utf8",
    timeout: options.timeoutMs,
    maxBuffer: 10 * 1024 * 1024,
    shell: process.platform === "win32"
  });

  const artifact: RunArtifact = {
    seed: options.seed,
    exitCode: result.status,
    signal: result.signal,
    durationMs: Math.round(performance.now() - started),
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
    timelineFile,
    reportDir,
    command: options.command
  };

  await writeRunReport(artifact);
  return artifact;
}