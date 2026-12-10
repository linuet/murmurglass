import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import type { RunArtifact, TimelineEvent } from "./types.js";

export async function readTimeline(path: string): Promise<TimelineEvent[]> {
  try {
    const text = await readFile(path, "utf8");
    return text.split(/\r?\n/).map(x => x.trim()).filter(Boolean).map(x => JSON.parse(x) as TimelineEvent);
  } catch {
    return [];
  }
}

export function summarizeTimeline(events: TimelineEvent[]): string[] {
  return events
    .filter(e => (e.delayMs ?? 0) > 0)
    .sort((a,b) => (b.delayMs ?? 0) - (a.delayMs ?? 0))
    .slice(0, 6)
    .map(e => `${e.kind}:${e.name} +${e.delayMs}ms${e.detail ? ` · ${e.detail}` : ""}`);
}

export async function writeRunReport(artifact: RunArtifact): Promise<string> {
  const events = await readTimeline(artifact.timelineFile);
  const path = `${artifact.reportDir}/index.html`;
  await mkdir(dirname(path), { recursive: true });

  const suspects = summarizeTimeline(events);
  const rows = events
    .filter(e => e.phase !== "init" && e.phase !== "destroy")
    .slice(0, 500)
    .map(e => `<tr><td>${esc(String(e.t))}ms</td><td>${esc(e.kind)}</td><td>${esc(e.name)}</td><td>${esc(e.phase)}</td><td>${esc(e.delayMs ? `+${e.delayMs}ms` : "")}</td><td>${esc(e.detail ?? "")}</td></tr>`)
    .join("");

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Murmurglass ${esc(artifact.seed)}</title>
<style>
*{box-sizing:border-box}body{margin:0;padding:30px;background:#091017;color:#edf4f8;font-family:Inter,system-ui,sans-serif}
main{width:min(1200px,100%);margin:auto}.eyebrow{color:#71818f;font-size:10px;font-weight:900;letter-spacing:.16em}
h1{margin:8px 0 0;font-size:72px;line-height:.9;letter-spacing:-.06em}.sub{color:#7d8c98}
.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:24px 0}.card,section{padding:16px;border:1px solid #263541;border-radius:15px;background:#111a22}
.card span{display:block;color:#71818f;font-size:9px}.card strong{display:block;margin-top:3px;font-size:18px}
section{margin-top:12px}pre{white-space:pre-wrap;word-break:break-word;color:#b8c5cf;font-size:12px}
table{width:100%;border-collapse:collapse;font-size:11px}th,td{text-align:left;padding:9px;border-bottom:1px solid #24313b;vertical-align:top}
th{color:#70808d;font-size:9px}.fail{color:#f18a9a}.pass{color:#82d8aa}
@media(max-width:700px){body{padding:15px}.grid{grid-template-columns:1fr 1fr}.table-wrap{overflow:auto}h1{font-size:48px}}
</style></head><body><main>
<span class="eyebrow">DETERMINISTIC TIMING FORENSICS</span><h1>murmurglass</h1>
<p class="sub">${esc(artifact.command.join(" "))}</p>
<div class="grid">
<div class="card"><span>SEED</span><strong>${esc(artifact.seed)}</strong></div>
<div class="card"><span>EXIT</span><strong class="${artifact.exitCode===0?"pass":"fail"}">${artifact.exitCode ?? artifact.signal ?? "?"}</strong></div>
<div class="card"><span>DURATION</span><strong>${artifact.durationMs}ms</strong></div>
<div class="card"><span>EVENTS</span><strong>${events.length}</strong></div>
</div>
<section><span class="eyebrow">LIKELY TIMING PRESSURE</span><ul>${suspects.length?suspects.map(x=>`<li>${esc(x)}</li>`).join(""):"<li>No injected delay recorded.</li>"}</ul></section>
<section><span class="eyebrow">STDOUT</span><pre>${esc(artifact.stdout || "<empty>")}</pre></section>
<section><span class="eyebrow">STDERR</span><pre>${esc(artifact.stderr || "<empty>")}</pre></section>
<section><span class="eyebrow">TIMELINE</span><div class="table-wrap"><table><thead><tr><th>TIME</th><th>KIND</th><th>NAME</th><th>PHASE</th><th>DELAY</th><th>DETAIL</th></tr></thead><tbody>${rows || '<tr><td colspan="6">No events.</td></tr>'}</tbody></table></div></section>
</main></body></html>`;

  await writeFile(path, html, "utf8");
  return path;
}

function esc(value: string): string {
  return value.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
}