import cors from "cors";
import express, { type Request, type Response } from "express";
import helmet from "helmet";
import morgan from "morgan";
import { pingDB } from "./config/db.js";
import { env } from "./config/env.js";
import {
  errorHandler,
  notFoundHandler,
} from "./middleware/error.middleware.js";
import { apiRateLimiter } from "./middleware/rateLimit.middleware.js";
import { authRoutes } from "./modules/auth/auth.routes.js";
import { eventRoutes } from "./modules/events/event.routes.js";
import { participantRoutes } from "./modules/participants/participant.routes.js";
import { userRoutes } from "./modules/users/user.routes.js";
import { sendResponse } from "./utils/ApiResponse.js";

export function createApp() {
  const app = express();

  app.set("trust proxy", 1);

  // Security headers
  app.use(helmet());

  // Strict CORS allowlist
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || env.allowedOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new Error(`CORS: Origin ${origin} is not allowed`));
      },
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization", "x-auth-signature"],
    })
  );

  // Request logging & body size limits
  app.use(morgan(env.NODE_ENV === "production" ? "combined" : "dev"));
  app.use(express.json({ limit: "100kb" }));
  app.use(express.urlencoded({ extended: true, limit: "100kb" }));

  // Rate limiting on API routes
  app.use("/api", apiRateLimiter);

  // Root & health check
  app.get("/", (_req: Request, res: Response) => {
    sendResponse(
      res,
      200,
      "Kindora — Together We Make a Difference API",
      { status: "online" }
    );
  });

  app.get("/api/health", async (_req: Request, res: Response) => {
    const dbConnected = await pingDB();
    const statusCode = dbConnected ? 200 : 503;

    res.status(statusCode).json({
      success: dbConnected,
      message: dbConnected
        ? "Server is healthy"
        : "Server is degraded: database unavailable",
      data: {
        status: dbConnected ? "ok" : "degraded",
        database: dbConnected ? "connected" : "disconnected",
        environment: env.NODE_ENV,
        uptimeSeconds: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
      },
    });
  });

  // Feature routes
  app.use("/api/auth", authRoutes);
  app.use("/api/events", eventRoutes);
  app.use("/api/users", userRoutes);
  app.use("/api/participants", participantRoutes);

  // Error handling
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
