import { test } from "node:test";
import assert from "node:assert/strict";
import { CircuitBreakerStateMachine } from "./CircuitStateMachine.ts";

function fakeClock(start = 0) {
  let t = start;
  return {
    now: () => t,
    advanceMs: (ms: number) => {
      t += ms;
    },
  };
}

const ok = async () => "OK";
const fail = async () => {
  throw new Error("upstream down");
};

test("starts CLOSED and passes successful calls through", async () => {
  const cb = new CircuitBreakerStateMachine();
  const r = await cb.requestGateway(ok, "FALLBACK");
  assert.equal(r.value, "OK");
  assert.equal(r.state, "CLOSED");
  assert.equal(r.servedFallback, false);
});

test("trips to OPEN after the failure threshold is breached", async () => {
  const cb = new CircuitBreakerStateMachine({ failureThreshold: 3 });
  for (let i = 0; i < 2; i++) await cb.requestGateway(fail, "FB");
  assert.equal(cb.getState().state, "CLOSED");

  const third = await cb.requestGateway(fail, "FB");
  assert.equal(third.state, "OPEN");
  assert.equal(cb.getState().failures, 3);
});

test("serves fallback instantly (short-circuit) while OPEN, without calling upstream", async () => {
  const clock = fakeClock();
  const cb = new CircuitBreakerStateMachine({ failureThreshold: 1, cooldownMs: 4000, now: clock.now });
  await cb.requestGateway(fail, "FB");
  assert.equal(cb.getState().state, "OPEN");

  let upstreamCalled = false;
  const r = await cb.requestGateway(async () => {
    upstreamCalled = true;
    return "OK";
  }, "FB");

  assert.equal(r.shortCircuited, true);
  assert.equal(r.value, "FB");
  assert.equal(upstreamCalled, false, "upstream must not be called while OPEN");
});

test("moves to HALF-OPEN after the cooldown window elapses", async () => {
  const clock = fakeClock();
  const cb = new CircuitBreakerStateMachine({ failureThreshold: 1, cooldownMs: 4000, now: clock.now });
  await cb.requestGateway(fail, "FB");

  clock.advanceMs(4000);
  const probe = await cb.requestGateway(ok, "FB");
  assert.equal(probe.value, "OK");
  assert.equal(cb.getState().state, "CLOSED");
});

test("a failed HALF-OPEN probe trips straight back to OPEN", async () => {
  const clock = fakeClock();
  const cb = new CircuitBreakerStateMachine({ failureThreshold: 1, cooldownMs: 4000, now: clock.now });
  await cb.requestGateway(fail, "FB");

  clock.advanceMs(4000);
  const probe = await cb.requestGateway(fail, "FB");
  assert.equal(probe.state, "OPEN");
  assert.equal(cb.getState().msUntilHalfOpen, 4000);
});

test("requires successThreshold consecutive probes before closing", async () => {
  const clock = fakeClock();
  const cb = new CircuitBreakerStateMachine({
    failureThreshold: 1,
    successThreshold: 2,
    cooldownMs: 1000,
    now: clock.now,
  });
  await cb.requestGateway(fail, "FB");

  clock.advanceMs(1000);
  const first = await cb.requestGateway(ok, "FB");
  assert.equal(first.state, "HALF-OPEN");

  const second = await cb.requestGateway(ok, "FB");
  assert.equal(second.state, "CLOSED");
});

test("emits state-change notifications", async () => {
  const transitions: string[] = [];
  const cb = new CircuitBreakerStateMachine({
    failureThreshold: 1,
    cooldownMs: 0,
    onStateChange: (from, to) => transitions.push(`${from}->${to}`),
  });
  await cb.requestGateway(fail, "FB");
  await cb.requestGateway(ok, "FB");
  assert.deepEqual(transitions, ["CLOSED->OPEN", "OPEN->HALF-OPEN", "HALF-OPEN->CLOSED"]);
});
