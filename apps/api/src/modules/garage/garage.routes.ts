import { Router } from "express";
import { z } from "zod";
import {
  garageListQuerySchema,
  garagePostCreateSchema,
  type GarageListQuery,
  type GaragePostCreateInput,
  type GaragePostResponse,
} from "../../schemas";
import { validateBody, validateParams, validateQuery } from "../../shared/http";
import { limitByIp, limitByUser } from "../../shared/rate-limit";
import { requireAuth, requireRole } from "../auth";
import * as garage from "./garage.service";

/**
 * Routes layer: HTTP only. The user id always comes from the token.
 * - /v1/garage:        public (no sign-in): the board and one open post. Rate limited per IP.
 * - /v1/buyer/garage:  the signed-in BUYER's own posts.
 * - /v1/seller/garage: the signed-in SELLER's view of a post (counted on the board).
 */
export const garageRouter = Router();
export const buyerGarageRouter = Router();
export const sellerGarageRouter = Router();

const MINUTE = 60_000;
const idParams = z.object({ id: z.string().uuid() });
const idOf = (params: unknown) => (params as { id: string }).id;

// ---------------------------------------------------------------- public

const publicRead = limitByIp({ name: "garage:ip", max: 300, windowMs: 5 * MINUTE });
// Short: the photo links inside last 15 minutes, and closed posts should drop off quickly.
const cache = "public, max-age=30";

garageRouter.get("/", publicRead, validateQuery(garageListQuerySchema), async (_req, res) => {
  res.setHeader("Cache-Control", cache);
  res.json(await garage.listOpenPosts(res.locals.query as GarageListQuery));
});

garageRouter.get("/:id", publicRead, validateParams(idParams), async (req, res) => {
  const body: GaragePostResponse = { post: await garage.getOpenPost(idOf(req.params)) };
  res.setHeader("Cache-Control", cache);
  res.json(body);
});

// ---------------------------------------------------------------- buyer

buyerGarageRouter.use(requireAuth, requireRole("buyer"));

const buyerRead = limitByUser({ name: "garage-read:buyer", max: 600, windowMs: 15 * MINUTE });
const buyerWrite = limitByUser({ name: "garage-write:buyer", max: 60, windowMs: 15 * MINUTE });
// Posting attempts: 10 an hour and 20 a day per buyer (the board is public; the 5-open-posts cap is the main limit).
const postHourly = limitByUser({ name: "garage-post:hour", max: 10, windowMs: 60 * MINUTE }, "You have posted several parts in the last hour. Please wait a little.");
const postDaily = limitByUser({ name: "garage-post:day", max: 20, windowMs: 24 * 60 * MINUTE }, "You have reached today's limit of Garage posts.");

buyerGarageRouter.get("/", buyerRead, validateQuery(garageListQuerySchema), async (req, res) => {
  res.json(await garage.listBuyerPosts(req.auth!.userId, res.locals.query as GarageListQuery));
});

buyerGarageRouter.post("/", postHourly, postDaily, validateBody(garagePostCreateSchema), async (req, res) => {
  const { post, created } = await garage.createPost(req.auth!.userId, req.body as GaragePostCreateInput);
  const body: GaragePostResponse = { post };
  res.status(created ? 201 : 200).json(body);
});

buyerGarageRouter.get("/:id", buyerRead, validateParams(idParams), async (req, res) => {
  const body: GaragePostResponse = { post: await garage.getBuyerPost(req.auth!.userId, idOf(req.params)) };
  res.json(body);
});

buyerGarageRouter.post("/:id/close", buyerWrite, validateParams(idParams), async (req, res) => {
  const body: GaragePostResponse = { post: await garage.closePost(req.auth!.userId, idOf(req.params)) };
  res.json(body);
});

// ---------------------------------------------------------------- seller (12 Dec 2026)

sellerGarageRouter.use(requireAuth, requireRole("seller"));

const sellerView = limitByUser({ name: "garage-view:seller", max: 300, windowMs: 15 * MINUTE });

/** The seller opened this post. Counted once per seller; answers 204. */
sellerGarageRouter.post("/:id/view", sellerView, validateParams(idParams), async (req, res) => {
  await garage.recordSellerView(req.auth!.userId, idOf(req.params));
  res.status(204).end();
});
