import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "../../db/client";
import { auditLog } from "../../db/schema";

/** Repository layer: database queries only. The audit log is append only: no update or delete here, ever. */

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type Executor = typeof db | Tx;

export async function insertAuditEntry(values: typeof auditLog.$inferInsert, ex: Executor = db): Promise<void> {
  await ex.insert(auditLog).values(values);
}

/** The newest entries about one entity (audit_log_entity_idx), only these actions. */
export async function findEntityEntries(entityType: string, entityId: string, actions: string[], limit: number) {
  return db
    .select()
    .from(auditLog)
    .where(and(eq(auditLog.entityType, entityType), eq(auditLog.entityId, entityId), inArray(auditLog.action, actions)))
    .orderBy(desc(auditLog.createdAt))
    .limit(limit);
}
