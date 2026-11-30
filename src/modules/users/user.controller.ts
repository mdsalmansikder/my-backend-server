import type { Request, Response } from "express";
import { sendResponse } from "../../utils/ApiResponse.js";
import { catchAsync } from "../../utils/catchAsync.js";
import * as userService from "./user.service.js";
import type { UpdateProfileInput } from "./user.validation.js";

export const getMe = catchAsync(async (req: Request, res: Response) => {
  const profile = await userService.getMyProfile(req.user!.userId);
  sendResponse(res, 200, "User profile retrieved successfully", profile);
});

export const updateMe = catchAsync(async (req: Request, res: Response) => {
  const updated = await userService.updateMyProfile(
    req.user!.userId,
    req.body as UpdateProfileInput
  );
  sendResponse(res, 200, "User profile updated successfully", updated);
});
