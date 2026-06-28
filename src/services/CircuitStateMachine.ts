export type CircuitState = "CLOSED" | "OPEN" | "HALF-OPEN";

export interface CircuitResult<T> {
  value: T;
  state: CircuitState;
  shortCircuited: boolean;
  servedFallback: boolean;
}

export interface CircuitBreakerOptions {
  failureThreshold?: number;
  successThreshold?: number;
  cooldownMs?: number;
  now?: () => number;
  onStateChange?: (from: CircuitState, to: CircuitState) => void;
}

export class CircuitBreakerStateMachine {
  private readonly failureThreshold: number;
  private readonly successThreshold: number;
  private readonly cooldownMs: number;
  private readonly now: () => number;
  private readonly onStateChange?: (from: CircuitState, to: CircuitState) => void;

  private state: CircuitState = "CLOSED";
  private failures = 0;
  private successes = 0;
  private nextHeartbeatCheck = 0;

  private totalCalls = 0;
  private totalSuccess = 0;
  private totalFailure = 0;
  private totalShortCircuited = 0;
  private totalFallbackServed = 0;

  constructor(opts: CircuitBreakerOptions = {}) {
    this.failureThreshold = opts.failureThreshold ?? 3;
    this.successThreshold = opts.successThreshold ?? 1;
    this.cooldownMs = opts.cooldownMs ?? 4000;
    this.now = opts.now ?? Date.now;
    this.onStateChange = opts.onStateChange;
  }

  async requestGateway<T>(apiCall: () => Promise<T>, fallback: T): Promise<CircuitResult<T>> {
    this.totalCalls++;

    if (this.state === "OPEN") {
      if (this.now() >= this.nextHeartbeatCheck) {
        this.transition("HALF-OPEN");
      } else {
        this.totalShortCircuited++;
        this.totalFallbackServed++;
        return { value: fallback, state: this.state, shortCircuited: true, servedFallback: true };
      }
    }

    try {
      const value = await apiCall();
      this.recordSuccess();
      return { value, state: this.state, shortCircuited: false, servedFallback: false };
    } catch {
      this.recordFailure();
      this.totalFallbackServed++;
      return { value: fallback, state: this.state, shortCircuited: false, servedFallback: true };
    }
  }

  private recordSuccess() {
    this.totalSuccess++;
    if (this.state === "HALF-OPEN") {
      this.successes++;
      if (this.successes >= this.successThreshold) {
        this.failures = 0;
        this.successes = 0;
        this.transition("CLOSED");
      }
    } else {
      this.failures = 0;
    }
  }

  private recordFailure() {
    this.totalFailure++;
    if (this.state === "HALF-OPEN") {
      this.trip();
      return;
    }
    this.failures++;
    if (this.failures >= this.failureThreshold) {
      this.trip();
    }
  }

  private trip() {
    this.successes = 0;
    this.nextHeartbeatCheck = this.now() + this.cooldownMs;
    this.transition("OPEN");
  }

  private transition(to: CircuitState) {
    if (this.state === to) return;
    const from = this.state;
    this.state = to;
    this.onStateChange?.(from, to);
  }

  getState() {
    return {
      state: this.state,
      failures: this.failures,
      successes: this.successes,
      failureThreshold: this.failureThreshold,
      successThreshold: this.successThreshold,
      cooldownMs: this.cooldownMs,
      msUntilHalfOpen: this.state === "OPEN" ? Math.max(0, this.nextHeartbeatCheck - this.now()) : 0,
      totalCalls: this.totalCalls,
      totalSuccess: this.totalSuccess,
      totalFailure: this.totalFailure,
      totalShortCircuited: this.totalShortCircuited,
      totalFallbackServed: this.totalFallbackServed,
    };
  }
}
