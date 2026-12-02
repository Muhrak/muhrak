import { Router } from "express";
import { z } from "zod";
import {
  adminAiSwitchSchema,
  adminGarageListQuerySchema,
  adminRemoveGaragePostSchema,
  type AdminAiSwitchInput,
  type AdminGarageListQuery,
  type AdminRemoveGaragePostInput,
  adminCancelOrderSchema,
  adminOrderListQuerySchema,
  adminOrderNoteSchema,
  adminResolveProblemSchema,
  type AdminCancelOrderInput,
  type AdminOrderListQuery,
  type AdminOrderNoteInput,
  type AdminResolveProblemInput,
  adminSellerListQuerySchema,
  adminUserListQuerySchema,
  reinstateUserSchema,
  suspendUserSchema,
  type AdminUserListQuery,
  type ReinstateUserInput,
  type SuspendUserInput,
  closeMaintenanceSchema,
  maintenanceHistoryQuerySchema,
  reviewSellerSchema,
  reviewSellerUpdateSchema,
  scheduleMaintenanceSchema,
  startMaintenanceSchema,
  type AdminSellerListQuery,
  type CloseMaintenanceInput,
  type MaintenanceHistoryQuery,
  type ReviewSellerData,
  type ReviewSellerUpdateData,
  type ScheduleMaintenanceInput,
  type StartMaintenanceInput,
} from "../../schemas";
import { validateBody, validateParams, validateQuery } from "../../shared/http";
import { clientIp, limitByUser } from "../../shared/rate-limit";
import {
  getUserStatsForAdmin,
  listUsersForAdmin,
  refuseOtherOrigins,
  reinstateUser,
  requireAuth,
  requireRole,
  sendPasswordResetForAdmin,
  signOutUserForAdmin,
  suspendUser,
} from "../auth";
import { getAiStatusForAdmin, setAiSwitchForAdmin } from "../ai";
import { getPostForAdmin, listPostsForAdmin, removePostForAdmin } from "../garage";
import { addOrderNoteForAdmin, adminCancelOrder, getOrderForAdmin, getOrderStatsForAdmin, listOrdersForAdmin, resolveOrderProblem } from "../order";
import { getUserDetailForAdmin } from "./admin.service";
import {
  cancelMaintenance,
  endMaintenance,
  getAdminMaintenance,
  listMaintenanceHistory,
  scheduleMaintenance,
  startMaintenance,
} from "../maintenance";
import {
  getDocumentLinkForAdmin,
  getSellerForAdmin,
  getSellerStatsForAdmin,
  listSellersForAdmin,
  reviewSeller,
  reviewSellerUpdate,
} from "../seller";

/**
 * Admin console endpoints. Routes layer only: every route needs a valid
 * ADMIN session; the business rules (and the audit log) live in the
 * owning modules' services.
 */
export const adminRouter = Router();

const MINUTE = 60_000;
const readLimit = limitByUser({ name: "admin-read:user", max: 600, windowMs: 15 * MINUTE });

adminRouter.use(refuseOtherOrigins, requireAuth, requireRole("admin"));

adminRouter.get("/sellers/stats", readLimit, async (_req, res) => {
  res.json(await getSellerStatsForAdmin());
});

adminRouter.get("/sellers", readLimit, validateQuery(adminSellerListQuerySchema), async (_req, res) => {
  res.json(await listSellersForAdmin(res.locals.query as AdminSellerListQuery));
});

const sellerParams = z.object({ userId: z.string().uuid() });
adminRouter.get("/sellers/:userId", readLimit, validateParams(sellerParams), async (req, res) => {
  const { userId } = sellerParams.parse(req.params);
  res.json(await getSellerForAdmin(userId));
});

const documentParams = z.object({ userId: z.string().uuid(), documentId: z.string().uuid() });
adminRouter.get(
  "/sellers/:userId/documents/:documentId/file",
  limitByUser({ name: "admin-doc-link:user", max: 300, windowMs: 15 * MINUTE }),
  validateParams(documentParams),
  async (req, res) => {
    const { userId, documentId } = documentParams.parse(req.params);
    res.json(await getDocumentLinkForAdmin({ userId: req.auth!.userId, ip: clientIp(req) }, userId, documentId));
  },
);

adminRouter.post(
  "/sellers/:userId/review",
  limitByUser({ name: "admin-review:user", max: 120, windowMs: 15 * MINUTE }),
  validateParams(sellerParams),
  validateBody(reviewSellerSchema),
  async (req, res) => {
    const { userId } = sellerParams.parse(req.params);
    res.json(await reviewSeller({ userId: req.auth!.userId, ip: clientIp(req) }, userId, req.body as ReviewSellerData));
  },
);

/** Decide on a verified seller's updates (replaced documents, new company details). */
adminRouter.post(
  "/sellers/:userId/review-update",
  limitByUser({ name: "admin-review:user", max: 120, windowMs: 15 * MINUTE }),
  validateParams(sellerParams),
  validateBody(reviewSellerUpdateSchema),
  async (req, res) => {
    const { userId } = sellerParams.parse(req.params);
    res.json(await reviewSellerUpdate({ userId: req.auth!.userId, ip: clientIp(req) }, userId, req.body as ReviewSellerUpdateData));
  },
);

// ---------------------------------------------------------------- maintenance mode

/**
 * Every change asks for the admin's password again (checked in the
 * service, with its own lock-out after repeated wrong passwords) and is
 * audit logged. Writes are limited per admin on top of that.
 */
const maintenanceWriteLimit = limitByUser({ name: "admin-maintenance:user", max: 30, windowMs: 15 * MINUTE });
const windowParams = z.object({ id: z.string().uuid() });

adminRouter.get("/maintenance", readLimit, async (_req, res) => {
  res.json(await getAdminMaintenance());
});

adminRouter.get("/maintenance/history", readLimit, validateQuery(maintenanceHistoryQuerySchema), async (_req, res) => {
  res.json(await listMaintenanceHistory(res.locals.query as MaintenanceHistoryQuery));
});

adminRouter.post("/maintenance/start", maintenanceWriteLimit, validateBody(startMaintenanceSchema), async (req, res) => {
  res.json(await startMaintenance({ userId: req.auth!.userId, ip: clientIp(req) }, req.body as StartMaintenanceInput));
});

adminRouter.post("/maintenance/schedule", maintenanceWriteLimit, validateBody(scheduleMaintenanceSchema), async (req, res) => {
  res.json(await scheduleMaintenance({ userId: req.auth!.userId, ip: clientIp(req) }, req.body as ScheduleMaintenanceInput));
});

adminRouter.post(
  "/maintenance/:id/end",
  maintenanceWriteLimit,
  validateParams(windowParams),
  validateBody(closeMaintenanceSchema),
  async (req, res) => {
    const { id } = windowParams.parse(req.params);
    res.json(await endMaintenance({ userId: req.auth!.userId, ip: clientIp(req) }, id, req.body as CloseMaintenanceInput));
  },
);

adminRouter.post(
  "/maintenance/:id/cancel",
  maintenanceWriteLimit,
  validateParams(windowParams),
  validateBody(closeMaintenanceSchema),
  async (req, res) => {
    const { id } = windowParams.parse(req.params);
    res.json(await cancelMaintenance({ userId: req.auth!.userId, ip: clientIp(req) }, id, req.body as CloseMaintenanceInput));
  },
);

// ---------------------------------------------------------------- users (29 Nov 2026)

/**
 * Buyer and seller accounts. Suspend and reinstate ask for the admin's
 * password again (checked in the service) and are audit logged; every
 * action is limited per admin.
 */
const userParams = z.object({ id: z.string().uuid() });
const userWriteLimit = limitByUser({ name: "admin-users-write:user", max: 30, windowMs: 15 * MINUTE });

adminRouter.get("/users/stats", readLimit, async (_req, res) => {
  res.json(await getUserStatsForAdmin());
});

adminRouter.get("/users", readLimit, validateQuery(adminUserListQuerySchema), async (_req, res) => {
  res.json(await listUsersForAdmin(res.locals.query as AdminUserListQuery));
});

adminRouter.get("/users/:id", readLimit, validateParams(userParams), async (req, res) => {
  const { id } = userParams.parse(req.params);
  res.json(await getUserDetailForAdmin(id));
});

adminRouter.post("/users/:id/suspend", userWriteLimit, validateParams(userParams), validateBody(suspendUserSchema), async (req, res) => {
  const { id } = userParams.parse(req.params);
  await suspendUser({ userId: req.auth!.userId, ip: clientIp(req) }, id, req.body as SuspendUserInput);
  res.json(await getUserDetailForAdmin(id));
});

adminRouter.post("/users/:id/reinstate", userWriteLimit, validateParams(userParams), validateBody(reinstateUserSchema), async (req, res) => {
  const { id } = userParams.parse(req.params);
  await reinstateUser({ userId: req.auth!.userId, ip: clientIp(req) }, id, req.body as ReinstateUserInput);
  res.json(await getUserDetailForAdmin(id));
});

adminRouter.post("/users/:id/sign-out", userWriteLimit, validateParams(userParams), async (req, res) => {
  const { id } = userParams.parse(req.params);
  await signOutUserForAdmin({ userId: req.auth!.userId, ip: clientIp(req) }, id);
  res.json(await getUserDetailForAdmin(id));
});

adminRouter.post("/users/:id/password-reset", userWriteLimit, validateParams(userParams), async (req, res) => {
  const { id } = userParams.parse(req.params);
  await sendPasswordResetForAdmin({ userId: req.auth!.userId, ip: clientIp(req) }, id);
  res.json(await getUserDetailForAdmin(id));
});

// ---------------------------------------------------------------- orders (29 Nov 2026)

/**
 * Every order. Cancel and resolve ask for the admin's password again
 * (checked in the order service), are audit logged and email both sides;
 * internal notes are for admins only. Every write is limited per admin.
 */
const orderParams = z.object({ id: z.string().uuid() });
const orderWriteLimit = limitByUser({ name: "admin-orders-write:user", max: 60, windowMs: 15 * MINUTE });

adminRouter.get("/orders/stats", readLimit, async (_req, res) => {
  res.json(await getOrderStatsForAdmin());
});

adminRouter.get("/orders", readLimit, validateQuery(adminOrderListQuerySchema), async (_req, res) => {
  res.json(await listOrdersForAdmin(res.locals.query as AdminOrderListQuery));
});

adminRouter.get("/orders/:id", readLimit, validateParams(orderParams), async (req, res) => {
  const { id } = orderParams.parse(req.params);
  res.json(await getOrderForAdmin(id));
});

adminRouter.post("/orders/:id/cancel", orderWriteLimit, validateParams(orderParams), validateBody(adminCancelOrderSchema), async (req, res) => {
  const { id } = orderParams.parse(req.params);
  res.json(await adminCancelOrder({ userId: req.auth!.userId, ip: clientIp(req) }, id, req.body as AdminCancelOrderInput));
});

adminRouter.post("/orders/:id/resolve", orderWriteLimit, validateParams(orderParams), validateBody(adminResolveProblemSchema), async (req, res) => {
  const { id } = orderParams.parse(req.params);
  res.json(await resolveOrderProblem({ userId: req.auth!.userId, ip: clientIp(req) }, id, req.body as AdminResolveProblemInput));
});

adminRouter.post("/orders/:id/notes", orderWriteLimit, validateParams(orderParams), validateBody(adminOrderNoteSchema), async (req, res) => {
  const { id } = orderParams.parse(req.params);
  res.json(await addOrderNoteForAdmin({ userId: req.auth!.userId, ip: clientIp(req) }, id, req.body as AdminOrderNoteInput));
});

// ---------------------------------------------------------------- Garage (2 Dec 2026, Day 15)

/** Every buyer post; removing one asks for the password again and a reason (audited, buyer emailed). */
const garageParams = z.object({ id: z.string().uuid() });
const garageWriteLimit = limitByUser({ name: "admin-garage-write:user", max: 60, windowMs: 15 * MINUTE });

adminRouter.get("/garage", readLimit, validateQuery(adminGarageListQuerySchema), async (_req, res) => {
  res.json(await listPostsForAdmin(res.locals.query as AdminGarageListQuery));
});

adminRouter.get("/garage/:id", readLimit, validateParams(garageParams), async (req, res) => {
  const { id } = garageParams.parse(req.params);
  res.json({ post: await getPostForAdmin(id) });
});

adminRouter.post("/garage/:id/remove", garageWriteLimit, validateParams(garageParams), validateBody(adminRemoveGaragePostSchema), async (req, res) => {
  const { id } = garageParams.parse(req.params);
  res.json({ post: await removePostForAdmin({ userId: req.auth!.userId, ip: clientIp(req) }, id, req.body as AdminRemoveGaragePostInput) });
});

// ---------------------------------------------------------------- Muhrak AI switch (2 Dec 2026, Day 15)

const aiWriteLimit = limitByUser({ name: "admin-ai-write:user", max: 20, windowMs: 15 * MINUTE });

adminRouter.get("/ai", readLimit, async (_req, res) => {
  res.json(await getAiStatusForAdmin());
});

adminRouter.post("/ai/switch", aiWriteLimit, validateBody(adminAiSwitchSchema), async (req, res) => {
  res.json(await setAiSwitchForAdmin({ userId: req.auth!.userId, ip: clientIp(req) }, req.body as AdminAiSwitchInput));
});
