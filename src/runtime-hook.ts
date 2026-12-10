import { createHook, executionAsyncId } from "node:async_hooks";
import fs, { appendFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { performance } from "node:perf_hooks";
import { makeRandom } from "./prng.js";
import type { RuntimeConfig, TimelineEvent } from "./types.js";

const raw = process.env.MURMURGLASS_CONFIG;
if (raw) {
  try {
    install(JSON.parse(raw) as RuntimeConfig);
  } catch {
    // Invalid instrumentation config: leave the target untouched.
  }
}

function install(config: RuntimeConfig): void {
  mkdirSync(dirname(config.timelineFile), { recursive: true });

  const started = performance.now();
  const random = makeRandom(config.seed);
  const originalSetTimeout = globalThis.setTimeout;
  const originalFetch = globalThis.fetch;
  const originalReadFile = fs.promises.readFile.bind(fs.promises);
  const originalWriteFile = fs.promises.writeFile.bind(fs.promises);
  const active = new Map<number, string>();

  const now = () => Math.round((performance.now() - started) * 10) / 10;
  const stack = () => new Error().stack?.split("\n").slice(3, 8).join("\n") ?? "";

  function record(event: TimelineEvent): void {
    try {
      appendFileSync(config.timelineFile, JSON.stringify(event) + "\n", "utf8");
    } catch {}
  }

  function chooseDelay(): number {
    if (random() > config.probability) return 0;
    return Math.floor(random() * (config.maxDelayMs + 1));
  }

  function rawDelay(ms: number): Promise<void> {
    if (ms <= 0) return Promise.resolve();
    return new Promise(resolve => originalSetTimeout(resolve, ms));
  }

  const hook = createHook({
    init(asyncId, type, triggerAsyncId) {
      if (["Timeout","PROMISE","TCPWRAP","TCPCONNECTWRAP","FSREQPROMISE"].includes(type)) {
        active.set(asyncId, type);
        record({ t: now(), kind: "async", name: type, phase: "init", asyncId, triggerAsyncId });
      }
    },
    destroy(asyncId) {
      const type = active.get(asyncId);
      if (!type) return;
      record({ t: now(), kind: "async", name: type, phase: "destroy", asyncId });
      active.delete(asyncId);
    }
  });
  hook.enable();

  if (config.perturbTimers) {
    globalThis.setTimeout = ((callback: (...args: any[]) => void, delayMs = 0, ...args: any[]) => {
      const extra = chooseDelay();
      record({
        t: now(), kind: "timer", name: "setTimeout", phase: "schedule",
        delayMs: extra, asyncId: executionAsyncId(),
        detail: `${delayMs}ms → ${delayMs + extra}ms`, stack: stack()
      });
      return originalSetTimeout(callback, delayMs + extra, ...args);
    }) as typeof setTimeout;
  }

  if (config.perturbFetch && typeof originalFetch === "function") {
    globalThis.fetch = (async (...args: Parameters<typeof fetch>): Promise<Response> => {
      const extra = chooseDelay();
      record({
        t: now(), kind: "fetch", name: "fetch", phase: "schedule",
        delayMs: extra, asyncId: executionAsyncId(),
        detail: summarizeFetch(args[0]), stack: stack()
      });
      await rawDelay(extra);
      record({ t: now(), kind: "fetch", name: "fetch", phase: "start", detail: summarizeFetch(args[0]) });
      const response = await originalFetch(...args);
      record({ t: now(), kind: "fetch", name: "fetch", phase: "finish", detail: `${response.status} ${response.statusText}` });
      return response;
    }) as typeof fetch;
  }

  if (config.perturbFs) {
    (fs.promises as any).readFile = async (...args: any[]) => {
      const extra = chooseDelay();
      record({
        t: now(), kind: "fs", name: "readFile", phase: "schedule",
        delayMs: extra, detail: String(args[0]), stack: stack()
      });
      await rawDelay(extra);
      const result = await (originalReadFile as any)(...args);
      record({ t: now(), kind: "fs", name: "readFile", phase: "finish", detail: String(args[0]) });
      return result;
    };

    (fs.promises as any).writeFile = async (...args: any[]) => {
      const extra = chooseDelay();
      record({
        t: now(), kind: "fs", name: "writeFile", phase: "schedule",
        delayMs: extra, detail: String(args[0]), stack: stack()
      });
      await rawDelay(extra);
      const result = await (originalWriteFile as any)(...args);
      record({ t: now(), kind: "fs", name: "writeFile", phase: "finish", detail: String(args[0]) });
      return result;
    };
  }

  process.on("exit", code => {
    record({
      t: now(), kind: "process", name: "process", phase: "exit",
      detail: `exit ${code}; active tracked resources: ${active.size}`
    });
  });
}

function summarizeFetch(input: Parameters<typeof fetch>[0]): string {
  if (typeof input === "string" || input instanceof URL) return String(input);
  return `${input.method} ${input.url}`;
}