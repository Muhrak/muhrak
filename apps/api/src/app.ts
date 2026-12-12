import cors from "cors";
import express, { Router } from "express";
import helmet from "helmet";
import { env } from "./config/env";
import { adminRouter } from "./modules/admin";
import { manufacturersAdminRouter } from "./modules/manufacturers";
import { buyerAiRouter, sellerAiRouter } from "./modules/ai";
import { buyerChatRouter, sellerChatRouter } from "./modules/chat";
import { authRouter } from "./modules/auth";
import { buyerGarageRouter, garageRouter, sellerGarageRouter } from "./modules/garage";
import { catalogRouter, sellerProductsRouter } from "./modules/catalog";
import { publicStoreDocumentRouter, sellerStoreDocumentRouter } from "./modules/document";
import { healthRouter } from "./modules/health/health.routes";
import { maintenanceGate, statusRouter } from "./modules/maintenance";
import { buyerOrderRouter, sellerOrderRouter } from "./modules/order";
import { buyerOrderPayRouter, buyerPaymentRouter, paymentWebhookRouter } from "./modules/payment";
import { buyerQuoteRouter, sellerQuoteRouter } from "./modules/quotation";
import { buyerRfqRouter, sellerRfqRouter } from "./modules/rfq";
import { sellerRouter } from "./modules/seller";
import { partSearchRouter, storefrontRouter } from "./modules/storefront";
import { uploadRouter } from "./modules/upload";
import { errorHandler, notFoundHandler } from "./shared/http";
import { limitByIp } from "./shared/rate-limit";

export function createApp() {
  const app = express();

  app.disable("x-powered-by");
  // Proxies in front of the API (Railway, the web app's /api proxy). Needed
  // for the real client IP in rate limits; see TRUST_PROXY_HOPS in env.ts.
  app.set("trust proxy", env.TRUST_PROXY_HOPS);
  app.use(helmet());
  app.use(cors({ origin: env.CORS_ORIGINS, credentials: false }));
  // Payment gateway webhooks (Day 12): BEFORE the JSON parser, because the
  // signature is checked over the exact bytes received. Outside /v1's
  // maintenance gate on purpose: they report money that has already moved
  // and must never be refused. Their own rate limit is in the router.
  app.use("/v1/payments/webhook", paymentWebhookRouter);
  app.use(express.json({ limit: "100kb" }));

  app.use("/health", healthRouter);

  // Every business endpoint lives under /v1. Old mobile app versions stay in
  // use for months, so a breaking change means adding /v2, never editing /v1.
  const v1 = Router();
  // Ceiling for any single IP across the whole API; endpoints add tighter limits.
  v1.use(limitByIp({ name: "api:ip", max: 600, windowMs: 60_000 }));
  // Maintenance mode: 503 for the parts of the site an admin has taken
  // offline. Before every router; the admin console is never blocked.
  v1.use(maintenanceGate);
  v1.use("/status", statusRouter);
  v1.use("/auth", authRouter);
  v1.use("/uploads", uploadRouter);
  v1.use("/catalog", catalogRouter);
  // Public: verified sellers and their live products.
  v1.use("/sellers", publicStoreDocumentRouter);
  v1.use("/sellers", storefrontRouter);
  v1.use("/parts", partSearchRouter);
  v1.use("/garage", garageRouter);
  // The signed-in buyer's own data.
  v1.use("/buyer/rfqs", buyerRfqRouter);
  v1.use("/buyer/garage", buyerGarageRouter);
  v1.use("/seller/garage", sellerGarageRouter);
  v1.use("/buyer/quotes", buyerQuoteRouter);
  v1.use("/buyer/orders", buyerOrderPayRouter);
  v1.use("/buyer/orders", buyerOrderRouter);
  v1.use("/buyer/payments", buyerPaymentRouter);
  // Before /seller: these sub-routers have their own auth and limits.
  v1.use("/seller/products", sellerProductsRouter);
  v1.use("/seller/store-documents", sellerStoreDocumentRouter);
  v1.use("/seller/rfqs", sellerRfqRouter);
  v1.use("/seller/quotes", sellerQuoteRouter);
  v1.use("/seller/orders", sellerOrderRouter);
  v1.use("/seller/ai", sellerAiRouter);
  v1.use("/buyer/ai", buyerAiRouter);
  v1.use("/buyer/chat", buyerChatRouter);
  v1.use("/seller/chat", sellerChatRouter);
  v1.use("/seller", sellerRouter);
  // Before /admin: Muhrak-managed manufacturers (11 Dec 2026), with their own admin guard and limits.
  v1.use("/admin/manufacturers", manufacturersAdminRouter);
  v1.use("/admin", adminRouter);
  app.use("/v1", v1);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
