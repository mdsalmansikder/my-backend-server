import type { Request, Response } from "express";
import { sendResponse } from "../../utils/ApiResponse.js";
import { catchAsync } from "../../utils/catchAsync.js";
import * as statsService from "./stats.service.js";

export const getStats = catchAsync(async (_req: Request, res: Response) => {
  const stats = await statsService.getPlatformStats();
  sendResponse(res, 200, "Platform statistics retrieved successfully", stats);
});
