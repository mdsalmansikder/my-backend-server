import type { NextFunction, Request, Response } from "express";
import { errors as JoseErrors } from "jose";
import { isTransientMongoError } from "../config/db.js";
import { ZodError } from "zod";
import { env } from "../config/env.js";
import { ApiError } from "../utils/ApiError.js";

export function notFoundHandler(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`));
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  let statusCode = 500;
  let message = "Internal server error";
  let errors: Array<{ field: string; message: string }> = [];

  if (err instanceof ApiError) {
    statusCode = err.statusCode;
    message = err.message;
    errors = err.errors;
  } else if (err instanceof ZodError) {
    statusCode = 400;
    message = "Validation failed";
    errors = err.issues.map((issue) => ({
      field: issue.path.join(".") || "input",
      message: issue.message,
    }));
  } else if (
    err instanceof JoseErrors.JWTExpired ||
    err instanceof JoseErrors.JWTInvalid ||
    err instanceof JoseErrors.JWSSignatureVerificationFailed ||
    err instanceof JoseErrors.JWTClaimValidationFailed ||
    err instanceof JoseErrors.JOSEError
  ) {
    statusCode = 401;
    message =
      err instanceof JoseErrors.JWTExpired
        ? "Authentication token has expired"
        : "Invalid authentication token";
  } else if (err instanceof Error && err.name === "BSONError") {
    statusCode = 400;
    message = "Invalid identifier format";
  } else if (isMongoDuplicateKeyError(err)) {
    statusCode = 409;
    message = "Resource already exists";
  } else if (isTransientMongoError(err)) {
    statusCode = 503;
    message = "Database is temporarily unavailable";
  } else if (isJsonSyntaxError(err)) {
    statusCode = 400;
    message = "Malformed JSON request body";
  } else if (err instanceof Error && err.message.startsWith("CORS:")) {
    statusCode = 403;
    message = err.message;
  }

  if (statusCode >= 500) {
    console.error("[Server Error]", {
      message: err instanceof Error ? err.message : String(err),
      ...(env.NODE_ENV !== "production" && err instanceof Error
        ? { stack: err.stack }
        : {}),
    });
  }

  res.status(statusCode).json({
    success: false,
    message,
    ...(errors.length > 0 ? { errors } : {}),
    ...(env.NODE_ENV === "development" && statusCode >= 500 && err instanceof Error
      ? { stack: err.stack }
      : {}),
  });
}

function isMongoDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: unknown }).code === 11000
  );
}

function isJsonSyntaxError(err: unknown): boolean {
  return (
    err instanceof SyntaxError &&
    "status" in err &&
    (err as { status?: unknown }).status === 400
  );
}
