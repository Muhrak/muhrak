import express, { Router } from "express";
import { z } from "zod";
import {
  adminManufacturerListQuerySchema,
  createManagedManufacturerSchema,
  MANAGED_IMAGE_MAX_BYTES,
  MANAGED_IMAGE_TYPES,
  managedImageQuerySchema,
  managedManufacturerHiddenSchema,
  managedManufacturerInputSchema,
  managedProductCreateSchema,
  managedProductStatusSchema,
  productListQuerySchema,
  type AdminManufacturerListQuery,
  type ManagedImageQuery,
  type ProductListQuery,
} from "../../schemas";
import { badRequest } from "../../shared/errors";
import { validateBody, validateParams, validateQuery } from "../../shared/http";
import { clientIp, limitByUser } from "../../shared/rate-limit";
import { refuseOtherOrigins, requireAuth, requireRole } from "../auth";
import * as service from "./manufacturers.service";

/**
 * /v1/admin/manufacturers: Muhrak-managed manufacturers (11 Dec 2026).
 * Routes layer only; every route needs an ADMIN session from the admin
 * console's own origin.
 */
export const manufacturersAdminRouter = Router();

const MINUTE = 60_000;
const readLimit = limitByUser({ name: "admin-manufacturers-read:user", max: 600, windowMs: 15 * MINUTE });
const writeLimit = limitByUser({ name: "admin-manufacturers-write:user", max: 300, windowMs: 15 * MINUTE });
// An import sends one request per photo and per product (a batch of 10 manufacturers is ~600).
const importLimit = limitByUser({ name: "admin-manufacturers-import:user", max: 2000, windowMs: 15 * MINUTE });

const idParams = z.object({ id: z.string().uuid() });
const productParams = z.object({ id: z.string().uuid(), productId: z.string().uuid() });

manufacturersAdminRouter.use(refuseOtherOrigins, requireAuth, requireRole("admin"));

const actor = (req: express.Request) => ({ userId: req.auth!.userId, ip: clientIp(req) });

manufacturersAdminRouter.get("/", readLimit, validateQuery(adminManufacturerListQuerySchema), async (_req, res) => {
  res.json(await service.listManufacturers(res.locals.query as AdminManufacturerListQuery));
});

manufacturersAdminRouter.post("/", importLimit, validateBody(createManagedManufacturerSchema), async (req, res) => {
  const result = await service.createManufacturer(actor(req), req.body as z.output<typeof createManagedManufacturerSchema>);
  res.status(result.existed ? 200 : 201).json(result);
});

manufacturersAdminRouter.get("/:id", readLimit, validateParams(idParams), async (req, res) => {
  res.json(await service.getManufacturer(idParams.parse(req.params).id));
});

manufacturersAdminRouter.put("/:id", writeLimit, validateParams(idParams), validateBody(managedManufacturerInputSchema), async (req, res) => {
  res.json(await service.updateManufacturer(actor(req), idParams.parse(req.params).id, req.body as z.output<typeof managedManufacturerInputSchema>));
});

manufacturersAdminRouter.post("/:id/hidden", writeLimit, validateParams(idParams), validateBody(managedManufacturerHiddenSchema), async (req, res) => {
  res.json(await service.setHidden(actor(req), idParams.parse(req.params).id, (req.body as { hidden: boolean }).hidden));
});

/** The image bytes as the body (Content-Type image/jpeg, png or webp); the server checks the real type. */
manufacturersAdminRouter.post(
  "/:id/images",
  importLimit,
  validateParams(idParams),
  validateQuery(managedImageQuerySchema),
  express.raw({ type: [...MANAGED_IMAGE_TYPES], limit: MANAGED_IMAGE_MAX_BYTES }),
  async (req, res) => {
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) throw badRequest("Send the image as a JPG, PNG or WebP file.");
    const { purpose } = res.locals.query as ManagedImageQuery;
    res.status(201).json(await service.addImage(actor(req), idParams.parse(req.params).id, purpose, new Uint8Array(req.body)));
  },
);

manufacturersAdminRouter.get("/:id/products", readLimit, validateParams(idParams), validateQuery(productListQuerySchema), async (req, res) => {
  res.json(await service.listManufacturerProducts(idParams.parse(req.params).id, res.locals.query as ProductListQuery));
});

manufacturersAdminRouter.post("/:id/products", importLimit, validateParams(idParams), validateBody(managedProductCreateSchema), async (req, res) => {
  const result = await service.addProduct(actor(req), idParams.parse(req.params).id, req.body as z.output<typeof managedProductCreateSchema>);
  res.status(result.existed ? 200 : 201).json(result);
});

manufacturersAdminRouter.post(
  "/:id/products/:productId/status",
  writeLimit,
  validateParams(productParams),
  validateBody(managedProductStatusSchema),
  async (req, res) => {
    const { id, productId } = productParams.parse(req.params);
    res.json(await service.changeStatus(actor(req), id, productId, (req.body as z.output<typeof managedProductStatusSchema>).action));
  },
);
