import type { AdminUserDetail, AdminUserEvent } from "../../schemas";
import { listAuditForEntity } from "../audit";
import { getUserAccountForAdmin, getUsersByIds } from "../auth";
import { countOrdersForUser } from "../order";
import { countRfqsForUser } from "../rfq";
import { getSellerSummaryForAdmin } from "../seller";

/**
 * Admin module service: reads that combine several modules for one admin
 * page. It owns no tables; each part comes from its module's exports.
 */

const USER_ACTIONS: Record<string, AdminUserEvent["action"]> = {
  "user.suspended": "suspended",
  "user.reinstated": "reinstated",
  "user.signed_out": "signed_out",
  "user.password_reset_sent": "password_reset_sent",
};

/** GET /v1/admin/users/:id: the account, its activity and what admins did to it. */
export async function getUserDetailForAdmin(userId: string, now = new Date()): Promise<AdminUserDetail> {
  const { user, status, sessions } = await getUserAccountForAdmin(userId, now);
  const [orders, requests, seller, audit] = await Promise.all([
    countOrdersForUser(userId),
    countRfqsForUser(userId),
    user.role === "seller" ? getSellerSummaryForAdmin(userId) : Promise.resolve(null),
    listAuditForEntity("user", userId, Object.keys(USER_ACTIONS)),
  ]);
  const actorIds = [...audit.map((entry) => entry.actorUserId), ...(user.suspendedBy ? [user.suspendedBy] : [])];
  const names = new Map((await getUsersByIds(actorIds)).map((actor) => [actor.id, actor.fullName]));
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role as "buyer" | "seller",
    status,
    createdAt: user.createdAt.toISOString(),
    emailVerifiedAt: user.emailVerifiedAt?.toISOString() ?? null,
    suspendedAt: user.suspendedAt?.toISOString() ?? null,
    suspendedReason: user.suspendedReason,
    suspendedByName: user.suspendedBy ? (names.get(user.suspendedBy) ?? "An admin") : null,
    lastSignInAt: sessions.lastSignInAt?.toISOString() ?? null,
    activeSessions: sessions.active,
    seller,
    activity: { requests, orders: orders.total, openOrders: orders.open },
    history: audit.map((entry) => ({
      action: USER_ACTIONS[entry.action]!,
      actorName: names.get(entry.actorUserId) ?? "An admin",
      reason: typeof entry.details.reason === "string" ? entry.details.reason : null,
      createdAt: entry.createdAt.toISOString(),
    })),
  };
}
