import { Router } from "express";
import { z } from "zod";
import {
  orderCreateSchema,
  orderDeclineSchema,
  orderListQuerySchema,
  sellerSalesQuerySchema,
  orderProblemSchema,
  orderRefuseSchema,
  orderShipSchema,
  type LastDeliveryResponse,
  type OrderCreateInput,
  type OrderDeclineInput,
  type OrderProblemInput,
  type OrderRefuseInput,
  type OrderShipInput,
  type OrderListQuery,
  type OrderResponse,
  type SellerSalesQuery,
  type SellerSalesSummary,
} from "../../schemas";
import { validateBody, validateParams, validateQuery } from "../../shared/http";
import { limitByUser } from "../../shared/rate-limit";
import { requireAuth, requireRole } from "../auth";
import * as orderService from "./order.service";

/**
 * Routes layer: HTTP only. The user id always comes from the token.
 * - /v1/buyer/orders:  the signed-in BUYER's orders (place, cancel before shipping, confirm receipt, report a problem, read).
 * - /v1/seller/orders: orders for the signed-in SELLER (read; confirm or decline a cash order; pack, ship, deliver, refused).
 * Paying is in the payment module (POST /v1/buyer/orders/:id/pay).
 */
export const buyerOrderRouter = Router();
export const sellerOrderRouter = Router();

const MINUTE = 60_000;
const idParams = z.object({ id: z.string().uuid() });
const idOf = (params: unknown) => (params as { id: string }).id;

// ---------------------------------------------------------------- buyer

buyerOrderRouter.use(requireAuth, requireRole("buyer"));

const buyerRead = limitByUser({ name: "order-read:buyer", max: 600, windowMs: 15 * MINUTE });
const buyerCreate = limitByUser({ name: "order-create:buyer", max: 30, windowMs: 60 * MINUTE }, "You have confirmed many orders in the last hour. Please wait a little.");
const buyerWrite = limitByUser({ name: "order-write:buyer", max: 120, windowMs: 15 * MINUTE });

buyerOrderRouter.get("/", buyerRead, validateQuery(orderListQuerySchema), async (req, res) => {
  res.json(await orderService.listOrders("buyer", req.auth!.userId, res.locals.query as OrderListQuery));
});

buyerOrderRouter.get("/last-delivery", buyerRead, async (req, res) => {
  const body: LastDeliveryResponse = { delivery: await orderService.getLastDelivery(req.auth!.userId) };
  res.json(body);
});

buyerOrderRouter.post("/", buyerCreate, validateBody(orderCreateSchema), async (req, res) => {
  const { order, created } = await orderService.createOrder(req.auth!.userId, req.body as OrderCreateInput);
  const body: OrderResponse = { order };
  res.status(created ? 201 : 200).json(body);
});

buyerOrderRouter.get("/:id", buyerRead, validateParams(idParams), async (req, res) => {
  const body: OrderResponse = { order: await orderService.getOrder("buyer", req.auth!.userId, idOf(req.params)) };
  res.json(body);
});

buyerOrderRouter.post("/:id/cancel", buyerWrite, validateParams(idParams), async (req, res) => {
  const body: OrderResponse = { order: await orderService.cancelOrder(req.auth!.userId, idOf(req.params)) };
  res.json(body);
});

buyerOrderRouter.post("/:id/receive", buyerWrite, validateParams(idParams), async (req, res) => {
  const body: OrderResponse = { order: await orderService.receiveOrder(req.auth!.userId, idOf(req.params)) };
  res.json(body);
});

buyerOrderRouter.post("/:id/problem", buyerWrite, validateParams(idParams), validateBody(orderProblemSchema), async (req, res) => {
  const body: OrderResponse = { order: await orderService.reportProblem(req.auth!.userId, idOf(req.params), (req.body as OrderProblemInput).note) };
  res.json(body);
});

// ---------------------------------------------------------------- seller

sellerOrderRouter.use(requireAuth, requireRole("seller"));

const sellerRead = limitByUser({ name: "order-read:seller", max: 600, windowMs: 15 * MINUTE });
const sellerWrite = limitByUser({ name: "order-write:seller", max: 120, windowMs: 15 * MINUTE });

sellerOrderRouter.get("/", sellerRead, validateQuery(orderListQuerySchema), async (req, res) => {
  res.json(await orderService.listOrders("seller", req.auth!.userId, res.locals.query as OrderListQuery));
});

/** The seller's own sales and money for the dashboard (the seller is the signed-in user; nothing else is read from the request but the range). */
sellerOrderRouter.get("/summary", sellerRead, validateQuery(sellerSalesQuerySchema), async (req, res) => {
  const body: SellerSalesSummary = await orderService.getSellerSalesSummary(req.auth!.userId, (res.locals.query as SellerSalesQuery).range);
  res.json(body);
});

sellerOrderRouter.get("/:id", sellerRead, validateParams(idParams), async (req, res) => {
  const body: OrderResponse = { order: await orderService.getOrder("seller", req.auth!.userId, idOf(req.params)) };
  res.json(body);
});

sellerOrderRouter.post("/:id/confirm", sellerWrite, validateParams(idParams), async (req, res) => {
  const body: OrderResponse = { order: await orderService.confirmOrder(req.auth!.userId, idOf(req.params)) };
  res.json(body);
});

sellerOrderRouter.post("/:id/decline", sellerWrite, validateParams(idParams), validateBody(orderDeclineSchema), async (req, res) => {
  const body: OrderResponse = { order: await orderService.declineOrder(req.auth!.userId, idOf(req.params), (req.body as OrderDeclineInput).reason) };
  res.json(body);
});

sellerOrderRouter.post("/:id/pack", sellerWrite, validateParams(idParams), async (req, res) => {
  const body: OrderResponse = { order: await orderService.packOrder(req.auth!.userId, idOf(req.params)) };
  res.json(body);
});

sellerOrderRouter.post("/:id/ship", sellerWrite, validateParams(idParams), validateBody(orderShipSchema), async (req, res) => {
  const body: OrderResponse = { order: await orderService.shipOrder(req.auth!.userId, idOf(req.params), req.body as OrderShipInput) };
  res.json(body);
});

sellerOrderRouter.post("/:id/deliver", sellerWrite, validateParams(idParams), async (req, res) => {
  const body: OrderResponse = { order: await orderService.deliverOrder(req.auth!.userId, idOf(req.params)) };
  res.json(body);
});

sellerOrderRouter.post("/:id/refuse", sellerWrite, validateParams(idParams), validateBody(orderRefuseSchema), async (req, res) => {
  const body: OrderResponse = { order: await orderService.refuseOrder(req.auth!.userId, idOf(req.params), (req.body as OrderRefuseInput).reason) };
  res.json(body);
});
