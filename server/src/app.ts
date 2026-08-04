import express, { type Express } from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { env } from "./lib/env";
import { authRouter } from "./routes/auth.routes";
import { carRouter } from "./routes/car.routes";
import { bookingRouter, pricingRouter } from "./routes/booking.routes";
import {
  messageRouter,
  moderationRouter,
  negotiationRouter,
} from "./routes/negotiation.routes";
import { notificationRouter } from "./routes/notification.routes";
import { reviewRouter } from "./routes/review.routes";
import { adminRouter } from "./routes/admin.routes";
import { feedRouter } from "./routes/feed.routes";
import { aiRouter } from "./routes/ai.routes";
import { cronRouter, escrowRouter, payoutRouter } from "./routes/escrow.routes";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler";

/**
 * Builds the Express app with all security & parsing middleware applied.
 * Kept separate from server bootstrap (listen/Vite wiring) so it can be
 * imported directly in tests without binding a port.
 */
export function createApp(): Express {
  const app = express();

  // Behind a load balancer, rate limiting and logging need the real client
  // IP from X-Forwarded-For. `1` = trust exactly one proxy hop, which is
  // safe; `true` would let any client spoof the header.
  app.set("trust proxy", 1);
  app.disable("x-powered-by");

  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGIN,
      credentials: true,
    })
  );
  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());

  // --- API routes ---
  app.use("/api/auth", authRouter);
  app.use("/api/cars", carRouter);
  app.use("/api/bookings", bookingRouter);
  app.use("/api/pricing", pricingRouter);
  app.use("/api/negotiations", negotiationRouter);
  app.use("/api/messages", messageRouter);
  app.use("/api/moderation", moderationRouter);
  app.use("/api/notifications", notificationRouter);
  app.use("/api/reviews", reviewRouter);
  app.use("/api/admin", adminRouter);
  app.use("/api/feed", feedRouter);
  app.use("/api/gemini", aiRouter);
  app.use("/api/escrow", escrowRouter);
  app.use("/api/payouts", payoutRouter);
  app.use("/api/cron", cronRouter);

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", timestamp: new Date().toISOString() });
  });

  // Unmatched /api/* paths get the standard JSON envelope, not Express's
  // default HTML page. Scoped to /api so the SPA fallback still works.
  app.use("/api", notFoundHandler);

  // Must be the last middleware registered.
  app.use(errorHandler);

  return app;
}
