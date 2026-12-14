process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgresql://jobrun:jobrun@localhost:5432/jobrun_test";
(process.env as Record<string, string>).NODE_ENV = "test";
import os from "node:os";
import path from "node:path";
process.env.STORAGE_LOCAL_DIR = path.join(os.tmpdir(), "jobrun-test-uploads");
delete process.env.S3_BUCKET;
process.env.AUTH_SECRET ??= "test-secret-0123456789abcdef";
delete process.env.RESEND_API_KEY;
// Notification emails print to the console in tests; keep output readable.
const info = console.info;
console.info = (...a: unknown[]) => (String(a[0]).startsWith("\n[email:dev]") ? undefined : info(...a));
