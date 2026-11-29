import * as repo from "./audit.repository";

/**
 * Audit module: a permanent record of every admin action.
 *
 * Pass the caller's transaction (`ex`) so the audit row is saved together
 * with the change it describes: either both are written, or neither is.
 */
export interface AuditEntry {
  actorUserId: string;
  action: string;
  entityType: string;
  entityId: string;
  details?: Record<string, unknown>;
  ip?: string | null;
}

export async function recordAudit(entry: AuditEntry, ex?: repo.Executor): Promise<void> {
  await repo.insertAuditEntry(
    {
      actorUserId: entry.actorUserId,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      details: entry.details ?? {},
      ip: entry.ip ?? null,
    },
    ex,
  );
}

export interface AuditRecord {
  actorUserId: string;
  action: string;
  details: Record<string, unknown>;
  createdAt: Date;
}

/** For admin pages: what admins did to one entity, newest first. */
export async function listAuditForEntity(entityType: string, entityId: string, actions: string[], limit = 50): Promise<AuditRecord[]> {
  const rows = await repo.findEntityEntries(entityType, entityId, actions, limit);
  return rows.map((row) => ({ actorUserId: row.actorUserId, action: row.action, details: (row.details ?? {}) as Record<string, unknown>, createdAt: row.createdAt }));
}
