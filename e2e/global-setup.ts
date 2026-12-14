import { execSync } from "node:child_process";

/** Fresh schema + seed before every run. Refuses anything that doesn't look like a throwaway DB. */
export default function setup() {
  const url = process.env.E2E_DATABASE_URL ?? "postgresql://jobrun:jobrun@localhost:5432/jobrun_e2e";
  if (!/e2e|test/.test(url)) throw new Error("E2E_DATABASE_URL must point at a database with 'e2e' or 'test' in its name");
  const env = { ...process.env, DATABASE_URL: url, STORAGE_LOCAL_DIR: ".uploads-e2e", S3_BUCKET: "" } as NodeJS.ProcessEnv;
  execSync("npx tsx db/migrate.ts", { env, stdio: "inherit" });
  execSync("npx tsx db/seed.ts", { env, stdio: "inherit" });
}
