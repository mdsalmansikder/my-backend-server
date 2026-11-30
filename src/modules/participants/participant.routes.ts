import { Router } from "express";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { getMyJoinedEvents } from "./participant.controller.js";

const router = Router();

router.get("/my-events", requireAuth, getMyJoinedEvents);

export const participantRoutes = router;
