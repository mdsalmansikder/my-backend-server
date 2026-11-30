import { Router } from "express";
import { authRateLimiter } from "../../middleware/rateLimit.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import { exchangeToken } from "./auth.controller.js";
import { exchangeTokenBodySchema } from "./auth.validation.js";

const router = Router();

router.post(
  "/token",
  authRateLimiter,
  validate({ body: exchangeTokenBodySchema }),
  exchangeToken
);

export const authRoutes = router;
