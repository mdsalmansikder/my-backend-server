import cors from "cors";
import express, {
  type NextFunction,
  type Request,
  type Response,
} from "express";
import { toNodeHandler } from "better-auth/node";
import helmet from "helmet";
import morgan from "morgan";
import { createAuth } from "./config/auth.js";
import { connectDB, isTransientMongoError, pingDB } from "./config/db.js";
import { env } from "./config/env.js";
import {
  errorHandler,
  notFoundHandler,
} from "./middleware/error.middleware.js";
import { apiRateLimiter } from "./middleware/rateLimit.middleware.js";
import { ApiError } from "./utils/ApiError.js";
import { authRoutes } from "./modules/auth/auth.routes.js";
import { eventRoutes } from "./modules/events/event.routes.js";
import { participantRoutes } from "./modules/participants/participant.routes.js";
import { statsRoutes } from "./modules/stats/stats.routes.js";
import { userRoutes } from "./modules/users/user.routes.js";
import { sendResponse } from "./utils/ApiResponse.js";

export function createApp() {
  const app = express();
  let betterAuthHandler: ReturnType<typeof toNodeHandler> | null = null;

  const handleBetterAuth = async (
    req: Request,
    res: Response,
    next: NextFunction
  ) => {
    try {
      await connectDB();
    } catch (error) {
      const temporarilyUnavailable = isTransientMongoError(error);
      console.error(
        "[Better Auth] Database connection failed:",
        error instanceof Error ? error.name : "UnknownError"
      );
      next(
        new ApiError(
          temporarilyUnavailable ? 503 : 500,
          temporarilyUnavailable
            ? "Authentication service is temporarily unavailable"
            : "Authentication service could not initialize its database"
        )
      );
      return;
    }

    try {
      if (!betterAuthHandler) {
        betterAuthHandler = toNodeHandler(createAuth());
      }
      await betterAuthHandler(req, res);
    } catch (error) {
      next(error);
    }
  };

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

  // Request logging
  app.use(morgan(env.NODE_ENV === "production" ? "combined" : "dev"));

  // Rate limit API routes and let Better Auth handle its own request bodies.
  app.use("/api", apiRateLimiter);
  app.all("/api/better-auth", handleBetterAuth);
  app.all("/api/better-auth/*splat", handleBetterAuth);

  app.use(express.json({ limit: "100kb" }));
  app.use(express.urlencoded({ extended: true, limit: "100kb" }));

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
    let connectionFailure: unknown;
    try {
      await connectDB();
    } catch (error) {
      connectionFailure = error;
      console.error(
        "[Health Check] MongoDB connection failed:",
        error instanceof Error ? `${error.name}: ${error.message}` : "UnknownError"
      );
    }

    const dbConnected = await pingDB();
    const statusCode = dbConnected
      ? 200
      : connectionFailure && !isTransientMongoError(connectionFailure)
        ? 500
        : 503;

    res.status(statusCode).json({
      success: dbConnected,
      message: dbConnected
        ? "Server is healthy"
        : statusCode === 503
          ? "Server is degraded: database unavailable"
          : "Server configuration error: database initialization failed",
      data: {
        status: dbConnected ? "ok" : statusCode === 503 ? "degraded" : "error",
        database: dbConnected ? "connected" : "disconnected",
        environment: env.NODE_ENV,
        uptimeSeconds: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
      },
    });
  });

  app.use("/api", async (_req, _res, next) => {
    try {
      await connectDB();
      next();
    } catch (error) {
      const temporarilyUnavailable = isTransientMongoError(error);
      console.error(
        "[Database] Connection failed for API request:",
        error instanceof Error ? `${error.name}: ${error.message}` : "UnknownError"
      );
      next(
        new ApiError(
          temporarilyUnavailable ? 503 : 500,
          temporarilyUnavailable
            ? "Database is temporarily unavailable"
            : "Database could not be initialized"
        )
      );
    }
  });

  // Feature routes
  app.use("/api/auth", authRoutes);
  app.use("/api/events", eventRoutes);
  app.use("/api/users", userRoutes);
  app.use("/api/participants", participantRoutes);
  app.use("/api/stats", statsRoutes);

  // Error handling
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
