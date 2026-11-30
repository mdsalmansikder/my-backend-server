import type { Response } from "express";
import type { PaginationMeta } from "../types/index.js";

interface ApiResponsePayload<T> {
  success: true;
  message: string;
  data: T;
  meta?: PaginationMeta;
}

export function sendResponse<T>(
  res: Response,
  statusCode: number,
  message: string,
  data: T,
  meta?: PaginationMeta
): Response<ApiResponsePayload<T>> {
  const payload: ApiResponsePayload<T> = {
    success: true,
    message,
    data,
  };

  if (meta) {
    payload.meta = meta;
  }

  return res.status(statusCode).json(payload);
}
