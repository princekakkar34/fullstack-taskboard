import { Router } from "express";
import { taskCreateSchema, taskUpdateSchema } from "../../shared/schemas";
import { prisma } from "./db";
import { HttpError } from "./http";

export const tasksRouter = Router();

// requireAuth runs before this router (see app.ts) and sets res.locals.userId.
// Every query below filters by userId, so one user can never touch another's tasks.

tasksRouter.get("/", async (_req, res) => {
  res.json(await prisma.task.findMany({ where: { userId: res.locals.userId }, orderBy: { createdAt: "asc" } }));
});

tasksRouter.post("/", async (req, res) => {
  const data = taskCreateSchema.parse(req.body);
  res.status(201).json(await prisma.task.create({ data: { ...data, userId: res.locals.userId } }));
});

tasksRouter.patch("/:id", async (req, res) => {
  const data = taskUpdateSchema.parse(req.body);
  const { count } = await prisma.task.updateMany({ where: { id: req.params.id, userId: res.locals.userId }, data });
  if (!count) throw new HttpError(404, "Task not found");
  res.json(await prisma.task.findUniqueOrThrow({ where: { id: req.params.id } }));
});

tasksRouter.delete("/:id", async (req, res) => {
  const { count } = await prisma.task.deleteMany({ where: { id: req.params.id, userId: res.locals.userId } });
  if (!count) throw new HttpError(404, "Task not found");
  res.status(204).end();
});
