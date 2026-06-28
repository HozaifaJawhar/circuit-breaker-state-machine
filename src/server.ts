import { createServer } from "node:http";
import { CircuitBreakerStateMachine } from "./services/CircuitStateMachine.ts";

const PORT = Number(process.env.PORT ?? 3000);

let upstreamHealthy = true;
async function upstream(): Promise<{ data: string }> {
  if (!upstreamHealthy) throw new Error("upstream 503");
  return { data: "live response from downstream service" };
}

const cb = new CircuitBreakerStateMachine({
  failureThreshold: 3,
  cooldownMs: 4000,
  onStateChange: (from, to) => console.log(`circuit ${from} -> ${to}`),
});

const server = createServer(async (req, res) => {
  if (req.url === "/toggle") {
    upstreamHealthy = !upstreamHealthy;
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ upstreamHealthy }));
    return;
  }

  const result = await cb.requestGateway(upstream, { data: "STALE CACHED FALLBACK" });
  res.writeHead(200, { "content-type": "application/json" });
  res.end(JSON.stringify({ ...result, circuit: cb.getState() }));
});

server.listen(PORT, () => {
  console.log(`Circuit breaker gateway on http://localhost:${PORT} (threshold=3, cooldown=4s)`);
  console.log(`Toggle the upstream health at http://localhost:${PORT}/toggle`);
});
