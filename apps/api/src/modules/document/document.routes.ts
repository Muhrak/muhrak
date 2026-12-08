import { Router } from "express";
import { z } from "zod";
import {
  publicStoreDocumentQuerySchema,
  storeDocumentInputSchema,
  storeDocumentUpdateSchema,
  type FileLink,
  type PublicStoreDocumentListResponse,
  type PublicStoreDocumentQuery,
  type StoreDocumentData,
  type StoreDocumentListResponse,
  type StoreDocumentResponse,
  type StoreDocumentUpdateData,
} from "../../schemas";
import { validateBody, validateParams, validateQuery } from "../../shared/http";
import { limitByIp, limitByUser } from "../../shared/rate-limit";
import { requireAuth, requireRole } from "../auth";
import * as documents from "./document.service";

/**
 * Routes layer: HTTP only.
 *
 * - /v1/seller/store-documents: the signed-in SELLER's own store documents
 *   (the seller id always comes from the token, never from the request).
 *   Not /v1/seller/documents: that path is the PRIVATE verification files.
 * - /v1/sellers/:id/store-documents…: public (no sign-in), live stores only,
 *   rate limited per IP.
 */
export const sellerStoreDocumentRouter = Router();
export const publicStoreDocumentRouter = Router();

const MINUTE = 60_000;
const readLimit = limitByUser({ name: "store-doc-read:user", max: 300, windowMs: 15 * MINUTE });
const writeLimit = limitByUser({ name: "store-doc-write:user", max: 60, windowMs: 15 * MINUTE });
const idParams = z.object({ id: z.string().uuid() });
const linkParams = z.object({ id: z.string().uuid(), productId: z.string().uuid() });

sellerStoreDocumentRouter.use(requireAuth, requireRole("seller"));

sellerStoreDocumentRouter.get("/", readLimit, async (req, res) => {
  const body: StoreDocumentListResponse = await documents.listOwn(req.auth!.userId);
  res.json(body);
});

sellerStoreDocumentRouter.post("/", writeLimit, validateBody(storeDocumentInputSchema), async (req, res) => {
  const body: StoreDocumentResponse = { document: await documents.create(req.auth!.userId, req.body as StoreDocumentData) };
  res.status(201).json(body);
});

sellerStoreDocumentRouter.get("/:id/file", readLimit, validateParams(idParams), async (req, res) => {
  const { id } = idParams.parse(req.params);
  const body: FileLink = await documents.getOwnFileLink(req.auth!.userId, id);
  res.json(body);
});

sellerStoreDocumentRouter.patch("/:id", writeLimit, validateParams(idParams), validateBody(storeDocumentUpdateSchema), async (req, res) => {
  const { id } = idParams.parse(req.params);
  const body: StoreDocumentResponse = { document: await documents.update(req.auth!.userId, id, req.body as StoreDocumentUpdateData) };
  res.json(body);
});

sellerStoreDocumentRouter.delete("/:id", writeLimit, validateParams(idParams), async (req, res) => {
  const { id } = idParams.parse(req.params);
  await documents.remove(req.auth!.userId, id);
  res.status(204).end();
});

sellerStoreDocumentRouter.put("/:id/products/:productId", writeLimit, validateParams(linkParams), async (req, res) => {
  const { id, productId } = linkParams.parse(req.params);
  const body: StoreDocumentResponse = { document: await documents.link(req.auth!.userId, id, productId) };
  res.json(body);
});

sellerStoreDocumentRouter.delete("/:id/products/:productId", writeLimit, validateParams(linkParams), async (req, res) => {
  const { id, productId } = linkParams.parse(req.params);
  const body: StoreDocumentResponse = { document: await documents.unlink(req.auth!.userId, id, productId) };
  res.json(body);
});

// ---------------------------------------------------------------- public

const publicLimit = limitByIp({ name: "store-doc:ip", max: 300, windowMs: 5 * MINUTE });
const fileLimit = limitByIp({ name: "store-doc-file:ip", max: 60, windowMs: 5 * MINUTE });
const productParams = z.object({ id: z.string().uuid(), productId: z.string().uuid() });
const fileParams = z.object({ id: z.string().uuid(), documentId: z.string().uuid() });
const cache = "public, max-age=60";

publicStoreDocumentRouter.get("/:id/store-documents", publicLimit, validateParams(idParams), validateQuery(publicStoreDocumentQuerySchema), async (req, res) => {
  const { id } = idParams.parse(req.params);
  const body: PublicStoreDocumentListResponse = await documents.listForStore(id, res.locals.query as PublicStoreDocumentQuery);
  res.setHeader("Cache-Control", cache);
  res.json(body);
});

publicStoreDocumentRouter.get("/:id/products/:productId/store-documents", publicLimit, validateParams(productParams), async (req, res) => {
  const { id, productId } = productParams.parse(req.params);
  const body: PublicStoreDocumentListResponse = await documents.listForProduct(id, productId);
  res.setHeader("Cache-Control", cache);
  res.json(body);
});

/** Opens the PDF: a redirect to a 5-minute signed link made by the API (never a URL from the request). */
publicStoreDocumentRouter.get("/:id/store-documents/:documentId/file", fileLimit, validateParams(fileParams), async (req, res) => {
  const { id, documentId } = fileParams.parse(req.params);
  const link = await documents.getPublicFileLink(id, documentId);
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.redirect(302, link.url);
});
