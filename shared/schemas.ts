import { z } from "zod";

export const MAX_LABELS = 5;
export const MAX_LABEL_LENGTH = 20;
export const MAX_SUBTASKS = 30;

export const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  password: z.string().min(8, "Use at least 8 characters").max(72, "Use at most 72 characters"),
});

export const statusSchema = z.enum(["TODO", "IN_PROGRESS", "DONE"]);

// ---- labels: stored as a Postgres text[]; normalised (trimmed, lower-case, de-duplicated) ----
const labelSchema = z.string().trim().toLowerCase().min(1).max(MAX_LABEL_LENGTH);
export const labelsSchema = z
  .array(labelSchema)
  .max(MAX_LABELS, `Use at most ${MAX_LABELS} labels`)
  .transform((labels) => [...new Set(labels)]);

/** "Bug, urgent ,bug" -> ["bug", "urgent"]  (what the form's single text box turns into) */
export const labelsFromText = (text: string) => [
  ...new Set(text.split(",").map((l) => l.trim().toLowerCase()).filter(Boolean)),
];
export const labelsToText = (labels: string[]) => labels.join(", ");

// ---- due dates: "YYYY-MM-DD" strings end to end (stored in Postgres as a DATE, so no time zones involved) ----
export const isValidIsoDate = (s: string) => {
  const d = new Date(`${s}T00:00:00.000Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};
const isoDate = z.string().refine(isValidIsoDate, "Use a valid date");

// ---- tasks ----
const title = z.string().trim().min(1, "Give the task a title").max(120, "Keep the title under 120 characters");
const description = z.string().trim().max(1000, "Keep the description under 1000 characters");

export const taskCreateSchema = z.object({
  title,
  description: description.default(""),
  labels: labelsSchema.default([]),
  dueDate: isoDate.nullable().default(null),
});

export const taskUpdateSchema = z
  .object({
    title: title.optional(),
    description: description.optional(),
    labels: labelsSchema.optional(),
    dueDate: isoDate.nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, "Nothing to update");

/** Moving a card: target column and the position it should take there (0 = top). */
export const moveSchema = z.object({ status: statusSchema, index: z.number().int().min(0).max(10_000) });

/** What the create/edit form edits. Labels are one comma-separated text box. */
export const taskFormSchema = z.object({
  title,
  description: description.default(""),
  labels: z
    .string()
    .default("")
    .refine(
      (text) => {
        const labels = labelsFromText(text);
        return labels.length <= MAX_LABELS && labels.every((l) => l.length <= MAX_LABEL_LENGTH);
      },
      `Up to ${MAX_LABELS} labels, ${MAX_LABEL_LENGTH} characters each, separated by commas`,
    ),
  dueDate: z.string().default("").refine((v) => v === "" || isValidIsoDate(v), "Use a valid date"),
});

// ---- checklist items ----
const subtaskTitle = z.string().trim().min(1, "Write the item").max(120, "Keep it under 120 characters");
export const subtaskCreateSchema = z.object({ title: subtaskTitle });
export const subtaskUpdateSchema = z
  .object({ title: subtaskTitle.optional(), done: z.boolean().optional() })
  .refine((v) => Object.keys(v).length > 0, "Nothing to update");

export type Credentials = z.infer<typeof credentialsSchema>;
export type Status = z.infer<typeof statusSchema>;
export type TaskForm = z.infer<typeof taskFormSchema>;
export type SubtaskCreate = z.infer<typeof subtaskCreateSchema>;
