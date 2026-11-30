import { Router } from "express";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { writeRateLimiter } from "../../middleware/rateLimit.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import { getMe, updateMe } from "./user.controller.js";
import { updateProfileSchema } from "./user.validation.js";

const router = Router();

router.get("/me", requireAuth, getMe);
router.patch(
  "/me",
  requireAuth,
  writeRateLimiter,
  validate({ body: updateProfileSchema }),
  updateMe
);

export const userRoutes = router;
