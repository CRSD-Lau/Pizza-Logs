import { setTimeout as sleep } from "node:timers/promises";

const checks = [
  { path: "/api/health", status: "ok" },
  { path: "/api/health/ready", status: "ready" },
];

/**
 * The readiness endpoint checks PostgreSQL and the internal parser without
 * changing records. Do not accept a generic HTTP 200 or follow a redirect.
 * Keep retries bounded: at most 3 x 7 seconds per endpoint plus short backoff.
 * @param {string} baseUrl
 * @param {{ fetchImpl?: typeof fetch, delay?: (ms: number) => Promise<unknown> }} [dependencies]
 */
export async function probeProductionHealth(baseUrl, { fetchImpl = fetch, delay = sleep } = {}) {
  const results = [];
  for (const check of checks) {
    let result = { path: check.path, ok: false, attempts: 0, httpStatus: /** @type {number | null} */ (null) };
    for (let attempt = 1; attempt <= 3; attempt++) {
      result = { path: check.path, ok: false, attempts: attempt, httpStatus: null };
      try {
        const response = await fetchImpl(`${baseUrl.replace(/\/$/, "")}${check.path}`, {
          redirect: "manual",
          cache: "no-store",
          signal: AbortSignal.timeout(7_000),
          headers: { "user-agent": "pizza-logs-production-smoke/1.0" },
        });
        result.httpStatus = response.status;
        if (response.status === 200) {
          const body = await response.json();
          result.ok = body?.status === check.status;
        } else {
          await response.body?.cancel();
        }
      } catch {
        // Retry transient request failures and malformed responses without
        // printing dependency details or accidentally exposing response bodies.
      }
      if (result.ok) break;
      if (attempt < 3) await delay(attempt * 1_000);
    }
    results.push(result);
  }
  return results;
}
