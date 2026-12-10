import test from "node:test";
import assert from "node:assert/strict";
import { summarizeTimeline } from "../src/report.js";

test("largest injected delay is reported first", () => {
  const result = summarizeTimeline([
    {t:1,kind:"timer",name:"setTimeout",phase:"schedule",delayMs:4},
    {t:2,kind:"fs",name:"readFile",phase:"schedule",delayMs:19}
  ]);
  assert.match(result[0], /\+19ms/);
});