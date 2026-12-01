import type { Request, Response } from "express";
import { sendResponse } from "../../utils/ApiResponse.js";
import { catchAsync } from "../../utils/catchAsync.js";
import * as participantService from "./participant.service.js";

export const joinEvent = catchAsync(async (req: Request, res: Response) => {
  const participant = await participantService.joinEvent(
    String(req.params.id),
    req.user!
  );
  sendResponse(res, 201, "Successfully joined the event", participant);
});

export const leaveEvent = catchAsync(async (req: Request, res: Response) => {
  const result = await participantService.leaveEvent(
    String(req.params.id),
    req.user!
  );
  sendResponse(res, 200, "You have left the event", result);
});

export const getEventParticipants = catchAsync(
  async (req: Request, res: Response) => {
    const participants = await participantService.getParticipantsByEventId(
      String(req.params.id)
    );
    sendResponse(
      res,
      200,
      "Event participants retrieved successfully",
      participants
    );
  }
);

export const getMyJoinedEvents = catchAsync(
  async (req: Request, res: Response) => {
    const joinedEvents = await participantService.getMyJoinedEvents(
      req.user!.userId
    );
    sendResponse(
      res,
      200,
      "Joined events retrieved successfully",
      joinedEvents
    );
  }
);
