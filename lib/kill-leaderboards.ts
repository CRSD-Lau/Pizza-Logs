import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import type { DifficultyFilterValue } from "@/lib/difficulty-filter";

type Boss = { id: string; name: string; slug: string };
type KillRow = {
  bossId: string;
  metric: "dps" | "hps";
  value: number;
  playerName: string;
  realmId: string | null;
  class: string | null;
  encounterId: string;
  difficulty: string;
  startedAt: Date;
};

type KillEntry = Omit<KillRow, "bossId" | "metric" | "startedAt"> & {
  rank: number;
  bossName: string;
  bossSlug: string;
  date: string;
};

export async function getKillLeaderboards<T extends Boss>(
  database: Pick<PrismaClient, "$queryRaw">,
  bosses: T[],
  difficulty: DifficultyFilterValue,
  realmId: string | undefined,
  limit: 10 | 25,
) {
  const boards = bosses.map(boss => ({ boss, dpsEntries: [] as KillEntry[], hpsEntries: [] as KillEntry[] }));
  if (!boards.length) return boards;

  // Rank only narrow rows. A player's best damage and best healing can be on
  // different kills. Resolve ties like /api/leaderboard before applying the cap.
  const rows = await database.$queryRaw<KillRow[]>(Prisma.sql`
    WITH best AS (
      SELECT DISTINCT ON (e."bossId", m.metric, p."playerId")
        e."bossId", m.metric, p."playerId", p."encounterId", m.value
      FROM encounters e
      JOIN participants p ON p."encounterId" = e.id
      ${realmId ? Prisma.sql`JOIN uploads u ON u.id = e."uploadId" AND u."realmId" = ${realmId}` : Prisma.empty}
      CROSS JOIN LATERAL (VALUES ('dps', p.dps, 0), ('hps', p.hps, 100)) AS m(metric, value, threshold)
      WHERE e.outcome = 'KILL' AND m.value > m.threshold
        AND e."bossId" IN (${Prisma.join(bosses.map(boss => boss.id))})
        ${difficulty === "all" ? Prisma.empty : Prisma.sql`AND e.difficulty = ${difficulty}`}
      ORDER BY e."bossId", m.metric, p."playerId", m.value DESC, p.id
    ), ranked AS (
      SELECT *, row_number() OVER (
        PARTITION BY "bossId", metric ORDER BY value DESC, "playerId"
      ) AS position FROM best
    )
    SELECT r."bossId", r.metric, r.value, r."encounterId", e.difficulty, e."startedAt",
           player.name AS "playerName", player.class, player."realmId"
    FROM ranked r
    JOIN players player ON player.id = r."playerId"
    JOIN encounters e ON e.id = r."encounterId"
    WHERE r.position <= ${limit}
    ORDER BY r."bossId", r.metric, r.position
  `);

  const byId = new Map(boards.map(board => [board.boss.id, board]));
  for (const { bossId, metric, startedAt, ...record } of rows) {
    const board = byId.get(bossId)!;
    const entries = metric === "dps" ? board.dpsEntries : board.hpsEntries;
    entries.push({
      ...record,
      rank: entries.length + 1,
      bossName: board.boss.name,
      bossSlug: board.boss.slug,
      date: startedAt.toISOString(),
    });
  }
  return boards;
}
