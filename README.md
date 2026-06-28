# BE-3 — Fault-Tolerant Circuit Breaker State Machine

Intermediate task from the Distributed Systems Sandbox.

A **circuit breaker** wraps a call to a remote/backend service. When the upstream
starts failing, the breaker "trips" and stops sending traffic, serving an instant
**fallback** instead. After a cooldown it cautiously probes the upstream again
(HALF-OPEN) and, once healthy, restores normal flow (CLOSED).

## States
| State | Behavior |
|-------|----------|
| `CLOSED` | Normal. Calls pass through. Consecutive failures are counted. |
| `OPEN` | Tripped. Calls are short-circuited — fallback served instantly, upstream is not touched. |
| `HALF-OPEN` | After cooldown, a limited number of probe calls test if the upstream recovered. |

## Spec
| Parameter | Value |
|-----------|-------|
| Failure threshold | 3 consecutive failures → trip to OPEN |
| Cooldown window   | 4000 ms before a HALF-OPEN probe |
| Success threshold | 1 successful probe → back to CLOSED |
| On OPEN           | Serve fallback instantly (no upstream call) |

## Run it
```bash
npm install        # installs tsx + typescript

npm test           # deterministic unit tests (fake clock)
npm run demo       # watch CLOSED -> OPEN -> HALF-OPEN -> CLOSED
npm run server     # HTTP gateway on :3000

# server: hit it while toggling upstream health
curl -s localhost:3000 | head
curl -s localhost:3000/toggle   # flip the simulated upstream up/down
```

## Files
- `src/services/CircuitStateMachine.ts` — the state machine (transitions + fallback).
- `src/services/CircuitStateMachine.test.ts` — unit tests with an injectable clock.
- `src/demo.ts` — simulates a flaky upstream that fails, trips the breaker, then recovers.
- `src/server.ts` — HTTP gateway wrapping a toggleable upstream.

## Design notes
- The clock is injectable (`now()`), so cooldown/HALF-OPEN timing is tested
  deterministically without real `setTimeout` waits.
- A failure during a HALF-OPEN probe trips straight back to OPEN and restarts the
  cooldown — we do not flood a still-degraded upstream.
- `successThreshold` lets HALF-OPEN require several consecutive good probes before
  fully closing, avoiding flapping on an intermittently-healthy node.
