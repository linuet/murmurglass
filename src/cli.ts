#!/usr/bin/env node
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { randomBytes } from "node:crypto";
import { runOnce } from "./runner.js";
import { readTimeline, summarizeTimeline } from "./report.js";
import type { RunArtifact } from "./types.js";

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (!args.length || args.includes("--help") || args.includes("-h")) return printHelp();

  const command = args[0];
  if (command === "hunt") return hunt(args.slice(1));
  if (command === "replay") return replay(args.slice(1));
  if (command === "explain") return explain(args.slice(1));
  throw new Error(`Unknown command: ${command}`);
}

async function hunt(args: string[]): Promise<void> {
  const p = parseArgs(args);
  const command = requireCommand(p.command);
  const runs = intValue(p.values.runs ?? "100", "--runs");
  const maxDelay = intValue(p.values["max-delay"] ?? "40", "--max-delay");
  const probability = floatValue(p.values.probability ?? "0.75", "--probability");
  const timeout = intValue(p.values.timeout ?? "30000", "--timeout");
  const outDir = resolve(p.values.out ?? ".murmurglass");
  const artifacts: RunArtifact[] = [];
  let firstFailure: RunArtifact | null = null;

  console.log("murmurglass · hunt");
  console.log(`command: ${command.join(" ")}`);
  console.log(`runs: ${runs} · max delay: ${maxDelay}ms · probability: ${probability}\n`);

  for (let i=1;i<=runs;i++) {
    const seed = p.values.seed ? `${p.values.seed}-${i}` : createSeed();
    const artifact = await runOnce({
      seed, maxDelayMs:maxDelay, probability, command, outDir,
      perturbTimers:!p.flags.has("no-timers"),
      perturbFetch:!p.flags.has("no-fetch"),
      perturbFs:!p.flags.has("no-fs"),
      timeoutMs:timeout
    });
    artifacts.push(artifact);
    const failed = artifact.exitCode !== 0;
    console.log(`${failed ? "FAIL" : "PASS"}  ${String(i).padStart(3)}  ${seed}  ${artifact.durationMs}ms`);
    if (failed) { firstFailure = artifact; break; }
  }

  await mkdir(outDir,{recursive:true});
  await writeFile(resolve(outDir,"hunt-summary.json"), JSON.stringify({
    generatedAt:new Date().toISOString(),
    command,
    runsRequested:runs,
    runsCompleted:artifacts.length,
    failures:artifacts.filter(x=>x.exitCode!==0).length,
    firstFailure,
    artifacts
  },null,2),"utf8");

  console.log("");
  if (!firstFailure) {
    console.log(`No timing failure found in ${artifacts.length} run(s).`);
    return;
  }

  const events = await readTimeline(firstFailure.timelineFile);
  console.log("TIMING FAILURE FOUND");
  console.log(`seed: ${firstFailure.seed}`);
  console.log(`report: ${resolve(firstFailure.reportDir,"index.html")}`);

  const suspects = summarizeTimeline(events);
  if (suspects.length) {
    console.log("\nlargest injected delays:");
    for (const item of suspects) console.log(`  ${item}`);
  }

  console.log(`\nReplay with: murmurglass replay ${firstFailure.seed} -- ${command.join(" ")}`);
  process.exitCode = 2;
}

async function replay(args: string[]): Promise<void> {
  const p = parseArgs(args);
  const seed = p.positionals[0];
  if (!seed) throw new Error("replay requires a seed");
  const command = requireCommand(p.command);
  const outDir = resolve(p.values.out ?? ".murmurglass");

  const artifact = await runOnce({
    seed,
    maxDelayMs:intValue(p.values["max-delay"] ?? "40","--max-delay"),
    probability:floatValue(p.values.probability ?? "0.75","--probability"),
    command,
    outDir,
    perturbTimers:!p.flags.has("no-timers"),
    perturbFetch:!p.flags.has("no-fetch"),
    perturbFs:!p.flags.has("no-fs"),
    timeoutMs:intValue(p.values.timeout ?? "30000","--timeout")
  });

  process.stdout.write(artifact.stdout);
  process.stderr.write(artifact.stderr);
  console.log(`\nseed: ${seed}`);
  console.log(`exit: ${artifact.exitCode ?? artifact.signal}`);
  console.log(`report: ${resolve(artifact.reportDir,"index.html")}`);
  if (artifact.exitCode !== 0) process.exitCode = 2;
}

async function explain(args: string[]): Promise<void> {
  const p = parseArgs(args);
  const seed = p.positionals[0];
  if (!seed) throw new Error("explain requires a seed");
  const timeline = resolve(p.values.out ?? ".murmurglass", seed, "timeline.jsonl");
  const events = await readTimeline(timeline);
  if (!events.length) throw new Error(`No timeline found for seed ${seed}`);

  console.log("murmurglass · explain");
  console.log(`seed: ${seed}\n`);
  console.log("LIKELY TIMING PRESSURE");

  const delayed = events.filter(e=>(e.delayMs??0)>0).sort((a,b)=>(b.delayMs??0)-(a.delayMs??0)).slice(0,10);
  if (!delayed.length) return console.log("No injected delay was recorded.");

  for (const e of delayed) {
    console.log(`${e.kind.padEnd(6)} ${e.name.padEnd(10)} +${String(e.delayMs).padStart(3)}ms  ${e.detail ?? ""}`);
    const first = e.stack?.split("\n").find(line=>!line.includes("runtime-hook"));
    if (first) console.log(`       ${first.trim()}`);
  }
}

interface ParsedArgs {
  values: Record<string,string>;
  flags: Set<string>;
  positionals: string[];
  command: string[];
}

function parseArgs(args: string[]): ParsedArgs {
  const sep = args.indexOf("--");
  const own = sep >= 0 ? args.slice(0,sep) : args;
  const command = sep >= 0 ? args.slice(sep+1) : [];
  const values: Record<string,string> = {};
  const flags = new Set<string>();
  const positionals: string[] = [];

  for (let i=0;i<own.length;i++) {
    const arg = own[i];
    if (!arg.startsWith("--")) { positionals.push(arg); continue; }
    const key = arg.slice(2);
    if (["no-timers","no-fetch","no-fs"].includes(key)) { flags.add(key); continue; }
    const value = own[++i];
    if (!value || value.startsWith("--")) throw new Error(`Missing value for --${key}`);
    values[key] = value;
  }
  return {values,flags,positionals,command};
}

function requireCommand(command: string[]): string[] {
  if (!command.length) throw new Error("Missing target command. Use -- before it.");
  return command;
}
function intValue(v:string,name:string):number {
  const n=Number.parseInt(v,10);
  if(!Number.isInteger(n)||n<0) throw new Error(`${name} must be a non-negative integer`);
  return n;
}
function floatValue(v:string,name:string):number {
  const n=Number.parseFloat(v);
  if(!Number.isFinite(n)||n<0||n>1) throw new Error(`${name} must be between 0 and 1`);
  return n;
}
function createSeed():string { return "mg_"+randomBytes(4).toString("hex"); }

function printHelp():void {
  console.log(`murmurglass

Bend Node.js timing to expose and replay flaky async failures.

Hunt:
  murmurglass hunt --runs 200 -- node test.js

Replay:
  murmurglass replay mg_7f39a1 -- node test.js

Explain:
  murmurglass explain mg_7f39a1

Options:
  --runs <n>
  --max-delay <ms>
  --probability <0..1>
  --timeout <ms>
  --out <dir>
  --seed <prefix>
  --no-timers
  --no-fetch
  --no-fs`);
}

main().catch(error=>{
  console.error(`murmurglass: ${error instanceof Error ? error.message : "unknown error"}`);
  process.exitCode=1;
});