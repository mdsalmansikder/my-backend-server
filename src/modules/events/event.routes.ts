import { Router } from "express";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { writeRateLimiter } from "../../middleware/rateLimit.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import {
  getEventParticipants,
  joinEvent,
  leaveEvent,
} from "../participants/participant.controller.js";
import {
  createEvent,
  deleteEvent,
  getEvent,
  getEvents,
  getMyEvents,
  getRecentEvents,
  updateEvent,
} from "./event.controller.js";
import {
  createEventSchema,
  eventIdParamSchema,
  listEventsQuerySchema,
  updateEventSchema,
} from "./event.validation.js";

const router = Router();

// Public collection routes (specific static paths before :id)
router.get("/", validate({ query: listEventsQuerySchema }), getEvents);
router.get("/recent", getRecentEvents);

// Protected static route before :id
router.get("/my-events", requireAuth, getMyEvents);

// Public single event & participants
router.get("/:id", validate({ params: eventIdParamSchema }), getEvent);
router.get(
  "/:id/participants",
  validate({ params: eventIdParamSchema }),
  getEventParticipants
);

// Protected event mutations & joining
router.post(
  "/",
  requireAuth,
  writeRateLimiter,
  validate({ body: createEventSchema }),
  createEvent
);

router.put(
  "/:id",
  requireAuth,
  writeRateLimiter,
  validate({ params: eventIdParamSchema, body: updateEventSchema }),
  updateEvent
);

router.delete(
  "/:id",
  requireAuth,
  writeRateLimiter,
  validate({ params: eventIdParamSchema }),
  deleteEvent
);

router.post(
  "/:id/join",
  requireAuth,
  writeRateLimiter,
  validate({ params: eventIdParamSchema }),
  joinEvent
);

router.delete(
  "/:id/leave",
  requireAuth,
  writeRateLimiter,
  validate({ params: eventIdParamSchema }),
  leaveEvent
);

export const eventRoutes = router;
