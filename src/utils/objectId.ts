import { ObjectId } from "mongodb";
import { ApiError } from "./ApiError.js";

/**
 * Safely parse a string into a MongoDB ObjectId, throwing a 400 ApiError if invalid.
 */
export function parseObjectId(value: string, label = "ID"): ObjectId {
  if (!ObjectId.isValid(value)) {
    throw new ApiError(400, `Invalid ${label} format`);
  }
  return new ObjectId(value);
}

/**
 * Escape special regex characters in user-provided search strings.
 */
export function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
