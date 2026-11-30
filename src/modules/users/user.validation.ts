import { z } from "zod";

export const updateProfileSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Name must be at least 2 characters")
      .max(100, "Name cannot exceed 100 characters")
      .optional(),
    photoURL: z
      .string()
      .trim()
      .url("photoURL must be a valid URL")
      .refine(
        (url) => url.startsWith("http://") || url.startsWith("https://"),
        "photoURL must use http or https protocol"
      )
      .optional(),
  })
  .refine((data) => data.name !== undefined || data.photoURL !== undefined, {
    message: "At least one field (name or photoURL) must be provided",
  });

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
