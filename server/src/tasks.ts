import { Router, type Request, type Response } from "express";
import {
  MAX_SUBTASKS,
  subtaskCreateSchema,
  subtaskUpdateSchema,
  taskCreateSchema,
  taskUpdateSchema,
} from "../../shared/schemas";
import { prisma } from "./db";
import { HttpError } from "./http";

export const tasksRouter = Router();

// requireAuth runs before this router (see app.ts) and sets res.locals.userId.
// Every query is scoped to that user, so one user can never touch another's data.

const withSubtasks = { subtasks: { orderBy: { createdAt: "asc" as const } } };

tasksRouter.get("/", async (_req, res) => {
  res.json(
    await prisma.task.findMany({
      where: { userId: res.locals.userId },
      orderBy: { createdAt: "asc" },
      include: withSubtasks,
    }),
  );
});

tasksRouter.post("/", async (req, res) => {
  const data = taskCreateSchema.parse(req.body);
  res.status(201).json(await prisma.task.create({ data: { ...data, userId: res.locals.userId }, include: withSubtasks }));
});

tasksRouter.patch("/:id", async (req, res) => {
  const data = taskUpdateSchema.parse(req.body);
  const { count } = await prisma.task.updateMany({ where: { id: req.params.id, userId: res.locals.userId }, data });
  if (!count) throw new HttpError(404, "Task not found");
  res.json(await prisma.task.findUniqueOrThrow({ where: { id: req.params.id }, include: withSubtasks }));
});

tasksRouter.delete("/:id", async (req, res) => {
  // Subtasks go too: the foreign key is ON DELETE CASCADE.
  const { count } = await prisma.task.deleteMany({ where: { id: req.params.id, userId: res.locals.userId } });
  if (!count) throw new HttpError(404, "Task not found");
  res.status(204).end();
});

// ---- checklist items ----
// Ownership is checked once, on the parent task; subtask queries then only need taskId.
async function ownedTaskId(req: Request, res: Response) {
  const task = await prisma.task.findFirst({
    where: { id: req.params.id as string, userId: res.locals.userId },
    select: { id: true },
  });
  if (!task) throw new HttpError(404, "Task not found");
  return task.id;
}

tasksRouter.post("/:id/subtasks", async (req, res) => {
  const taskId = await ownedTaskId(req, res);
  const data = subtaskCreateSchema.parse(req.body);
  if ((await prisma.subtask.count({ where: { taskId } })) >= MAX_SUBTASKS) {
    throw new HttpError(400, `A task can have at most ${MAX_SUBTASKS} checklist items`);
  }
  res.status(201).json(await prisma.subtask.create({ data: { ...data, taskId } }));
});

tasksRouter.patch("/:id/subtasks/:subId", async (req, res) => {
  const taskId = await ownedTaskId(req, res);
  const data = subtaskUpdateSchema.parse(req.body);
  const { count } = await prisma.subtask.updateMany({ where: { id: req.params.subId, taskId }, data });
  if (!count) throw new HttpError(404, "Checklist item not found");
  res.json(await prisma.subtask.findUniqueOrThrow({ where: { id: req.params.subId } }));
});

tasksRouter.delete("/:id/subtasks/:subId", async (req, res) => {
  const taskId = await ownedTaskId(req, res);
  const { count } = await prisma.subtask.deleteMany({ where: { id: req.params.subId, taskId } });
  if (!count) throw new HttpError(404, "Checklist item not found");
  res.status(204).end();
});
