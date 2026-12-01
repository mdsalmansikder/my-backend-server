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
      .refine(
        (url) =>
          url === "" ||
          ((url.startsWith("http://") || url.startsWith("https://")) &&
            z.string().url().safeParse(url).success),
        "photoURL must be empty or a valid http/https URL"
      )
      .optional(),
  })
  .refine((data) => data.name !== undefined || data.photoURL !== undefined, {
    message: "At least one field (name or photoURL) must be provided",
  });

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
