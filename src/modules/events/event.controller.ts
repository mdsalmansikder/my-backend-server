import type { Request, Response } from "express";
import { sendResponse } from "../../utils/ApiResponse.js";
import { catchAsync } from "../../utils/catchAsync.js";
import * as eventService from "./event.service.js";
import type {
  CreateEventInput,
  ListEventsQuery,
  UpdateEventInput,
} from "./event.validation.js";

export const getEvents = catchAsync(async (_req: Request, res: Response) => {
  const query = res.locals.validatedQuery as ListEventsQuery;
  const result = await eventService.listUpcomingEvents(query);
  sendResponse(
    res,
    200,
    "Upcoming events retrieved successfully",
    result.events,
    result.meta
  );
});

export const getRecentEvents = catchAsync(
  async (_req: Request, res: Response) => {
    const events = await eventService.getRecentUpcomingEvents();
    sendResponse(
      res,
      200,
      "Recent upcoming events retrieved successfully",
      events
    );
  }
);

export const getEvent = catchAsync(async (req: Request, res: Response) => {
  const event = await eventService.getEventById(String(req.params.id));
  sendResponse(res, 200, "Event details retrieved successfully", event);
});

export const createEvent = catchAsync(async (req: Request, res: Response) => {
  const event = await eventService.createEvent(
    req.body as CreateEventInput,
    req.user!
  );
  sendResponse(res, 201, "Event created successfully", event);
});

export const getMyEvents = catchAsync(async (req: Request, res: Response) => {
  const events = await eventService.getMyCreatedEvents(req.user!.userId);
  sendResponse(res, 200, "Your created events retrieved successfully", events);
});

export const updateEvent = catchAsync(async (req: Request, res: Response) => {
  const updated = await eventService.updateEvent(
    String(req.params.id),
    req.user!.userId,
    req.body as UpdateEventInput
  );
  sendResponse(res, 200, "Event updated successfully", updated);
});

export const deleteEvent = catchAsync(async (req: Request, res: Response) => {
  const result = await eventService.deleteEvent(
    String(req.params.id),
    req.user!.userId
  );
  sendResponse(res, 200, "Event deleted successfully", result);
});
