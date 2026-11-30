import { ObjectId } from "mongodb";
import { z } from "zod";
import { EVENT_TYPES } from "../../types/index.js";

const httpUrlSchema = z
  .string()
  .trim()
  .url("Must be a valid URL")
  .refine(
    (url) => url.startsWith("http://") || url.startsWith("https://"),
    "URL must use http or https protocol"
  );

const futureDateSchema = z.coerce
  .date({ message: "eventDate must be a valid date" })
  .refine((date) => date.getTime() > Date.now(), {
    message: "eventDate must be in the future",
  });

export const eventIdParamSchema = z.object({
  id: z.string().refine((val) => ObjectId.isValid(val), {
    message: "Invalid event ID format",
  }),
});

export const listEventsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  search: z.string().trim().max(100).optional(),
  eventType: z.enum(EVENT_TYPES).optional(),
});

export const createEventSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "Title must be at least 3 characters")
    .max(150, "Title cannot exceed 150 characters"),
  description: z
    .string()
    .trim()
    .min(20, "Description must be at least 20 characters")
    .max(5000, "Description cannot exceed 5000 characters"),
  eventType: z.enum(EVENT_TYPES, {
    message: `eventType must be one of: ${EVENT_TYPES.join(", ")}`,
  }),
  thumbnailImage: httpUrlSchema,
  location: z
    .string()
    .trim()
    .min(3, "Location must be at least 3 characters")
    .max(200, "Location cannot exceed 200 characters"),
  eventDate: futureDateSchema,
});

export const updateEventSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(3, "Title must be at least 3 characters")
      .max(150, "Title cannot exceed 150 characters")
      .optional(),
    description: z
      .string()
      .trim()
      .min(20, "Description must be at least 20 characters")
      .max(5000, "Description cannot exceed 5000 characters")
      .optional(),
    eventType: z
      .enum(EVENT_TYPES, {
        message: `eventType must be one of: ${EVENT_TYPES.join(", ")}`,
      })
      .optional(),
    thumbnailImage: httpUrlSchema.optional(),
    location: z
      .string()
      .trim()
      .min(3, "Location must be at least 3 characters")
      .max(200, "Location cannot exceed 200 characters")
      .optional(),
    eventDate: futureDateSchema.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided for update",
  });

export type ListEventsQuery = z.infer<typeof listEventsQuerySchema>;
export type CreateEventInput = z.infer<typeof createEventSchema>;
export type UpdateEventInput = z.infer<typeof updateEventSchema>;
