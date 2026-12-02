import { db } from './db/index.ts';
import { sql } from 'drizzle-orm';
async function test() {
  try {
    const res = await db.execute(sql`select * from user_subscriptions limit 1`);
    console.log("Success:", res.rows);
  } catch (e: any) {
    console.log("Error:", e.message);
    if (e.cause) console.log("Cause:", e.cause);
  }
}
test();
