export interface TimelineEvent {
  t: number;
  kind: "timer" | "fetch" | "fs" | "async" | "process";
  name: string;
  phase: "schedule" | "start" | "finish" | "init" | "destroy" | "exit";
  delayMs?: number;
  asyncId?: number;
  triggerAsyncId?: number;
  detail?: string;
  stack?: string;
}

export interface RunArtifact {
  seed: string;
  exitCode: number | null;
  signal: string | null;
  durationMs: number;
  stdout: string;
  stderr: string;
  timelineFile: string;
  reportDir: string;
  command: string[];
}

export interface RuntimeConfig {
  seed: string;
  maxDelayMs: number;
  probability: number;
  timelineFile: string;
  perturbTimers: boolean;
  perturbFetch: boolean;
  perturbFs: boolean;
}