import * as dotenv from "dotenv";
const defineConfig = <T>(config: T): T => config;

// Load environment variables from .env file.
dotenv.config();

const sqlHost = process.env.SQL_HOST;
const sqlDbName = process.env.SQL_DB_NAME;
const user = process.env.SQL_ADMIN_USER;
const password = process.env.SQL_ADMIN_PASSWORD;

if (!sqlHost) {
  throw new Error("SQL_HOST must be set in environment variables.");
}
if (!sqlDbName) {
  throw new Error("SQL_DB_NAME must be set in environment variables.");
}
if (!user) {
  throw new Error("SQL_ADMIN_USER must be set in environment variables.");
}
if (!password) {
  throw new Error("SQL_ADMIN_PASSWORD must be set in environment variables.");
}
console.log(`Using user: ${user} to connect to database.`);

const isLocalSqlHost =
  !sqlHost ||
  sqlHost.startsWith('/') ||
  sqlHost.includes('localhost') ||
  sqlHost.includes('127.0.0.1');

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle", // Output directory for migrations.
  dialect: "postgresql",
  schemaFilter: ["public"],
  dbCredentials: {
    host: sqlHost,
    user: user,
    password: password,
    database: sqlDbName,
    ssl: isLocalSqlHost
      ? false
      : {
          rejectUnauthorized:
            String(process.env.PG_SSL_INSECURE_ALLOW_SELF_SIGNED || '').trim().toLowerCase() !== 'true',
        },
  },
  verbose: true,
});
