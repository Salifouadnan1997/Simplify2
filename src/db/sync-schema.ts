import { db } from './index.ts';
import { sql } from 'drizzle-orm';

export async function syncSchema() {
  console.log("Starting schema sync in production...");
  try {
    // Check if user_subscriptions exists
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "user_subscriptions" (
        "id" serial PRIMARY KEY NOT NULL,
        "user_id" integer NOT NULL,
        "plan_id" text NOT NULL,
        "status" text DEFAULT 'active' NOT NULL,
        "start_date" timestamp DEFAULT now(),
        "end_date" timestamp,
        "auto_renew" boolean DEFAULT true NOT NULL,
        "created_at" timestamp DEFAULT now(),
        "updated_at" timestamp DEFAULT now(),
        CONSTRAINT "user_subscriptions_user_id_unique" UNIQUE("user_id")
      );
    `);
    
    // Add columns if they are missing
    const columns = [
      'ALTER TABLE "user_subscriptions" ADD COLUMN IF NOT EXISTS "start_date" timestamp DEFAULT now();',
      'ALTER TABLE "user_subscriptions" ADD COLUMN IF NOT EXISTS "end_date" timestamp;',
      'ALTER TABLE "user_subscriptions" ADD COLUMN IF NOT EXISTS "auto_renew" boolean DEFAULT true NOT NULL;',
      'ALTER TABLE "user_subscriptions" ADD COLUMN IF NOT EXISTS "plan_id" text;',
      'ALTER TABLE "user_subscriptions" ADD COLUMN IF NOT EXISTS "status" text DEFAULT \'active\';',
    ];

    for (const col of columns) {
      try {
        await db.execute(sql.raw(col));
      } catch (e: any) {
        // Ignore errors if column exists or other minor issues
        console.log("Column add info:", e.message);
      }
    }

    console.log("Schema sync completed.");
  } catch (err) {
    console.error("Schema sync failed:", err);
  }
}
