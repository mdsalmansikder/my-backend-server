import { z } from "zod";

export const exchangeTokenBodySchema = z
  .object({
    authUserId: z.string().min(1).optional(),
    email: z.string().email().optional(),
    name: z.string().min(1).max(100).optional(),
    photoURL: z.string().url().optional(),
    timestamp: z.number().int().optional(),
  })
  .optional();
