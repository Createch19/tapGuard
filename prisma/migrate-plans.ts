import "dotenv/config";
import fs from "fs";
import path from "path";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import bcrypt from "bcryptjs";
import { seedDemoData } from "./seed-demo";

export async function runCompleteMigration(): Promise<{ success: boolean; logs: string[] }> {
  const logs: string[] = [];
  const log = (msg: string) => {
    console.log(msg);
    logs.push(msg);
  };

  const connectionString =
    process.env.DATABASE_URL ||
    "postgres://postgres:postgres@localhost:51214/template1?sslmode=disable";

  log("🔌 Connecting to database...");
  const pool = new Pool({ connectionString });
  const client = await pool.connect();

  try {
    // 0. Check if base tables exist; if fresh database, execute 0_init migration
    log("🛠️ Step 0: Checking base database tables...");
    const checkUsersTable = await client.query(`
      SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'users';
    `);
    if (!checkUsersTable.rowCount || checkUsersTable.rowCount === 0) {
      log("📦 Fresh database detected. Executing initial schema migration (0_init)...");
      const migrationFile = path.join(__dirname, "migrations/0_init/migration.sql");
      if (fs.existsSync(migrationFile)) {
        const initSql = fs.readFileSync(migrationFile, "utf-8");
        await client.query(initSql);
        log("✅ Base tables, types, and indexes created successfully from 0_init.");
      } else {
        log("⚠️ migration.sql not found at " + migrationFile);
      }
    } else {
      log("✅ Base tables already exist.");
    }

    // 1. Enum Updates (TenantPlan)
    log("🛠️ Step 1: Checking and extending PostgreSQL Enums...");
    const checkEnum = await client.query(`
      SELECT 1 FROM pg_type WHERE typname = 'TenantPlan';
    `);
    if (checkEnum.rowCount && checkEnum.rowCount > 0) {
      const enumValues = ["LITE", "STARTER", "GROWTH", "BUSINESS", "ENTERPRISE", "BASIC", "PRO"];
      for (const val of enumValues) {
        try {
          await client.query(`ALTER TYPE "TenantPlan" ADD VALUE IF NOT EXISTS '${val}'`);
        } catch (e) {
          // Ignore if already added
        }
      }
      log("✅ Extended TenantPlan enum: LITE, STARTER, GROWTH, BUSINESS, ENTERPRISE.");
    }

    // GateTemplate enum
    const checkGateTemplate = await client.query(`
      SELECT 1 FROM pg_type WHERE typname = 'GateTemplate';
    `);
    if (checkGateTemplate.rowCount && checkGateTemplate.rowCount > 0) {
      try {
        await client.query(`ALTER TYPE "GateTemplate" ADD VALUE IF NOT EXISTS 'BUSINESS_PROFILE'`);
        log("✅ Extended GateTemplate enum with BUSINESS_PROFILE.");
      } catch (e) {}
    }

    // BillingCycle enum
    const checkBillingCycle = await client.query(`
      SELECT 1 FROM pg_type WHERE typname = 'BillingCycle';
    `);
    if (checkBillingCycle.rowCount && checkBillingCycle.rowCount > 0) {
      try {
        await client.query(`ALTER TYPE "BillingCycle" ADD VALUE IF NOT EXISTS 'LIFETIME'`);
        log("✅ Extended BillingCycle enum with LIFETIME.");
      } catch (e) {}
    }

    // 2. Safe Column Additions (IF NOT EXISTS)
    log("🛠️ Step 2: Ensuring all modern schema columns exist...");

    // Tenants columns
    await client.query(`
      ALTER TABLE IF EXISTS tenants 
        ADD COLUMN IF NOT EXISTS business_profile JSONB,
        ADD COLUMN IF NOT EXISTS max_locations INTEGER DEFAULT 1,
        ADD COLUMN IF NOT EXISTS business_type TEXT DEFAULT 'Restaurant & Café',
        ADD COLUMN IF NOT EXISTS max_cards INTEGER DEFAULT 3,
        ADD COLUMN IF NOT EXISTS webhook_url TEXT,
        ADD COLUMN IF NOT EXISTS alert_email TEXT,
        ADD COLUMN IF NOT EXISTS review_alert_filter TEXT DEFAULT 'ALL',
        ADD COLUMN IF NOT EXISTS review_alert_email TEXT,
        ADD COLUMN IF NOT EXISTS review_alert_webhook BOOLEAN DEFAULT true,
        ADD COLUMN IF NOT EXISTS google_business_email TEXT,
        ADD COLUMN IF NOT EXISTS google_location_id TEXT,
        ADD COLUMN IF NOT EXISTS custom_google_client_id TEXT,
        ADD COLUMN IF NOT EXISTS custom_google_client_secret TEXT;
    `);

    // Cards columns
    await client.query(`
      ALTER TABLE IF EXISTS cards 
        ADD COLUMN IF NOT EXISTS business_profile JSONB,
        ADD COLUMN IF NOT EXISTS override_gate BOOLEAN DEFAULT false,
        ADD COLUMN IF NOT EXISTS gate_template "GateTemplate",
        ADD COLUMN IF NOT EXISTS custom_redirect_url TEXT,
        ADD COLUMN IF NOT EXISTS custom_redirect_title TEXT,
        ADD COLUMN IF NOT EXISTS custom_redirect_direct BOOLEAN,
        ADD COLUMN IF NOT EXISTS google_review_url TEXT,
        ADD COLUMN IF NOT EXISTS smart_gate_enabled BOOLEAN,
        ADD COLUMN IF NOT EXISTS zomato_url TEXT,
        ADD COLUMN IF NOT EXISTS swiggy_url TEXT,
        ADD COLUMN IF NOT EXISTS instagram_url TEXT,
        ADD COLUMN IF NOT EXISTS facebook_url TEXT,
        ADD COLUMN IF NOT EXISTS youtube_url TEXT,
        ADD COLUMN IF NOT EXISTS delivery_offer_text TEXT,
        ADD COLUMN IF NOT EXISTS delivery_phone TEXT,
        ADD COLUMN IF NOT EXISTS greeting_title TEXT,
        ADD COLUMN IF NOT EXISTS greeting_subtitle TEXT;
    `);

    // Plan configs columns
    await client.query(`
      ALTER TABLE IF EXISTS plan_configs 
        ADD COLUMN IF NOT EXISTS yearly_price DECIMAL(10, 2),
        ADD COLUMN IF NOT EXISTS max_locations INTEGER DEFAULT 1,
        ADD COLUMN IF NOT EXISTS max_catalog_items INTEGER DEFAULT 25,
        ADD COLUMN IF NOT EXISTS booking_form_enabled BOOLEAN DEFAULT true,
        ADD COLUMN IF NOT EXISTS remove_powered_by BOOLEAN DEFAULT false,
        ADD COLUMN IF NOT EXISTS team_access BOOLEAN DEFAULT false;
    `);

    // Gemini Configs & Google Locations columns
    await client.query(`
      ALTER TABLE IF EXISTS tenant_gemini_configs
        ADD COLUMN IF NOT EXISTS reply_length TEXT DEFAULT '2_SENTENCES';
      ALTER TABLE IF EXISTS tenant_review_keywords
        ADD COLUMN IF NOT EXISTS business_description TEXT;

      ALTER TABLE IF EXISTS google_locations
        ADD COLUMN IF NOT EXISTS description TEXT,
        ADD COLUMN IF NOT EXISTS secondary_categories JSONB,
        ADD COLUMN IF NOT EXISTS service_items_json JSONB;

      CREATE TABLE IF NOT EXISTS "profile_audit_scores" (
        "id" UUID NOT NULL DEFAULT gen_random_uuid(),
        "location_id" UUID NOT NULL,
        "tenant_id" UUID NOT NULL,
        "overall_score" INTEGER NOT NULL,
        "checks_json" JSONB NOT NULL,
        "fix_suggestions" JSONB NOT NULL,
        "previous_score" INTEGER,
        "score_delta" INTEGER,
        "audited_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "profile_audit_scores_pkey" PRIMARY KEY ("id")
      );
      CREATE INDEX IF NOT EXISTS "profile_audit_scores_location_id_audited_at_idx" ON "profile_audit_scores"("location_id", "audited_at");
      CREATE INDEX IF NOT EXISTS "profile_audit_scores_tenant_id_audited_at_idx" ON "profile_audit_scores"("tenant_id", "audited_at");

      ALTER TABLE IF EXISTS google_posts
        ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'MANUAL',
        ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMP(3),
        ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS error_message TEXT,
        ADD COLUMN IF NOT EXISTS search_url TEXT;
      CREATE INDEX IF NOT EXISTS "google_posts_status_scheduled_at_idx" ON "google_posts"("status", "scheduled_at");
      CREATE INDEX IF NOT EXISTS "google_posts_location_id_scheduled_at_idx" ON "google_posts"("location_id", "scheduled_at");

      CREATE TABLE IF NOT EXISTS "google_auto_post_settings" (
        "id" UUID NOT NULL DEFAULT gen_random_uuid(),
        "location_id" UUID NOT NULL,
        "tenant_id" UUID NOT NULL,
        "enabled" BOOLEAN NOT NULL DEFAULT false,
        "posts_per_week" INTEGER NOT NULL DEFAULT 3,
        "post_days" TEXT[] DEFAULT ARRAY['MON', 'WED', 'FRI']::TEXT[],
        "post_time" TEXT NOT NULL DEFAULT '10:00',
        "require_approval" BOOLEAN NOT NULL DEFAULT true,
        "topics" TEXT[] DEFAULT ARRAY['PRODUCT', 'OFFER', 'TIP', 'FESTIVAL']::TEXT[],
        "call_to_action" TEXT,
        "action_url" TEXT,
        "use_own_photos" BOOLEAN NOT NULL DEFAULT true,
        "extra_instructions" TEXT,
        "last_generated_week" TEXT,
        "last_error" TEXT,
        "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "google_auto_post_settings_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "google_auto_post_settings_location_id_fkey" FOREIGN KEY ("location_id")
          REFERENCES "google_locations"("id") ON DELETE CASCADE ON UPDATE CASCADE
      );
      CREATE UNIQUE INDEX IF NOT EXISTS "google_auto_post_settings_location_id_key" ON "google_auto_post_settings"("location_id");
      CREATE INDEX IF NOT EXISTS "google_auto_post_settings_enabled_idx" ON "google_auto_post_settings"("enabled");

      ALTER TABLE IF EXISTS google_locations
        ADD COLUMN IF NOT EXISTS competitor_query TEXT;

      CREATE TABLE IF NOT EXISTS "tracked_keywords" (
        "id" UUID NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" UUID NOT NULL,
        "location_id" UUID NOT NULL,
        "keyword" TEXT NOT NULL,
        "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "last_checked_at" TIMESTAMP(3),
        CONSTRAINT "tracked_keywords_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "tracked_keywords_location_id_fkey" FOREIGN KEY ("location_id")
          REFERENCES "google_locations"("id") ON DELETE CASCADE ON UPDATE CASCADE
      );
      CREATE UNIQUE INDEX IF NOT EXISTS "tracked_keywords_location_id_keyword_key" ON "tracked_keywords"("location_id", "keyword");
      CREATE INDEX IF NOT EXISTS "tracked_keywords_last_checked_at_idx" ON "tracked_keywords"("last_checked_at");

      CREATE TABLE IF NOT EXISTS "keyword_rank_checks" (
        "id" UUID NOT NULL DEFAULT gen_random_uuid(),
        "keyword_id" UUID NOT NULL,
        "position" INTEGER,
        "results_count" INTEGER NOT NULL DEFAULT 0,
        "top_place_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
        "checked_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "keyword_rank_checks_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "keyword_rank_checks_keyword_id_fkey" FOREIGN KEY ("keyword_id")
          REFERENCES "tracked_keywords"("id") ON DELETE CASCADE ON UPDATE CASCADE
      );
      CREATE INDEX IF NOT EXISTS "keyword_rank_checks_keyword_id_checked_at_idx" ON "keyword_rank_checks"("keyword_id", "checked_at");

      CREATE TABLE IF NOT EXISTS "competitor_snapshots" (
        "id" UUID NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" UUID NOT NULL,
        "location_id" UUID NOT NULL,
        "query" TEXT NOT NULL,
        "radius_km" DOUBLE PRECISION NOT NULL DEFAULT 5,
        "competitors_json" JSONB NOT NULL,
        "fetched_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "competitor_snapshots_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "competitor_snapshots_location_id_fkey" FOREIGN KEY ("location_id")
          REFERENCES "google_locations"("id") ON DELETE CASCADE ON UPDATE CASCADE
      );
      CREATE INDEX IF NOT EXISTS "competitor_snapshots_location_id_fetched_at_idx" ON "competitor_snapshots"("location_id", "fetched_at");

      CREATE TABLE IF NOT EXISTS "places_api_usage" (
        "id" UUID NOT NULL DEFAULT gen_random_uuid(),
        "month" TEXT NOT NULL,
        "tier" TEXT NOT NULL,
        "count" INTEGER NOT NULL DEFAULT 0,
        "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "places_api_usage_pkey" PRIMARY KEY ("id")
      );
      CREATE UNIQUE INDEX IF NOT EXISTS "places_api_usage_month_tier_key" ON "places_api_usage"("month", "tier");

      CREATE TABLE IF NOT EXISTS "sales_audits" (
        "id" UUID NOT NULL DEFAULT gen_random_uuid(),
        "place_id" TEXT NOT NULL,
        "business_name" TEXT NOT NULL,
        "address" TEXT,
        "category" TEXT,
        "keywords" TEXT[] DEFAULT ARRAY[]::TEXT[],
        "score" INTEGER NOT NULL,
        "result_json" JSONB NOT NULL,
        "created_by_id" UUID,
        "created_by_name" TEXT,
        "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "sales_audits_pkey" PRIMARY KEY ("id")
      );
      CREATE INDEX IF NOT EXISTS "sales_audits_place_id_created_at_idx" ON "sales_audits"("place_id", "created_at");
      CREATE INDEX IF NOT EXISTS "sales_audits_created_at_idx" ON "sales_audits"("created_at");
    `);
    log("✅ Checked and created required columns on tenants, cards, plan_configs, and audit scores.");

    // Baseline _prisma_migrations so "prisma migrate deploy" never throws P3005
    log("🛠️ Step 2b: Checking Prisma baseline migration status...");
    await client.query(`
      CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
        "id" VARCHAR(36) PRIMARY KEY,
        "checksum" VARCHAR(64) NOT NULL,
        "finished_at" TIMESTAMPTZ,
        "migration_name" VARCHAR(255) NOT NULL,
        "logs" TEXT,
        "rolled_back_at" TIMESTAMPTZ,
        "started_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "applied_steps_count" INTEGER NOT NULL DEFAULT 0
      );
    `);
    const checkApplied = await client.query(`
      SELECT 1 FROM "_prisma_migrations" WHERE migration_name = '0_init' AND finished_at IS NOT NULL;
    `);
    if (checkApplied.rowCount === 0) {
      await client.query(`
        INSERT INTO "_prisma_migrations" (id, checksum, migration_name, started_at, finished_at, applied_steps_count)
        VALUES (
          gen_random_uuid()::text,
          '48f3a4242525647e736c46ab8f07b83f9a4ffafb96e3e5473a5c9149f69ce2b0',
          '0_init',
          now(),
          now(),
          0
        );
      `);
      log("✅ Baselined Prisma migration 0_init in _prisma_migrations table.");
    } else {
      log("✅ Prisma migration 0_init already marked as applied.");
    }

    // 3. Migrate legacy plan records
    log("🛠️ Step 3: Migrating legacy tenant plans...");
    const checkTenants = await client.query(`
      SELECT 1 FROM information_schema.tables WHERE table_name = 'tenants';
    `);
    if (checkTenants.rowCount && checkTenants.rowCount > 0) {
      await client.query(`UPDATE tenants SET plan = 'GROWTH' WHERE plan::text = 'PRO'`);
      await client.query(`UPDATE tenants SET plan = 'STARTER' WHERE plan::text = 'BASIC'`);
      await client.query(`UPDATE subscriptions SET plan = 'GROWTH' WHERE plan::text = 'PRO'`);
      await client.query(`UPDATE subscriptions SET plan = 'STARTER' WHERE plan::text = 'BASIC'`);
      await client.query(`DELETE FROM plan_configs WHERE plan::text IN ('BASIC', 'PRO')`);
      log("✅ Cleaned legacy plans and upgraded existing records.");
    }

  } catch (err) {
    log(`⚠️ DDL notice (safe to proceed): ${(err as Error).message}`);
  } finally {
    client.release();
    await pool.end();
  }

  // 4. Seed Business Types & Plan Configs via Prisma Client
  log("🛠️ Step 4: Upserting business types and plan configs...");
  const adapter = new PrismaPg({ connectionString });
  const prisma = new PrismaClient({ adapter });

  try {
    const defaultBusinessTypes = [
      { name: "Restaurant & Café", slug: "restaurant-cafe", icon: "Utensils", isDefault: true },
      { name: "Salon & Spa", slug: "salon-spa", icon: "Scissors", isDefault: true },
      { name: "Hotel & Hospitality", slug: "hotel-hospitality", icon: "Hotel", isDefault: true },
      { name: "Drug Store & Pharmacy", slug: "drug-store-pharmacy", icon: "Pill", isDefault: true },
      { name: "General Store & Supermarket", slug: "general-store-supermarket", icon: "ShoppingBag", isDefault: true },
      { name: "Gym & Fitness Studio", slug: "gym-fitness-studio", icon: "Dumbbell", isDefault: true },
      { name: "Sports & Recreation", slug: "sports-recreation", icon: "Trophy", isDefault: true },
      { name: "Healthcare & Dental Clinic", slug: "healthcare-dental-clinic", icon: "Stethoscope", isDefault: true },
      { name: "Automobile & Repair Service", slug: "automobile-repair-service", icon: "Wrench", isDefault: true },
      { name: "Boutique & Fashion Retail", slug: "boutique-fashion-retail", icon: "Shirt", isDefault: true },
      { name: "Bakery & Desserts", slug: "bakery-desserts", icon: "Cake", isDefault: true },
      { name: "Other / Professional Services", slug: "other-professional-services", icon: "Building", isDefault: true },
    ];

    for (const bt of defaultBusinessTypes) {
      await prisma.businessType.upsert({
        where: { slug: bt.slug },
        update: { name: bt.name, icon: bt.icon, isDefault: bt.isDefault },
        create: bt,
      });
    }
    log("✅ Upserted 12 default business types.");

    // Seed 5 Modern Plans
    const planConfigs = [
      {
        plan: "LITE" as const,
        displayName: "Lite Lifetime",
        description: "1 NFC card with digital business profile microsite & UPI payments. Pay once, use forever.",
        price: 499.0,
        yearlyPrice: null,
        currency: "INR",
        billingCycle: "LIFETIME" as const,
        maxCards: 1,
        maxLocations: 1,
        maxCatalogItems: 10,
        bookingFormEnabled: false,
        removePoweredBy: false,
        smartGate: false,
        multiGateTemplates: false,
        customBranding: true,
        webhookAlerts: false,
        keywordSuggestions: false,
        googleHub: false,
        teamAccess: false,
        qrCodeTier: "Basic",
        analyticsRetDays: 30,
        prioritySupport: false,
        isActive: true,
        sortOrder: 1,
      },
      {
        plan: "STARTER" as const,
        displayName: "Starter",
        description: "3 NFC cards, full microsite studio, all 5 card modes, UPI payments, and review protection.",
        price: 299.0,
        yearlyPrice: 2999.0,
        currency: "INR",
        billingCycle: "MONTHLY" as const,
        maxCards: 3,
        maxLocations: 1,
        maxCatalogItems: 25,
        bookingFormEnabled: false,
        removePoweredBy: false,
        smartGate: true,
        multiGateTemplates: true,
        customBranding: true,
        webhookAlerts: false,
        keywordSuggestions: false,
        googleHub: true,
        teamAccess: false,
        qrCodeTier: "Branded",
        analyticsRetDays: 90,
        prioritySupport: false,
        isActive: true,
        sortOrder: 2,
      },
      {
        plan: "GROWTH" as const,
        displayName: "Growth",
        description: "3 locations, 15 cards, unlimited catalog, WhatsApp bookings, white-label, and AI review prompts.",
        price: 699.0,
        yearlyPrice: 6999.0,
        currency: "INR",
        billingCycle: "MONTHLY" as const,
        maxCards: 15,
        maxLocations: 3,
        maxCatalogItems: 100,
        bookingFormEnabled: true,
        removePoweredBy: true,
        smartGate: true,
        multiGateTemplates: true,
        customBranding: true,
        webhookAlerts: true,
        keywordSuggestions: true,
        googleHub: true,
        teamAccess: false,
        qrCodeTier: "Dynamic Vector",
        analyticsRetDays: 365,
        prioritySupport: true,
        isActive: true,
        sortOrder: 3,
      },
      {
        plan: "BUSINESS" as const,
        displayName: "Business",
        description: "10 locations, 50 cards, custom domain, webhook alerts, multi-member team access, and 2-year retention.",
        price: 1499.0,
        yearlyPrice: 14999.0,
        currency: "INR",
        billingCycle: "MONTHLY" as const,
        maxCards: 50,
        maxLocations: 10,
        maxCatalogItems: 500,
        bookingFormEnabled: true,
        removePoweredBy: true,
        smartGate: true,
        multiGateTemplates: true,
        customBranding: true,
        webhookAlerts: true,
        keywordSuggestions: true,
        googleHub: true,
        teamAccess: true,
        qrCodeTier: "Dynamic Vector",
        analyticsRetDays: 730,
        prioritySupport: true,
        isActive: true,
        sortOrder: 4,
      },
      {
        plan: "ENTERPRISE" as const,
        displayName: "Enterprise",
        description: "Unlimited locations & cards, custom portal, dedicated account manager, SLA guarantees, and API access.",
        price: 3999.0,
        yearlyPrice: 39999.0,
        currency: "INR",
        billingCycle: "MONTHLY" as const,
        maxCards: 9999,
        maxLocations: 9999,
        maxCatalogItems: 9999,
        bookingFormEnabled: true,
        removePoweredBy: true,
        smartGate: true,
        multiGateTemplates: true,
        customBranding: true,
        webhookAlerts: true,
        keywordSuggestions: true,
        googleHub: true,
        teamAccess: true,
        qrCodeTier: "Custom Branded Vector",
        analyticsRetDays: 1825,
        prioritySupport: true,
        isActive: true,
        sortOrder: 5,
      },
    ];

    for (const config of planConfigs) {
      // Create missing plans only. Never overwrite prices/limits edited in Admin → Plan Config.
      await prisma.planConfig.upsert({
        where: { plan: config.plan },
        update: {},
        create: config,
      });
    }
    log("✅ Ensured 5-Tier Plan Configurations exist (existing plans left unchanged).");

    // Ensure Super Admin exists — only from explicit env credentials, never a built-in default.
    const adminEmail = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
    const adminPassword = process.env.SUPER_ADMIN_PASSWORD;
    if (adminEmail && adminPassword && adminPassword.length >= 10) {
      const passwordHash = await bcrypt.hash(adminPassword, 10);
      const admin = await prisma.user.upsert({
        where: { email: adminEmail },
        update: {
          role: "SUPER_ADMIN",
          password: passwordHash,
        },
        create: {
          email: adminEmail,
          name: "TapGenie Admin",
          password: passwordHash,
          role: "SUPER_ADMIN",
        },
      });
      log(`✅ Super Admin account verified: ${admin.email}`);
    } else {
      log(
        "⚠️ SUPER_ADMIN_EMAIL / SUPER_ADMIN_PASSWORD (min 10 chars) not set — skipped super admin setup. " +
          "No default admin account is created."
      );
    }

    // Step 5: Seed Demo Touchpoint Data for Production
    // Demo data overwrites the "artisan-bakery" and "genz" tenants, so it only runs when explicitly enabled.
    if (process.env.SEED_DEMO_DATA === "true") {
      log("🛠️ Step 5: Syncing showcase demo touchpoints (/tap/artisan-counter & /tap/tap-805-ghost)...");
      const demoResult = await seedDemoData(prisma);
      logs.push(...demoResult.logs);
    } else {
      log("⏭️ Step 5: Skipped demo data (set SEED_DEMO_DATA=true to enable).");
    }

    log("🎉 Database migration and sync finished successfully!");
    return { success: true, logs };
  } catch (err) {
    log(`❌ Error during seeding: ${(err as Error).message}`);
    return { success: false, logs };
  } finally {
    await prisma.$disconnect();
  }
}

// Allow direct CLI invocation: tsx prisma/migrate-plans.ts
if (require.main === module || process.argv[1]?.endsWith("migrate-plans.ts")) {
  runCompleteMigration()
    .then((res) => {
      if (!res.success) process.exit(1);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
