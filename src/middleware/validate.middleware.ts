import type { NextFunction, Request, Response } from "express";
import type { ZodTypeAny } from "zod";
import { ApiError } from "../utils/ApiError.js";

interface ValidationSchemas {
  body?: ZodTypeAny;
  query?: ZodTypeAny;
  params?: ZodTypeAny;
}

/**
 * Validate request body, query, and params against Zod schemas.
 */
export function validate(schemas: ValidationSchemas) {
  return (req: Request, res: Response, next: NextFunction): void => {
    try {
      if (schemas.params) {
        const result = schemas.params.safeParse(req.params);
        if (!result.success) {
          throw new ApiError(
            400,
            "Invalid route parameters",
            result.error.issues.map((issue) => ({
              field: issue.path.join(".") || "params",
              message: issue.message,
            }))
          );
        }
        res.locals.validatedParams = result.data;
      }

      if (schemas.query) {
        const result = schemas.query.safeParse(req.query);
        if (!result.success) {
          throw new ApiError(
            400,
            "Invalid query parameters",
            result.error.issues.map((issue) => ({
              field: issue.path.join(".") || "query",
              message: issue.message,
            }))
          );
        }
        res.locals.validatedQuery = result.data;
      }

      if (schemas.body) {
        const result = schemas.body.safeParse(req.body);
        if (!result.success) {
          throw new ApiError(
            400,
            "Validation failed",
            result.error.issues.map((issue) => ({
              field: issue.path.join(".") || "body",
              message: issue.message,
            }))
          );
        }
        req.body = result.data;
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}
