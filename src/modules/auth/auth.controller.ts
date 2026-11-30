import type { Request, Response } from "express";
import { sendResponse } from "../../utils/ApiResponse.js";
import { catchAsync } from "../../utils/catchAsync.js";
import * as authService from "./auth.service.js";

export const exchangeToken = catchAsync(async (req: Request, res: Response) => {
  const result = await authService.exchangeSessionForJWT({
    cookieHeader: req.headers.cookie,
    authHeader: req.headers.authorization,
    signatureHeader: req.headers["x-auth-signature"] as string | undefined,
    body: req.body,
  });

  sendResponse(res, 200, "Authentication token issued successfully", result);
});
