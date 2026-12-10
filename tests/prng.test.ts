import test from "node:test";
import assert from "node:assert/strict";
import { makeRandom, seedToUint32 } from "../src/prng.js";

test("same seed generates the same sequence", () => {
  const a = makeRandom("mg_test");
  const b = makeRandom("mg_test");
  assert.deepEqual(
    Array.from({length:10},()=>a()),
    Array.from({length:10},()=>b())
  );
});

test("different seeds hash differently", () => {
  assert.notEqual(seedToUint32("alpha"), seedToUint32("beta"));
});