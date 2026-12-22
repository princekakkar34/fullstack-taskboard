import { Router, type Request, type Response } from "express";
import { insertAt } from "../../shared/order";
import {
  MAX_SUBTASKS,
  moveSchema,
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
const columnOrder = [{ position: "asc" as const }, { createdAt: "asc" as const }];

// Due dates are "YYYY-MM-DD" strings in the API and a DATE column in Postgres.
const toDbDate = (d: string | null | undefined) => (d == null ? d : new Date(`${d}T00:00:00.000Z`));
const toApi = <T extends { dueDate: Date | null }>(t: T) => ({ ...t, dueDate: t.dueDate ? t.dueDate.toISOString().slice(0, 10) : null });

tasksRouter.get("/", async (_req, res) => {
  const tasks = await prisma.task.findMany({ where: { userId: res.locals.userId }, orderBy: columnOrder, include: withSubtasks });
  res.json(tasks.map(toApi));
});

tasksRouter.post("/", async (req, res) => {
  const { dueDate, ...data } = taskCreateSchema.parse(req.body);
  const userId = res.locals.userId;
  // New tasks go to the bottom of "To do".
  const last = await prisma.task.findFirst({ where: { userId, status: "TODO" }, orderBy: { position: "desc" }, select: { position: true } });
  const task = await prisma.task.create({
    data: { ...data, dueDate: toDbDate(dueDate), userId, position: (last?.position ?? -1) + 1 },
    include: withSubtasks,
  });
  res.status(201).json(toApi(task));
});

tasksRouter.patch("/:id", async (req, res) => {
  const { dueDate, ...data } = taskUpdateSchema.parse(req.body);
  const { count } = await prisma.task.updateMany({
    where: { id: req.params.id, userId: res.locals.userId },
    data: { ...data, dueDate: toDbDate(dueDate) },
  });
  if (!count) throw new HttpError(404, "Task not found");
  res.json(toApi(await prisma.task.findUniqueOrThrow({ where: { id: req.params.id }, include: withSubtasks })));
});

// Move a card to a column and a position in it. The whole target column is re-numbered 0..n in one transaction,
// so positions stay small, gap-free and race-safe for a personal board.
tasksRouter.patch("/:id/move", async (req, res) => {
  const { status, index } = moveSchema.parse(req.body);
  const userId = res.locals.userId;
  const task = await prisma.task.findFirst({ where: { id: req.params.id, userId }, select: { id: true } });
  if (!task) throw new HttpError(404, "Task not found");

  const column = await prisma.task.findMany({ where: { userId, status }, orderBy: columnOrder, select: { id: true } });
  const ids = insertAt(
    column.map((t: { id: string }) => t.id).filter((id: string) => id !== task.id),
    task.id,
    index,
  );
  await prisma.$transaction(
    ids.map((id, position) => prisma.task.update({ where: { id }, data: id === task.id ? { status, position } : { position } })),
  );
  res.status(204).end();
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
