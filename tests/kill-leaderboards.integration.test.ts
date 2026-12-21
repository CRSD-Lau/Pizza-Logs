import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type Prisma } from "../generated/prisma/client";
import { getKillLeaderboards } from "../lib/kill-leaderboards";
import type { DifficultyFilterValue } from "../lib/difficulty-filter";

const connection = process.env.TEST_DATABASE_URL;

test("PostgreSQL kill leaderboards preserve identity, filters, best attempts and limits", {
  skip: connection ? false : "Set TEST_DATABASE_URL to a dedicated local PostgreSQL test database",
}, async t => {
  const url = new URL(connection!);
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname), "Requires a local test database");
  const schema = `kill_leaderboard_test_${randomUUID().replaceAll("-", "")}`;
  url.searchParams.set("schema", schema);
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: connection! }, { schema }) });
  const bosses = ["contracts", "bulk", "empty", "outside"].map(id => ({
    id, name: `Synthetic ${id}`, slug: `synthetic-${id}`, raid: "Synthetic", raidSlug: "synthetic",
  }));
  const [contracts, bulk, empty, outside] = bosses;
  const players: Prisma.PlayerCreateManyInput[] = [];
  const encounters: Prisma.EncounterCreateManyInput[] = [];
  const participants: Prisma.ParticipantCreateManyInput[] = [];
  function player(id: string, name = id, realmId: string | null = "realm-a", playerClass: string | null = "MAGE") {
    players.push({ id, name, realmId, class: playerClass });
  }
  function attempt(id: string, playerId: string, dps: number, hps: number, options: {
    bossId?: string; uploadId?: string; difficulty?: string; outcome?: "KILL" | "WIPE" | "UNKNOWN";
    role?: "DPS" | "HEALER" | "TANK" | "UNKNOWN"; spec?: string; durationSeconds?: number;
  } = {}) {
    const startedAt = new Date(Date.UTC(2026, 8, 1, 0, 0, encounters.length));
    encounters.push({
      id: `encounter-${id}`, fingerprint: id, bossId: options.bossId ?? contracts.id,
      uploadId: options.uploadId ?? "upload-a", difficulty: options.difficulty ?? "10N",
      outcome: options.outcome ?? "KILL", durationSeconds: options.durationSeconds ?? 60,
      startedAt, endedAt: new Date(startedAt.getTime() + 60_000),
    });
    participants.push({
      id, playerId, encounterId: `encounter-${id}`, dps, hps,
      role: options.role ?? "UNKNOWN", spec: options.spec,
      // Stored rates are authoritative. Totals, absorbs and JSON do not rank players.
      totalDamage: 1, totalHealing: 2, aps: 1_000_000,
      spellBreakdown: { synthetic: { damage: 1, healing: 2, hits: 1 } },
    });
  }
  player("p-a", "Shared", "realm-b", "PRIEST");
  player("p-b", "Shared", "realm-a", "WARRIOR");
  player("p-null-a", "UnknownRealm", null, null);
  player("p-null-b", "UnknownRealm", null, null);
  player("p-zero");
  player("p-small");
  player("p-wipe");
  player("p-unknown-outcome");
  player("p-unknown-difficulty");
  player("p-other-realm");
  player("p-negative");
  // Insert the larger participant ID first. Equal rates must select the smaller ID,
  // even though that encounter is later and has a different difficulty and spec.
  attempt("z-tie", "p-a", 900, 120, { role: "HEALER", spec: "Discipline" });
  attempt("a-tie", "p-a", 900, 130, { difficulty: "25H", role: "DPS", spec: "Shadow" });
  attempt("healing-best", "p-a", 10, 950, { role: "TANK", spec: "Synthetic" });
  attempt("other-player-tie", "p-b", 900, 950, { role: "DPS" });
  attempt("null-a", "p-null-a", 80, 180);
  attempt("null-b", "p-null-b", 70, 170);
  attempt("zero", "p-zero", 0, 100);
  attempt("small", "p-small", 0.5, 100.5, { durationSeconds: 1 });
  attempt("wipe", "p-wipe", 999_999, 999_999, { outcome: "WIPE" });
  attempt("unknown-outcome", "p-unknown-outcome", 999_999, 999_999, { outcome: "UNKNOWN" });
  attempt("unknown-difficulty", "p-unknown-difficulty", 60, 160, { difficulty: "UNKNOWN" });
  attempt("other-realm", "p-other-realm", 800, 850, { uploadId: "upload-b" });
  attempt("negative", "p-negative", -1, -1);
  // The same player can independently lead another boss without leaking that kill.
  attempt("outside", "p-a", 1_000_000, 1_000_000, { bossId: outside.id });
  for (let index = 0; index < 30; index++) {
    const id = `bulk-${String(index).padStart(2, "0")}`;
    player(id);
    attempt(id, id, 1000 - index, 2000 - index, { bossId: bulk.id });
  }
  for (let index = 0; index < 40; index++) {
    attempt(`repeat-${index}`, "bulk-00", 1001 + index, 2001 + index, { bossId: bulk.id });
  }

  try {
    execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], {
      env: { ...process.env, DATABASE_URL: url.toString() }, stdio: "pipe", timeout: 60_000,
    });
    await db.realm.createMany({ data: ["a", "b"].map(id => ({ id: `realm-${id}`, name: `Synthetic ${id}`, host: "test" })) });
    await db.boss.createMany({ data: bosses });
    await db.upload.createMany({ data: ["a", "b"].map(id => ({
      id: `upload-${id}`, filename: "synthetic.txt", fileHash: `synthetic-${id}`,
      fileSize: 1, realmId: `realm-${id}`, status: "DONE",
    })) });
    await db.player.createMany({ data: players });
    await db.encounter.createMany({ data: encounters });
    await db.participant.createMany({ data: participants });

    await db.$transaction(async tx => {
      // Only this generated schema is visible to the helper's unqualified SQL.
      await tx.$executeRawUnsafe(`SET LOCAL search_path TO "${schema}"`);
      const selected = [empty, bulk, contracts];
      await t.test("matches the deterministic ORM contract across difficulty and upload realm filters", async () => {
        for (const difficulty of ["all", "10N", "25H", "UNKNOWN"] as const satisfies readonly DifficultyFilterValue[]) {
          for (const realmId of [undefined, "realm-a", "realm-b", "missing", "' OR 1=1 --"]) {
            for (const limit of [10, 25] as const) {
              const actual = await getKillLeaderboards(tx, selected, difficulty, realmId, limit);
              const expected = await Promise.all(selected.map(async boss => {
                const entries = async (metric: "dps" | "hps") => {
                  const rows = await tx.participant.findMany({
                    where: {
                      [metric]: { gt: metric === "dps" ? 0 : 100 },
                      encounter: { bossId: boss.id, outcome: "KILL",
                        ...(difficulty === "all" ? {} : { difficulty }),
                        ...(realmId ? { upload: { realmId } } : {}),
                      },
                    },
                    orderBy: [{ [metric]: "desc" }, { playerId: "asc" }, { id: "asc" }],
                    distinct: ["playerId"], take: limit,
                    include: { player: true, encounter: true },
                  });
                  return rows.map((row, index) => ({
                    rank: index + 1, playerName: row.player.name, realmId: row.player.realmId,
                    class: row.player.class, value: row[metric], bossName: boss.name, bossSlug: boss.slug,
                    difficulty: row.encounter.difficulty, encounterId: row.encounterId,
                    date: row.encounter.startedAt.toISOString(),
                  }));
                };
                return { boss, dpsEntries: await entries("dps"), hpsEntries: await entries("hps") };
              }));
              assert.deepEqual(actual, expected, JSON.stringify({ difficulty, realmId, limit }));
            }
          }
        }
      });
      await t.test("keeps independent metric bests, stable ties and the winning encounter metadata", async () => {
        const [board] = await getKillLeaderboards(tx, [contracts], "all", "realm-a", 25);
        assert.deepEqual(board.dpsEntries.slice(0, 2).map(row => [row.rank, row.playerName, row.realmId, row.encounterId]), [
          [1, "Shared", "realm-b", "encounter-a-tie"],
          [2, "Shared", "realm-a", "encounter-other-player-tie"],
        ]);
        assert.equal(board.dpsEntries[0].difficulty, "25H");
        assert.equal(board.dpsEntries[0].date, "2026-09-01T00:00:01.000Z");
        assert.equal(board.dpsEntries[0].class, "PRIEST");
        assert.deepEqual(board.hpsEntries.slice(0, 2).map(row => [row.rank, row.value, row.encounterId]), [
          [1, 950, "encounter-healing-best"], [2, 950, "encounter-other-player-tie"],
        ]);
        assert.equal(board.dpsEntries.filter(row => row.playerName === "UnknownRealm").length, 2);
        assert.ok(board.dpsEntries.filter(row => row.playerName === "UnknownRealm").every(row => row.realmId === null && row.class === null));
      });
      await t.test("uses strict thresholds, every role, unknown difficulty and short kills", async () => {
        const [board] = await getKillLeaderboards(tx, [contracts], "all", "realm-a", 25);
        assert.deepEqual(board.dpsEntries.map(row => row.value), [900, 900, 80, 70, 60, 0.5]);
        assert.deepEqual(board.hpsEntries.map(row => row.value), [950, 950, 180, 170, 160, 100.5]);
        const [unknown] = await getKillLeaderboards(tx, [contracts], "UNKNOWN", undefined, 25);
        assert.deepEqual(unknown.dpsEntries.map(row => row.encounterId), ["encounter-unknown-difficulty"]);
      });
      await t.test("caps unique players after their best attempts at both page limits", async () => {
        for (const limit of [10, 25] as const) {
          const [board] = await getKillLeaderboards(tx, [bulk], "all", undefined, limit);
          for (const metric of ["dpsEntries", "hpsEntries"] as const) {
            assert.equal(board[metric].length, limit);
            assert.deepEqual(board[metric].map(row => row.playerName), Array.from({ length: limit }, (_, index) => `bulk-${String(index).padStart(2, "0")}`));
            assert.deepEqual(board[metric].map(row => row.rank), Array.from({ length: limit }, (_, index) => index + 1));
            assert.equal(board[metric][0].encounterId, "encounter-repeat-39");
          }
          assert.equal(board.dpsEntries[0].value, 1040);
          assert.equal(board.hpsEntries[0].value, 2040);
        }
      });
      await t.test("retains boss order and empty boards and parameterizes boss IDs", async () => {
        assert.deepEqual(await getKillLeaderboards(tx, [], "all", undefined, 10), []);
        const board = await getKillLeaderboards(tx, selected, "all", undefined, 10);
        assert.deepEqual(board.map(row => row.boss.id), ["empty", "bulk", "contracts"]);
        assert.deepEqual(board[0], { boss: empty, dpsEntries: [], hpsEntries: [] });
        assert.ok(board.every(row => [...row.dpsEntries, ...row.hpsEntries].every(entry => entry.encounterId !== "encounter-outside")));
        const hostile = { id: "' OR 1=1 --", name: "Missing", slug: "missing" };
        assert.deepEqual(await getKillLeaderboards(tx, [hostile], "all", undefined, 10), [
          { boss: hostile, dpsEntries: [], hpsEntries: [] },
        ]);
      });
    }, { timeout: 60_000 });
  } finally {
    try {
      // The identifier is generated locally and can never identify another schema.
      await db.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    } finally {
      await db.$disconnect();
    }
  }
});
