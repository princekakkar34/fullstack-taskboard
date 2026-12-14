import { z } from "zod";

export const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  password: z.string().min(8, "Use at least 8 characters").max(72, "Use at most 72 characters"),
});

export const statusSchema = z.enum(["TODO", "IN_PROGRESS", "DONE"]);

export const taskCreateSchema = z.object({
  title: z.string().trim().min(1, "Give the task a title").max(120, "Keep the title under 120 characters"),
  description: z.string().trim().max(1000, "Keep the description under 1000 characters").default(""),
});

export const taskUpdateSchema = z
  .object({
    title: z.string().trim().min(1).max(120).optional(),
    description: z.string().trim().max(1000).optional(),
    status: statusSchema.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, "Nothing to update");

export type Credentials = z.infer<typeof credentialsSchema>;
export type Status = z.infer<typeof statusSchema>;
export type TaskCreate = z.infer<typeof taskCreateSchema>;
