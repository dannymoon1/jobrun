import "server-only";
import type { DB, Tx } from "@/db";
import { auditLogs } from "@/db/schema";

export function audit(
  tx: DB | Tx,
  entry: { actorId: string | null; action: string; targetType: string; targetId: string; data?: unknown },
) {
  return tx.insert(auditLogs).values(entry);
}
