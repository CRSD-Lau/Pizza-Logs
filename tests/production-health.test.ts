import assert from "node:assert/strict";
import { test } from "node:test";
import { probeProductionHealth } from "../scripts/production-health.mjs";

const base = "https://example.invalid";

test("health smoke checks liveness and dependency readiness with bounded retry", async () => {
  const requests: string[] = [];
  const delays: number[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = String(input);
    requests.push(url);
    assert.equal(init?.redirect, "manual");
    assert.equal(init?.cache, "no-store");
    assert.ok(init?.signal instanceof AbortSignal);
    if (url.endsWith("/api/health")) return Response.json({ status: "ok" });
    const retry = requests.filter(value => value.endsWith("/ready")).length;
    return retry === 1
      ? Response.json({ status: "unavailable" }, { status: 503 })
      : Response.json({ status: "ready" });
  };
  const result = await probeProductionHealth(base + "/", {
    fetchImpl,
    delay: async ms => { delays.push(ms); },
  });
  assert.deepEqual(requests, [
    base + "/api/health",
    base + "/api/health/ready",
    base + "/api/health/ready",
  ]);
  assert.deepEqual(delays, [1000]);
  assert.deepEqual(result.map(value => [value.ok, value.attempts, value.httpStatus]), [
    [true, 1, 200], [true, 2, 200],
  ]);
});

test("a successful status code with the wrong body cannot pass and retries stop", async () => {
  let calls = 0;
  const delays: number[] = [];
  const result = await probeProductionHealth(base, {
    fetchImpl: async () => {
      calls++;
      return calls % 2 === 0 ? new Response("not json") : Response.json({ status: "unknown" });
    },
    delay: async ms => { delays.push(ms); },
  });
  assert.equal(calls, 6);
  assert.deepEqual(delays, [1000, 2000, 1000, 2000]);
  assert.deepEqual(result.map(value => [value.ok, value.attempts]), [[false, 3], [false, 3]]);
});

test("a request failure and redirect do not count as available", async () => {
  const result = await probeProductionHealth(base, {
    fetchImpl: async (input) => {
      if (String(input).endsWith("/ready")) return new Response("", { status: 302 });
      throw new TypeError("simulated network failure");
    },
    delay: async () => {},
  });
  assert.deepEqual(result.map(value => [value.ok, value.attempts, value.httpStatus]), [
    [false, 3, null], [false, 3, 302],
  ]);
});
