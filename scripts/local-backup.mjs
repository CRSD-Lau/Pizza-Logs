/** Local PostgreSQL backups. Author/Creator and Last Modified By: Neil Mitchell. */
import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { parseArgs } from "node:util";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PREFIX = "pizza-logs-backup-";
const NAME = /^pizza-logs-backup-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z-[a-f0-9-]{36}$/;
const AUTHOR = "Neil Mitchell";
/** @typedef {{ pgBin?: string, env?: Record<string, string | undefined>, signal?: AbortSignal, run?: typeof runPg }} PgOptions */

async function regularFile(filename) {
  const stat = await fs.lstat(filename);
  if (!stat.isFile() || stat.isSymbolicLink()) throw new Error("Backup contains a non-regular file.");
  return stat;
}

async function checksum(filename) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(filename)) hash.update(chunk);
  return hash.digest("hex");
}

async function syncFile(filename) {
  const handle = await fs.open(filename, "r+");
  try { await handle.sync(); } finally { await handle.close(); }
}

async function syncDirectory(directory) {
  if (process.platform === "win32") return;
  const handle = await fs.open(directory, "r");
  try { await handle.sync(); } finally { await handle.close(); }
}

async function readManifest(filename) {
  try { return JSON.parse(await fs.readFile(filename, "utf8")); }
  catch { throw new Error("Backup metadata is unreadable or invalid."); }
}

export async function localDestination(destination) {
  if (!destination || !path.isAbsolute(destination) || /^[/\\]{2}/.test(destination)) {
    throw new Error("Choose an absolute local destination outside every Git checkout.");
  }
  let ancestor = path.resolve(destination);
  const suffix = [];
  while (!await fs.lstat(ancestor).then(() => true, () => false)) {
    suffix.unshift(path.basename(ancestor));
    const parent = path.dirname(ancestor);
    if (parent === ancestor) throw new Error("Destination has no accessible parent directory.");
    ancestor = parent;
  }
  const resolved = path.join(await fs.realpath(ancestor), ...suffix);
  if (/^[/\\]{2}/.test(resolved)) throw new Error("Destination resolves to a network path. Choose local storage.");
  for (let current = resolved; ; current = path.dirname(current)) {
    if (current === ROOT || await fs.lstat(path.join(current, ".git")).then(() => true, () => false)) {
      throw new Error("Backups must be outside every Git checkout.");
    }
    if (path.dirname(current) === current) break;
  }
  await fs.mkdir(resolved, { recursive: true, mode: 0o700 });
  return resolved;
}

/** @param {Record<string, string | undefined>} env */
export function sourceIdentity(env) {
  if (env.PGSERVICE || env.PGHOSTADDR || !["PGHOST", "PGPORT", "PGDATABASE", "PGUSER"].every(key => env[key])) {
    throw new Error("Set PGHOST, PGPORT, PGDATABASE and PGUSER explicitly. PGSERVICE and PGHOSTADDR overrides are unsupported.");
  }
  if (/[:=/\\]/.test(env.PGDATABASE) || !/^\d+$/.test(env.PGPORT)
      || Number(env.PGPORT) < 1 || Number(env.PGPORT) > 65535) {
    throw new Error("Use a database name and a valid port, never a connection URL.");
  }
  return createHash("sha256").update(JSON.stringify(
    [env.PGHOST, env.PGPORT, env.PGDATABASE, env.PGUSER],
  )).digest("hex");
}

/** @param {string} tool @param {string[]} args @param {PgOptions} options @returns {Promise<void>} */
export function runPg(tool, args, { pgBin, env = process.env, signal } = {}) {
  const executable = pgBin ? path.join(pgBin, tool + (process.platform === "win32" ? ".exe" : "")) : tool;
  return new Promise((resolve, reject) => {
    // No shell, no credentials in arguments, no raw database diagnostics in output.
    const childEnv = { ...env, PGCONNECT_TIMEOUT: "10", PGAPPNAME: "pizza-logs-local-backup" };
    if (!childEnv.PGSERVICE) delete childEnv.PGSERVICE;
    const child = spawn(executable, args, {
      env: childEnv,
      stdio: ["ignore", "ignore", "ignore"], windowsHide: true, signal,
    });
    let failed = false;
    child.on("error", () => { failed = true; });
    // Abort emits error before close. Wait for the child to release the archive
    // before the caller cleans staging or releases the destination lock.
    child.on("close", code => {
      if (failed) reject(new Error(`${tool} could not run or was interrupted. Check the tools, connection and password file.`));
      else if (code !== 0) reject(new Error(`${tool} failed with exit code ${code}. No previous backup was replaced.`));
      else resolve();
    });
  });
}

/** @param {string} directory @param {PgOptions} options */
export async function verifyBackup(directory, options = {}) {
  const stat = await fs.lstat(directory);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error("Expected a regular backup directory.");
  const entries = (await fs.readdir(directory)).sort();
  if (JSON.stringify(entries) !== JSON.stringify(["database.dump", "manifest.json"])) {
    throw new Error("Unexpected backup contents. Nothing will be removed.");
  }
  await regularFile(path.join(directory, "manifest.json"));
  const manifest = await readManifest(path.join(directory, "manifest.json"));
  if (manifest.version !== 1 || manifest.author !== AUTHOR || manifest.creator !== AUTHOR
      || manifest.lastModifiedBy !== AUTHOR || !/^[a-f0-9]{64}$/.test(manifest.sourceId)
      || !/^[a-f0-9]{64}$/.test(manifest.sha256) || !NAME.test(manifest.id)
      || !Number.isSafeInteger(manifest.bytes) || manifest.bytes <= 0
      || new Date(manifest.createdAt).toISOString() !== manifest.createdAt) {
    throw new Error("Invalid backup manifest.");
  }
  const archive = path.join(directory, "database.dump");
  if ((await regularFile(archive)).size !== manifest.bytes || await checksum(archive) !== manifest.sha256) {
    throw new Error("Backup checksum or size does not match. Nothing will be removed.");
  }
  // Decode all data to discarded stdout. --list alone cannot detect damaged data blocks.
  await (options.run ?? runPg)("pg_restore", ["--file=-", archive], options);
  return manifest;
}

/** @param {PgOptions & { destination: string, keep?: number, directorySync?: (directory: string) => Promise<void> }} options */
export async function createBackup({ destination, keep = 4, env = process.env, pgBin, signal, run = runPg, directorySync = syncDirectory }) {
  if (!Number.isSafeInteger(keep) || keep < 1 || keep > 1000) throw new Error("Retention must be an integer from 1 to 1000.");
  const sourceId = sourceIdentity(env);
  const root = await localDestination(destination);
  const lock = path.join(root, ".pizza-logs-backup.lock");
  await fs.mkdir(lock, { mode: 0o700 }).catch(() => {
    throw new Error("Backup destination is locked. Check for another or interrupted run before removing the lock.");
  });
  const createdAt = new Date().toISOString();
  const id = PREFIX + createdAt.replaceAll(":", "-").replace(".", "-") + "-" + randomUUID();
  const staging = path.join(root, "." + id + ".partial");
  const completed = path.join(root, id);
  const options = { env, pgBin, signal, run };
  let published = false;
  let madeStaging = false;
  try {
    const identityPath = path.join(root, ".pizza-logs-backup-source.json");
    try {
      await fs.writeFile(identityPath, JSON.stringify({ version: 1, sourceId, author: AUTHOR, creator: AUTHOR, lastModifiedBy: AUTHOR }) + "\n", { flag: "wx", mode: 0o600 });
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      await regularFile(identityPath);
      const existing = await readManifest(identityPath);
      if (existing.version !== 1 || existing.sourceId !== sourceId) throw new Error("Destination belongs to another database identity. Choose a separate destination.");
    }
    await fs.mkdir(staging, { mode: 0o700 });
    madeStaging = true;
    const archive = path.join(staging, "database.dump");
    await run("pg_dump", ["--no-password", "--lock-wait-timeout=30s", "--format=custom", "--compress=6", "--no-owner", "--no-acl", "--file", archive], options);
    await fs.chmod(archive, 0o600);
    const bytes = (await regularFile(archive)).size;
    const manifest = { version: 1, id, sourceId, createdAt, format: "postgresql-custom", compression: "gzip-6", bytes,
      sha256: await checksum(archive), author: AUTHOR, creator: AUTHOR, lastModifiedBy: AUTHOR };
    await fs.writeFile(path.join(staging, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", { flag: "wx", mode: 0o600 });
    await verifyBackup(staging, options);
    await syncFile(archive);
    await syncFile(path.join(staging, "manifest.json"));
    // Persist both file entries before publishing their directory. Syncing only
    // the parent after rename cannot make these entries durable on POSIX.
    await directorySync(staging);
    signal?.throwIfAborted();
    await fs.rename(staging, completed);
    published = true;
    await directorySync(root);
    const warnings = [];
    const eligible = [];
    for (const name of await fs.readdir(root)) {
      if (!NAME.test(name)) continue;
      try {
        const metadata = await verifyBackup(path.join(root, name), options);
        if (metadata.id === name && metadata.sourceId === sourceId) eligible.push({ name, createdAt: metadata.createdAt });
        else warnings.push("An unrelated backup was preserved.");
      } catch {
        warnings.push("An unverifiable backup was preserved. Review the destination before relying on retention.");
      }
    }
    if (!eligible.some(item => item.name === id)) {
      return { directory: completed, bytes, verified: false,
        warnings: ["New backup failed post-publication verification. All previous backups were preserved. Check the archive before using it.", ...warnings] };
    }
    eligible.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.name.localeCompare(a.name));
    // Always retain the just-published backup, including when the system clock moves backwards.
    const old = eligible.filter(item => item.name !== id);
    for (const item of old.slice(keep - 1)) {
      signal?.throwIfAborted();
      const directory = path.join(root, item.name);
      try {
        // Recheck before deletion. Only our exact two-file directory is eligible.
        const metadata = await verifyBackup(directory, options);
        if (metadata.id !== item.name || metadata.sourceId !== sourceId) throw new Error("Identity changed.");
        await fs.unlink(path.join(directory, "database.dump"));
        await fs.unlink(path.join(directory, "manifest.json"));
        await fs.rmdir(directory);
      } catch { warnings.push("Backup saved, but an old backup could not be pruned completely."); }
    }
    return { directory: completed, bytes, verified: true, warnings };
  } catch (error) {
    if (published) throw new Error("New backup was saved, but retention was interrupted. Verify the destination before retrying.", { cause: error });
    throw error;
  } finally {
    if (madeStaging && !published) await fs.rm(staging, { recursive: true, force: true });
    await fs.rmdir(lock);
  }
}

async function main() {
  const { values, positionals } = parseArgs({ options: {
    destination: { type: "string" }, keep: { type: "string" }, "pg-bin": { type: "string" },
    archive: { type: "string" },
  }, allowPositionals: true });
  if (positionals.length !== 1 || !["backup", "verify"].includes(positionals[0])) {
    throw new Error("Use backup --destination ABSOLUTE_PATH [--keep 4] or verify --archive BACKUP_DIRECTORY. Optional --pg-bin selects PostgreSQL tools.");
  }
  const controller = new AbortController();
  const abort = () => controller.abort();
  process.once("SIGINT", abort);
  process.once("SIGTERM", abort);
  try {
    if (positionals[0] === "verify") {
      if (!values.archive) throw new Error("Specify --archive BACKUP_DIRECTORY.");
      await verifyBackup(path.resolve(values.archive), { pgBin: values["pg-bin"], signal: controller.signal });
      console.log("Backup checksum and full archive decoding passed.");
    } else {
      const result = await createBackup({ destination: values.destination, keep: values.keep === undefined ? 4 : Number(values.keep), pgBin: values["pg-bin"], signal: controller.signal });
      console.log(result.verified
        ? `Backup saved and verified (${result.bytes} bytes): ${result.directory}`
        : `Backup saved but failed post-publication verification: ${result.directory}`);
      for (const warning of result.warnings) console.warn(warning);
      if (!result.verified) process.exitCode = 1;
      else if (result.warnings.length) process.exitCode = 2;
    }
  } finally {
    process.removeListener("SIGINT", abort);
    process.removeListener("SIGTERM", abort);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    // Filesystem errors can disclose local names. Keep unexpected diagnostics private.
    console.error(error.code ? "Backup operation failed. Check local permissions and available disk space." : error.message);
    process.exitCode = 1;
  });
}
