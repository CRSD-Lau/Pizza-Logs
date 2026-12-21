// Author, Creator and Last Modified By: Neil Mitchell
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const path = ".github/workflows/pr-notification-event.yml";
const signal = readFileSync(path, "utf8");
const sender = readFileSync(".github/workflows/pr-slack-notify.yml", "utf8");
const script = sender.split("script: |")[1];
const run = {
  workflow_id: 11, path, display_title: "PR #42 opened", repository: { id: 1 },
  head_repository: { id: 2 }, head_branch: "topic", head_sha: "abc",
  pull_requests: [{ number: 42 }],
};
const pull = {
  number: 42, base: { repo: { id: 1 }, ref: "main" }, state: "open",
  head: { repo: { id: 2 }, ref: "topic", sha: "abc" }, user: { login: "contributor" },
  html_url: "https://github.com/example/test/pull/42", title: "Title", body: "<!here> @channel",
};

async function simulate(options: {
  source?: Partial<typeof run>;
  pr?: Partial<typeof pull>;
  secret?: string;
  status?: number;
} = {}) {
  const posts: string[] = [];
  const errors: string[] = [];
  const github = {
    rest: {
      actions: { getWorkflow: async () => ({ data: { id: 11, path } }) },
      pulls: { get: async () => ({ data: { ...pull, ...options.pr } }) },
    },
    paginate: async () => [{ filename: "menu.ts", status: "modified", additions: 1, deletions: 0 }],
  };
  // Simulate the exact inline action without exposing process credentials or network I/O.
  await runInNewContext(`(async () => {\n${script}\n})()`, {
    context: {
      repo: { owner: "example", repo: "test" },
      payload: { workflow_run: { ...run, ...options.source }, repository: { id: 1 } },
    },
    github,
    core: { warning: () => {}, setFailed: (message: string) => errors.push(message) },
    process: { env: { SLACK_WEBHOOK_URL: options.secret ?? "https://example.invalid/mock" } },
    AbortSignal,
    fetch: async (url: string, request: RequestInit) => {
      assert.equal(url, "https://example.invalid/mock");
      assert.equal(request.method, "POST");
      assert.equal(request.redirect, "error");
      posts.push(String(request.body));
      return { ok: !options.status, status: options.status };
    },
  });
  return { posts, errors };
}

test("only a successful first attempt can signal the read-only notifier", () => {
  assert.match(signal, /types: \[opened, reopened, ready_for_review\]/);
  assert.match(signal, /permissions: \{\}/);
  assert.doesNotMatch(signal, /secrets\.|uses:/);
  assert.doesNotMatch(sender, /checkout@|cache@|download-artifact@|pull_request_target|: write/);
  assert.match(sender, /github\.run_attempt == 1/);
  for (const guard of ["run_attempt == 1", "event == 'pull_request'", "conclusion == 'success'"]) {
    assert.ok(sender.includes("github.event.workflow_run." + guard));
  }
});

test("send one escaped summary for each verified PR activity, including forks and bots", async () => {
  for (const action of ["opened", "reopened", "ready_for_review"]) {
    const { posts } = await simulate({ source: { display_title: "PR #42 " + action, pull_requests: [] } });
    assert.equal(posts.length, 1);
    assert.doesNotMatch(posts[0], /<!here>|@channel/);
    assert.match(posts[0], /&lt;!here&gt;/);
  }
  const bot = await simulate({
    source: { head_repository: { id: 1 } },
    pr: { head: { ...pull.head, repo: { id: 1 } }, user: { login: "dependabot[bot]" } },
  });
  assert.equal(bot.posts.length, 1);
});

test("ignore unrelated or ambiguous runs, stale heads and missing credentials", async () => {
  for (const source of [
    { workflow_id: 12 }, { path: "bad" }, { display_title: "PR #42 synchronize" },
    { repository: { id: 2 } }, { head_repository: { id: 3 } }, { head_branch: "other" },
    { head_sha: "stale" }, { pull_requests: [{ number: 1 }] },
    { pull_requests: [{ number: 42 }, { number: 7 }] },
  ]) assert.equal((await simulate({ source })).posts.length, 0);
  assert.equal((await simulate({ pr: { state: "closed" } })).posts.length, 0);
  assert.equal((await simulate({ secret: "" })).posts.length, 0);
});

test("failed delivery does not retry or expose the response body", async () => {
  const { posts, errors } = await simulate({ status: 503 });
  assert.equal(posts.length, 1);
  assert.deepEqual(errors, ["Slack webhook rejected the PR notification: 503"]);
});
