import type { Role } from "@/db/schema";

/** The minimum identity server logic needs. CurrentUser satisfies it. */
export type Actor = { id: string; role: Role; companyId: string | null };
