/**
 * Public surface of the audit module. Other modules import only from here.
 */
export { listAuditForEntity, recordAudit, type AuditEntry, type AuditRecord } from "./audit.service";
