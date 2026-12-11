process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgresql://jobrun:jobrun@localhost:5432/jobrun_test";
(process.env as Record<string, string>).NODE_ENV = "test";
