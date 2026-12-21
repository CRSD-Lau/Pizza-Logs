import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { test } from "node:test";
import pg from "pg";
import { createBackup, runPg, verifyBackup } from "../scripts/local-backup.mjs";
import { collectDatabaseEvidence, compareDatabaseEvidence } from "../scripts/database-evidence.mjs";

const enabled = process.env.LOCAL_BACKUP_TEST_ACK === "synthetic-only";
test("native compressed PostgreSQL backup restores synthetic data and schema exactly", { skip: !enabled }, async () => {
  const pgBin = process.env.LOCAL_BACKUP_TEST_PG_BIN;
  const port = process.env.LOCAL_BACKUP_TEST_PORT;
  const scratch = process.env.TEST_BACKUP_TMP;
  assert(pgBin && port && scratch, "Set the isolated PostgreSQL binaries, port and scratch directory.");
  const suffix = randomUUID().replaceAll("-", "");
  const source = `backup_source_${suffix}`;
  const target = `backup_restore_${suffix}`;
  const connection = { host: "127.0.0.1", port: Number(port), user: "synthetic_backup", password: "", connectionTimeoutMillis: 5000 };
  const admin = new pg.Client({ ...connection, database: "postgres" });
  const env = { ...process.env, PGSERVICE: "", PGPASSWORD: "", PGHOST: connection.host, PGPORT: port, PGUSER: connection.user, PGDATABASE: source };
  const destination = await fs.mkdtemp(path.join(scratch, "native-backup-"));
  const capture = async (database: string) => {
    const client = new pg.Client({ ...connection, database });
    await client.connect();
    try {
      await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
      return await collectDatabaseEvidence(client);
    } finally { await client.query("ROLLBACK"); await client.end(); }
  };
  await admin.connect();
  try {
    await admin.query(`CREATE DATABASE "${source}"`);
    await admin.query(`CREATE DATABASE "${target}"`);
    const fixture = new pg.Client({ ...connection, database: source });
    await fixture.connect();
    try {
      await fixture.query(`
        CREATE TABLE _prisma_migrations (migration_name text PRIMARY KEY, checksum text, started_at timestamptz, finished_at timestamptz, rolled_back_at timestamptz);
        INSERT INTO _prisma_migrations VALUES ('synthetic_initial','fixture','2026-01-01','2026-01-01',NULL);
        CREATE TYPE upload_state AS ENUM ('DONE','ERROR');
        CREATE TABLE uploads (id serial PRIMARY KEY, status upload_state NOT NULL, "createdAt" timestamptz, "updatedAt" timestamptz, payload jsonb);
        INSERT INTO uploads(status,"createdAt","updatedAt",payload)
          SELECT 'DONE','2026-01-01','2026-01-01', jsonb_build_object('unicode','Synthetic café','amount',n,'padding',repeat('compressible',300)) FROM generate_series(1,500) n;
        CREATE TABLE child_rows (id integer PRIMARY KEY, upload_id integer REFERENCES uploads(id), note text);
        INSERT INTO child_rows VALUES (1,1,'synthetic relationship');
      `);
    } finally { await fixture.end(); }
    const before = await capture(source);
    const started = Date.now();
    const backup = await createBackup({ destination, env, pgBin });
    await verifyBackup(backup.directory, { pgBin });
    assert(backup.bytes < 500 * 300 * "compressible".length, "Custom archive should compress fixture data");
    await runPg("pg_restore", ["--no-password", "--exit-on-error", "--single-transaction", "--no-owner", "--no-acl", "--dbname", target, path.join(backup.directory, "database.dump")], { pgBin, env });
    assert.deepEqual(compareDatabaseEvidence(before, await capture(target)).differences, []);
    const restored = new pg.Client({ ...connection, database: target });
    await restored.connect();
    try {
      assert.equal((await restored.query("INSERT INTO uploads(status) VALUES ('DONE') RETURNING id")).rows[0].id, 501);
      await assert.rejects(restored.query("INSERT INTO child_rows VALUES (2,999999,'invalid reference')"));
    } finally { await restored.end(); }
    const original = await fs.readFile(path.join(backup.directory, "database.dump"));
    await fs.writeFile(path.join(backup.directory, "database.dump"), original.subarray(0, original.length - 32));
    await assert.rejects(verifyBackup(backup.directory, { pgBin }), /checksum or size/);
    // Matching a newly calculated checksum must not bypass full native decoding.
    const corrupt = Buffer.from(original);
    corrupt.fill(0, 0, 5);
    await fs.writeFile(path.join(backup.directory, "database.dump"), corrupt);
    const manifestPath = path.join(backup.directory, "manifest.json");
    const manifest = JSON.parse(await fs.readFile(manifestPath, "utf8"));
    manifest.sha256 = createHash("sha256").update(corrupt).digest("hex");
    await fs.writeFile(manifestPath, JSON.stringify(manifest));
    await assert.rejects(verifyBackup(backup.directory, { pgBin }), /pg_restore failed/);
    console.log(`Synthetic backup and isolated restore passed (${backup.bytes} compressed bytes, ${Date.now() - started} ms).`);
  } finally {
    await admin.query(`DROP DATABASE IF EXISTS "${target}" WITH (FORCE)`);
    await admin.query(`DROP DATABASE IF EXISTS "${source}" WITH (FORCE)`);
    await admin.end();
    await fs.rm(destination, { recursive: true, force: true });
  }
});
