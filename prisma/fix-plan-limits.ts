import "dotenv/config";
import { Pool } from "pg";

/**
 * Align plan card limits with the final decision (2026-12-31):
 *   Lite 1, Starter 3, Growth 15, Business 50, Enterprise unlimited (9999).
 *
 * - Updates plan_configs.max_cards to the decided limit and fixes any
 *   card-count stated in plan_configs.description.
 * - Raises tenants.max_cards to at least their plan limit. Never lowers a
 *   tenant who was granted more than the plan limit.
 * - Prices are NOT touched.
 * - ONE-TIME: guarded by a marker row in one_time_fixes
 *   ('fix-plan-limits-2026-12-31'). Once applied, later runs (e.g. from the
 *   start script on every deploy/restart) exit immediately after one fast
 *   marker check. --dry-run never writes the marker.
 *
 * Usage (staging/deploy time, dry-run first):
 *   npx tsx prisma/fix-plan-limits.ts --dry-run
 *   npx tsx prisma/fix-plan-limits.ts
 */

const PLAN_CARD_LIMITS: Record<string, number> = {
  LITE: 1,
  STARTER: 3,
  GROWTH: 15,
  BUSINESS: 50,
  ENTERPRISE: 9999, // unlimited convention used in seed.ts
};

function fixDescription(plan: string, description: string | null): string | null {
  if (!description) return description;
  const limit = PLAN_CARD_LIMITS[plan];
  if (plan === "ENTERPRISE") {
    // Replace a numeric card count with "unlimited cards".
    return description.replace(/\b\d+\s+(NFC\s+)?cards\b/gi, "unlimited cards");
  }
  const noun = limit === 1 ? "card" : "cards";
  return description.replace(
    /\b\d+\s+(NFC\s+)?cards?\b/gi,
    (_match, nfc: string | undefined) => `${limit} ${nfc ?? ""}${noun}`,
  );
}

export async function fixPlanLimits(dryRun: boolean): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set; refusing to guess a database.");
  }
  const pool = new Pool({ connectionString });
  const client = await pool.connect();
  const prefix = dryRun ? "[dry-run] would" : "✅";
  try {
    // One-time guard: fast marker check so start-script runs after the
    // first application are a no-op.
    if (!dryRun) {
      await client.query(
        `CREATE TABLE IF NOT EXISTS one_time_fixes (
           name TEXT PRIMARY KEY,
           applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
         )`,
      );
      const marker = await client.query(
        `SELECT 1 FROM one_time_fixes WHERE name = $1`,
        ["fix-plan-limits-2026-12-31"],
      );
      if (marker.rowCount) {
        console.log("✔ Plan card limits fix already applied once; skipping.");
        return;
      }
    }
    console.log(dryRun ? "🔍 Dry run — no changes will be written." : "🛠️ Applying plan card limits…");

    // 1. plan_configs
    const configs = await client.query(
      `SELECT plan::text AS plan, max_cards, description FROM plan_configs ORDER BY plan`,
    );
    for (const row of configs.rows as Array<{ plan: string; max_cards: number; description: string | null }>) {
      const limit = PLAN_CARD_LIMITS[row.plan];
      if (limit === undefined) {
        console.log(`⚠️ Skipping unknown plan ${row.plan} (max_cards=${row.max_cards}).`);
        continue;
      }
      const newDescription = fixDescription(row.plan, row.description);
      if (row.max_cards === limit && newDescription === row.description) {
        console.log(`✔ ${row.plan}: already ${limit} cards.`);
        continue;
      }
      console.log(
        `${prefix} set ${row.plan} max_cards ${row.max_cards} -> ${limit}` +
          (newDescription !== row.description ? ` and description "${row.description}" -> "${newDescription}"` : ""),
      );
      if (!dryRun) {
        await client.query(
          `UPDATE plan_configs SET max_cards = $1, description = $2, updated_at = NOW() WHERE plan = $3::"TenantPlan"`,
          [limit, newDescription, row.plan],
        );
      }
    }

    // 2. tenants: raise only, never lower.
    for (const [plan, limit] of Object.entries(PLAN_CARD_LIMITS)) {
      const below = await client.query(
        `SELECT name, max_cards FROM tenants WHERE plan = $1::"TenantPlan" AND max_cards < $2 ORDER BY name`,
        [plan, limit],
      );
      for (const t of below.rows as Array<{ name: string; max_cards: number }>) {
        console.log(`${prefix} raise tenant "${t.name}" (${plan}) max_cards ${t.max_cards} -> ${limit}`);
      }
      if (!dryRun && below.rowCount) {
        await client.query(
          `UPDATE tenants SET max_cards = $2, updated_at = NOW() WHERE plan = $1::"TenantPlan" AND max_cards < $2`,
          [plan, limit],
        );
      }
    }

    if (!dryRun) {
      await client.query(
        `INSERT INTO one_time_fixes (name) VALUES ($1) ON CONFLICT (name) DO NOTHING`,
        ["fix-plan-limits-2026-12-31"],
      );
    }
    console.log(dryRun ? "🔍 Dry run complete." : "✅ Plan card limits aligned (one-time fix recorded).");
  } finally {
    client.release();
    await pool.end();
  }
}

if (require.main === module || process.argv[1]?.endsWith("fix-plan-limits.ts")) {
  fixPlanLimits(process.argv.includes("--dry-run")).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
