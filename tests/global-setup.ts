import { execSync } from "node:child_process";
import "dotenv/config";

/**
 * Points every test at TEST_DATABASE_URL (never the dev DB), applies
 * migrations, and loads the seed once.
 */
export default function setup() {
  const url = process.env.TEST_DATABASE_URL ?? "postgresql://jobrun:jobrun@localhost:5432/jobrun_test";
  if (!/test/.test(url)) throw new Error("TEST_DATABASE_URL must point at a database with 'test' in its name");
  const env = { ...process.env, DATABASE_URL: url, NODE_ENV: "test" } as NodeJS.ProcessEnv;
  execSync("npx prisma migrate deploy", { env, stdio: "inherit" });
  execSync("npx tsx prisma/seed.ts", { env, stdio: "inherit" });
}
