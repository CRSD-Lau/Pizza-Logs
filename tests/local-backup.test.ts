import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { createBackup, localDestination, sourceIdentity, verifyBackup } from "../scripts/local-backup.mjs";

const env = { PGHOST: "127.0.0.1", PGPORT: "65432", PGDATABASE: "synthetic", PGUSER: "synthetic" };
const payload = Buffer.from("PGDMP synthetic archive fixture");
async function fakePg(tool: string, args: string[]) {
  if (tool === "pg_dump") await fs.writeFile(args.at(-1)!, payload);
  else assert.equal((await fs.readFile(args.at(-1)!)).toString(), payload.toString());
}
async function temporary(run: (directory: string) => Promise<void>) {
  const root = process.env.TEST_BACKUP_TMP || os.tmpdir();
  await fs.mkdir(root, { recursive: true });
  const directory = await fs.mkdtemp(path.join(root, "pizza-backup-test-"));
  try { await run(directory); }
  finally { await fs.rm(directory, { recursive: true, force: true }); }
}
const completed = async (directory: string) => (await fs.readdir(directory)).filter(name => name.startsWith("pizza-logs-backup-"));

test("backup publication, metadata, checksum and default retention", () => temporary(async destination => {
  for (let index = 0; index < 6; index++) {
    const result = await createBackup({ destination, env, run: fakePg });
    assert.deepEqual(result.warnings, []);
    const manifest = await verifyBackup(result.directory, { run: fakePg });
    assert.equal(manifest.author, "Neil Mitchell");
    assert.equal(manifest.creator, "Neil Mitchell");
    assert.equal(manifest.lastModifiedBy, "Neil Mitchell");
    assert.equal(manifest.bytes, payload.length);
    assert.equal(JSON.stringify(manifest).includes("synthetic"), false);
  }
  assert.equal((await completed(destination)).length, 4);
}));

test("failed dump, failed decoding and interrupted work preserve existing backups", () => temporary(async destination => {
  const first = await createBackup({ destination, env, run: fakePg });
  const before = await fs.readFile(path.join(first.directory, "database.dump"));
  for (const phase of ["pg_dump", "pg_restore"]) {
    await assert.rejects(createBackup({ destination, env, keep: 1, run: async (tool: string, args: string[]) => {
      if (tool === phase) throw new Error("synthetic failure");
      await fakePg(tool, args);
    } }), /synthetic failure/);
    assert.deepEqual(await fs.readFile(path.join(first.directory, "database.dump")), before);
    assert.equal((await completed(destination)).length, 1);
  }
  const controller = new AbortController();
  await assert.rejects(createBackup({ destination, env, keep: 1, signal: controller.signal, run: async (tool: string, args: string[]) => {
    await fakePg(tool, args);
    if (tool === "pg_restore") controller.abort();
  } }));
  assert.equal((await completed(destination)).length, 1);
  assert.deepEqual(await fs.readFile(path.join(first.directory, "database.dump")), before);
  assert.equal((await fs.readdir(destination)).some(name => name.endsWith(".partial")), false);
}));

test("tampered archives and extra files fail verification and survive retention", () => temporary(async destination => {
  const first = await createBackup({ destination, env, run: fakePg });
  await fs.appendFile(path.join(first.directory, "database.dump"), "changed");
  await assert.rejects(verifyBackup(first.directory, { run: fakePg }), /checksum or size/);
  const second = await createBackup({ destination, env, keep: 1, run: fakePg });
  assert.equal(second.warnings.length, 1);
  await fs.access(first.directory);
  await fs.writeFile(path.join(second.directory, "keep-me.txt"), "unrelated");
  await assert.rejects(verifyBackup(second.directory, { run: fakePg }), /Unexpected backup contents/);
  const third = await createBackup({ destination, env, keep: 1, run: fakePg });
  assert.equal(third.warnings.length, 2);
  await fs.access(path.join(second.directory, "keep-me.txt"));
}));

test("failed post-publication decoding preserves all prior backups even with keep one", () => temporary(async destination => {
  const first = await createBackup({ destination, env, run: fakePg });
  const previous = await fs.readFile(path.join(first.directory, "database.dump"));
  const result = await createBackup({ destination, env, keep: 1, run: async (tool: string, args: string[]) => {
    const archive = args.at(-1)!;
    if (tool === "pg_restore" && !archive.includes(".partial") && archive !== path.join(first.directory, "database.dump")) {
      throw new Error("synthetic post-publication decoder failure");
    }
    await fakePg(tool, args);
  } });
  assert.equal(result.verified, false);
  assert.match(result.warnings[0], /All previous backups were preserved/);
  assert.deepEqual(await fs.readFile(path.join(first.directory, "database.dump")), previous);
  assert.equal((await completed(destination)).length, 2);
}));

test("both directory durability barriers finish in order before retention", () => temporary(async destination => {
  const first = await createBackup({ destination, env, run: fakePg });
  const barriers: string[] = [];
  const result = await createBackup({ destination, env, keep: 1, run: fakePg, directorySync: async (directory: string) => {
    barriers.push(directory);
    await fs.access(path.join(first.directory, "database.dump"));
    if (barriers.length === 1) {
      assert(directory.endsWith(".partial"));
      assert.deepEqual((await fs.readdir(directory)).sort(), ["database.dump", "manifest.json"]);
      assert.equal((await completed(destination)).length, 1, "Publication must follow staging sync");
    } else {
      assert.equal(directory, destination);
      assert.equal((await completed(destination)).length, 2, "Retention must follow publication sync");
    }
  } });
  assert.equal(barriers.length, 2);
  assert.equal(result.verified, true);
  assert.deepEqual(await completed(destination), [path.basename(result.directory)]);
}));

test("failure at either directory sync preserves the prior successful archive", () => temporary(async destination => {
  const first = await createBackup({ destination, env, run: fakePg });
  const original = await fs.readFile(path.join(first.directory, "database.dump"));
  for (const failAt of [1, 2]) {
    let count = 0;
    await assert.rejects(createBackup({ destination, env, keep: 1, run: fakePg, directorySync: async () => {
      count++;
      if (count === failAt) throw new Error("synthetic directory sync failure");
    } }), failAt === 1 ? /directory sync failure/ : /retention was interrupted/);
    assert.equal(count, failAt);
    assert.deepEqual(await fs.readFile(path.join(first.directory, "database.dump")), original);
    assert.equal((await completed(destination)).length, failAt, "Failed staging sync must not publish");
  }
}));

test("database identity, destination lock and invalid retention fail closed", () => temporary(async destination => {
  await createBackup({ destination, env, run: fakePg });
  await assert.rejects(createBackup({ destination, env: { ...env, PGDATABASE: "other" }, run: fakePg }), /another database/);
  await fs.mkdir(path.join(destination, ".pizza-logs-backup.lock"));
  await assert.rejects(createBackup({ destination, env, run: fakePg }), /locked/);
  for (const keep of [0, -1, 1.5, NaN, 1001]) await assert.rejects(createBackup({ destination, env, keep, run: fakePg }), /Retention/);
  assert.equal((await completed(destination)).length, 1);
  assert.throws(() => sourceIdentity({}), /Set PGHOST/);
  assert.throws(() => sourceIdentity({ ...env, PGDATABASE: "postgresql://private" }), /never a connection URL/);
  assert.throws(() => sourceIdentity({ ...env, PGHOSTADDR: "127.0.0.2" }), /PGHOSTADDR/);
}));

test("repository destinations and linked backups are rejected", () => temporary(async destination => {
  await fs.mkdir(path.join(destination, ".git"));
  await assert.rejects(localDestination(destination), /outside every Git/);
  await fs.rmdir(path.join(destination, ".git"));
  const first = await createBackup({ destination, env, run: fakePg });
  const link = path.join(destination, "linked-backup");
  await fs.symlink(first.directory, link, process.platform === "win32" ? "junction" : "dir");
  await assert.rejects(verifyBackup(link, { run: fakePg }), /regular backup directory/);
}));
