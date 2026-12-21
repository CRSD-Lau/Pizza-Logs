<!-- Author: Neil Mitchell | Creator: Neil Mitchell | Last Modified By: Neil Mitchell -->
# Optional local database backups

This owner-operated command uses Node 24 and PostgreSQL client tools already available
on the owner's machine. It adds no paid dependency, hosted service, cloud upload or
enabled schedule. Deployment and real-data operation require separate owner setup.

Existing `scripts/database-evidence.mjs` supplies the schema and row-hash comparison
used by the synthetic restore test. This supplements the recovery process in
[service objectives](service-objectives.md).

## Before using real data

- Choose a destination on local storage outside every Git checkout and outside
  cloud-synced folders. UNC paths are rejected. Use a separate destination for each
  database identity. Review NTFS permissions on Windows so only the intended owner
  and administrators can read the directory. POSIX directories and files use owner-only modes.
- Backups contain private reports, cached data and authentication records. Use an
  encrypted local volume and keep credentials and the application encryption key
  separately in the owner's password manager. Compression does not encrypt a dump.
- Use `pg_dump` from the same PostgreSQL major version as the server. Restore with
  compatible `pg_restore` tools and confirm extensions are available on the target.
  The acceptance test uses PostgreSQL 16. A tool/version failure aborts the backup.
- Obtain a current size estimate from existing monitoring or an approved read-only
  `SELECT pg_database_size(current_database())` query. Logical export size can exceed
  stored size when table compression is involved. Budget conservatively before the
  first real backup, then replace estimates with measured archive and restore sizes.
- Four retained compressed archives plus one new staging archive require roughly
  five times the measured archive size. Leave extra room for failed partial files.
  A restore needs space for the expanded database, indexes and WAL. Budget at least
  twice the estimated expanded database size and check actual free space first.
- A dump reads the database through one connection and uses local CPU for compression.
  It can increase source I/O, hold a snapshot and transfer logical data over the
  connection. Source egress can exceed the final compressed archive size. Validation
  reads and decodes each managed archive during retention. These operations consume
  time and existing resources even without a new subscription.
- Confirm the owner approves the estimated resource use. Obtain approval before
  any additional storage purchase or provider usage charge. This command does not
  provision resources or impose a cloud spending limit.

## Connection and credentials

Set `PGHOST`, `PGPORT`, `PGDATABASE` and `PGUSER` explicitly in the current shell.
Use a database name for `PGDATABASE`. Connection URLs, `PGSERVICE` and `PGHOSTADDR` overrides
are rejected to keep destination identity unambiguous.

Use PostgreSQL's password-file mechanism through `PGPASSFILE`. Keep that file
outside the repository with restrictive permissions. Follow the
[PostgreSQL password-file documentation](https://www.postgresql.org/docs/16/libpq-pgpass.html)
for format and escaping. Never put a password in a command argument or commit it.
The command does not load `.env` or use the app's `DATABASE_URL`. Native tool errors
are summarized without printing database diagnostics or connection details.

The following PowerShell example uses an isolated local database and placeholder paths.
Set the actual approved values privately before a real backup.

```powershell
$env:PGHOST = '127.0.0.1'
$env:PGPORT = '5432'
$env:PGDATABASE = 'pizza_logs_synthetic'
$env:PGUSER = 'backup_operator'
$env:PGPASSFILE = 'D:\Private\pgpass.conf'
npm run db:backup -- --destination 'D:\Private Backups\Pizza Logs' --pg-bin 'C:\Program Files\PostgreSQL\16\bin'
```

On other platforms, set the same environment variables and use an absolute local
destination. Omit `--pg-bin` when PostgreSQL tools are on `PATH`.

## Publication, verification and retention

Each run creates a dated, uniquely named staging directory. `pg_dump` writes a
compressed custom-format archive. A manifest records the byte count, SHA-256,
timestamp, hashed source identity and Neil Mitchell author, creator and modifier fields.
Connection strings, database names and passwords are excluded from the manifest.

The command checks the checksum and asks `pg_restore` to decode the entire archive
into discarded output. It flushes the files and, on POSIX, their staging directory
before publishing with a same-directory rename. It then flushes the parent
directory on POSIX. Both durability barriers must finish before retention can remove older verified
backups with matching managed names and source identity. Unexpected files, linked
directories and unverifiable backups are preserved and reported.

The default is four successful backups. With an optional weekly schedule this
retains four successful weekly runs. Manual extra runs also count toward retention.
Use `--keep 8` for eight successful backups. The newest completed run is always retained.

```powershell
npm run db:backup:verify -- --archive 'D:\Private Backups\Pizza Logs\pizza-logs-backup-REPLACE-WITH-ACTUAL-DIRECTORY' --pg-bin 'C:\Program Files\PostgreSQL\16\bin'
```

Exit code 0 means success. Code 1 means a failed operation. Code 2 means a new
backup was saved but retention needs attention. Check the printed result.
If the published archive fails its second verification, the command reports failure
and preserves every previous backup. Inspect that archive before relying on it.
Checksum and decoding success establish archive integrity. A successful isolated
restore establishes stronger recovery evidence.

An exclusive destination lock rejects concurrent runs. A failed dump or validation
leaves previous completed backups intact. Normal interruption cleans the current
staging directory. A hard termination can leave a lock and `.partial` directory.
Confirm that no backup process is running before manually removing that exact lock
and inspecting the partial directory. Partial directories never enter retention.
Keep previous backups until a replacement has passed verification. Disk or operating
system failure can still affect local storage, so this is not a substitute for an
independent recovery copy or tested disaster-recovery plan.

## Restore into an isolated database

1. Verify the chosen archive with `db:backup:verify`.
2. Create a new empty database on an isolated PostgreSQL instance with no application
   connected. Point the libpq environment variables to that instance and verify them
   privately. Never use the production database as a restore target.
3. Restore using the actual archive path and the new database name.

```powershell
& 'C:\Program Files\PostgreSQL\16\bin\pg_restore.exe' --no-password --exit-on-error --single-transaction --no-owner --no-acl --dbname pizza_logs_restore_check 'D:\Private Backups\Pizza Logs\ACTUAL-BACKUP\database.dump'
```

The restore command skips original owner and grant restoration. The restoring role owns the restored
objects. Role provisioning, extensions, server configuration and application secrets
need their own recovery plan.

4. Compare migration history, schema, row counts, constraints, representative
   reports and numeric totals. The existing database-evidence capture/compare helper
   can compare private snapshots. Capture a quiescent source when making an exact
   comparison, since normal writes after the dump legitimately change the source.
5. Check sequences and foreign keys. Record elapsed restore time and the newest
   recovered data. Protect any private evidence files outside Git.
6. Keep restored administration inaccessible. Follow
   [post-restore admin recovery](admin-access.md#restoring-a-backup) before enabling it.
   Cleanup of real restored data needs an approved exact target.

## Optional weekly scheduling

Scheduling is disabled by default. Run and inspect a successful manual backup and
isolated restore before adding a schedule. On Windows, the owner can create a Task
Scheduler task for their own account with a weekly trigger and a private PowerShell
wrapper. That wrapper sets the four non-secret connection fields and `PGPASSFILE`,
then runs the command above from a retained checkout. Keep the wrapper outside Git.
Set the task to avoid overlapping instances and record its exit code. Disable the
task to pause backups. No task is created by installation, tests or this utility.

## Synthetic acceptance and owner checklist

The opt-in integration test requires a dedicated disposable PostgreSQL cluster
bound to loopback, with a `synthetic_backup` role and no real data. It creates two
uniquely named databases, populates synthetic rows, runs native dump and restore,
compares evidence, tests sequence and foreign-key behavior, then drops only those
two databases. It never uses `DATABASE_URL`.

```powershell
$env:LOCAL_BACKUP_TEST_ACK = 'synthetic-only'
$env:LOCAL_BACKUP_TEST_PG_BIN = 'C:\Program Files\PostgreSQL\16\bin'
$env:LOCAL_BACKUP_TEST_PORT = '56487'
$env:TEST_BACKUP_TMP = 'D:\Temporary Backup Tests'
npx tsx --test tests/local-backup.test.ts tests/local-backup.integration.test.ts
```

The integration test skips unless explicitly enabled. Unit tests cover failures,
interruption, retention, metadata, tampering, locks, identity and path boundaries.

- [ ] Approve the real-data resource estimate and any additional cost.
- [ ] Review destination permissions, encryption and private credentials.
- [ ] Complete and inspect a manual backup and integrity check.
- [ ] Restore privately into an isolated empty database and compare evidence.
- [ ] Record recovery time and backup age before choosing a recovery target.
- [ ] Enable a local schedule only if wanted and monitor its exit status.

The synthetic test proves the utility on a fixture. Production backups, provider
recovery coverage and real-data recovery objectives remain owner acceptance work.
