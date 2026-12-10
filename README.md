# murmurglass

> **Bugs that disappear when you debug them.**

Murmurglass bends Node.js timing until they come back.

It is a TypeScript CLI for exposing flaky async failures by injecting small, deterministic delays into selected Node.js operations.

When a failure appears, Murmurglass gives you the seed. Replay that seed and you get the same delay sequence again.

```text
hunt
  ↓
seeded timing perturbation
  ↓
failure
  ↓
timeline + HTML report
  ↓
replay exact seed
```

## Why

Some bugs only exist because of timing:

- race conditions
- missing `await`
- cleanup that happens too early
- assumptions about callback order
- flaky tests
- fragile retry logic
- request ordering bugs
- filesystem timing assumptions

Adding logs or attaching a debugger can change timing enough to make them disappear.

Murmurglass deliberately changes timing — reproducibly.

## Quick start

```bash
npm install
npm run build
```

Hunt for a timing failure:

```bash
node dist/cli.js hunt \
  --runs 200 \
  --max-delay 60 \
  --probability 1 \
  -- node examples/race-demo.js
```

Example output:

```text
murmurglass · hunt
command: node examples/race-demo.js
runs: 200 · max delay: 60ms · probability: 1

PASS    1  mg_6f310992  91ms
FAIL    2  mg_7f39a1b2  112ms

TIMING FAILURE FOUND
seed: mg_7f39a1b2
report: .murmurglass/mg_7f39a1b2/report/index.html
```

Replay it:

```bash
node dist/cli.js replay mg_7f39a1b2 \
  --max-delay 60 \
  --probability 1 \
  -- node examples/race-demo.js
```

Explain the strongest timing pressure:

```bash
node dist/cli.js explain mg_7f39a1b2
```

## What it perturbs

### Timers

```js
setTimeout()
```

### Fetch

```js
fetch()
```

### Filesystem

```js
fs.promises.readFile()
fs.promises.writeFile()
```

Murmurglass also uses `async_hooks` to record lifecycle information for selected async resources.

## Deterministic seeds

A seed drives a small PRNG.

For each instrumented operation the runtime decides:

```text
delay this operation?
↓
if yes, by how much?
```

Same seed + same operation order = same injected delay sequence.

This is deterministic timing pressure, not a fully deterministic Node runtime. External nondeterminism can still change replay behavior.

## Timeline

Each run creates a JSONL timeline:

```json
{"t":4.3,"kind":"timer","name":"setTimeout","phase":"schedule","delayMs":37,"detail":"8ms → 45ms"}
{"t":5.1,"kind":"async","name":"Timeout","phase":"init","asyncId":18,"triggerAsyncId":0}
```

## HTML report

Every run gets a standalone HTML report containing:

- seed
- command
- exit code
- runtime
- stdout
- stderr
- largest injected delays
- event timeline

No server is required to open it.

## Commands

### `hunt`

```bash
murmurglass hunt --runs 100 -- npm test
```

Stops on the first failure.

### `replay`

```bash
murmurglass replay mg_7f39a1b2 -- npm test
```

Use the same `--max-delay` and `--probability` values used during the hunt.

### `explain`

```bash
murmurglass explain mg_7f39a1b2
```

Shows the operations that received the largest injected delays and their captured stack location.

## Options

```text
--runs <n>             number of hunt runs
--max-delay <ms>       maximum injected delay
--probability <0..1>   chance an operation is delayed
--timeout <ms>         per-run timeout
--out <dir>            artifact directory
--seed <prefix>        deterministic hunt seed prefix
--no-timers            disable timer perturbation
--no-fetch             disable fetch perturbation
--no-fs                disable fs perturbation
```

## How it works

The CLI launches the target with a preload hook through:

```text
NODE_OPTIONS=--import=<runtime-hook>
```

The target application does not need to import Murmurglass.

The hook wraps selected async APIs and records timing data. It also enables `async_hooks` for selected resource types.

Artifacts:

```text
.murmurglass/
├── hunt-summary.json
└── <seed>/
    ├── timeline.jsonl
    └── report/
        └── index.html
```

## Example race

The repository includes:

```text
examples/race-demo.js
```

It intentionally starts a user write and notification in parallel without enforcing the required ordering.

Under normal timing it often passes.

With timing perturbation, Murmurglass can make the hidden race reproducible.

## Safety

Murmurglass intentionally changes application timing.

Use it with:

- tests
- local services
- CI reproductions
- disposable development environments

Do not use it to perturb production traffic.

## Current limitations

- Node.js targets only
- does not perturb every async primitive
- native database drivers are not intercepted directly
- exact replay assumes stable instrumented-operation order
- no automatic failing-schedule minimization yet

Possible future work:

- delay minimization
- Promise continuation perturbation
- socket scheduling
- child-process perturbation
- failure clustering
- test-runner adapters
- CI annotations

## Project structure

```text
murmurglass/
├── src/
│   ├── cli.ts
│   ├── prng.ts
│   ├── report.ts
│   ├── runner.ts
│   ├── runtime-hook.ts
│   └── types.ts
├── tests/
├── examples/
│   └── race-demo.js
├── package.json
├── tsconfig.json
├── README.md
└── LICENSE
```

## Requirements

- Node.js 20+
- npm

## License

MIT
