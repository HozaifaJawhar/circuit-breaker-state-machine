# Fault-Tolerant Circuit Breaker State Machine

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
