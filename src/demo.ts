import { CircuitBreakerStateMachine } from "./services/CircuitStateMachine.ts";

let upstreamHealthy = false;
async function flakyUpstream(): Promise<string> {
  if (!upstreamHealthy) throw new Error("503 upstream unavailable");
  return "real data";
}

const cb = new CircuitBreakerStateMachine({
  failureThreshold: 3,
  cooldownMs: 2000,
  onStateChange: (from, to) => console.log(`\n   🔁 STATE: ${from} -> ${to}\n`),
});

let n = 0;
async function call() {
  const r = await cb.requestGateway(flakyUpstream, "cached fallback");
  const tag = r.shortCircuited ? "⚡ short-circuit" : r.servedFallback ? "⚠️  fallback" : "✅ live";
  console.log(`   #${++n} [${r.state}] ${tag} -> "${r.value}"`);
}

async function main() {
  console.log("Circuit Breaker: failureThreshold=3, cooldown=2s\n" + "=".repeat(50));

  console.log("\n>>> Upstream is DOWN — watch it trip OPEN after 3 failures:");
  for (let i = 0; i < 5; i++) await call();

  console.log("\n>>> Still OPEN — requests are short-circuited instantly:");
  await call();
  await call();

  console.log("\n>>> Upstream recovers, we wait out the 2s cooldown...");
  upstreamHealthy = true;
  await new Promise((r) => setTimeout(r, 2000));

  console.log("\n>>> Next call probes in HALF-OPEN, then closes the circuit:");
  await call();
  await call();

  console.log("\nFINAL STATE:", cb.getState());
}

main();
