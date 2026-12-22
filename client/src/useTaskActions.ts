import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Status } from "../../shared/schemas";
import { api, type Task, type TaskPatch } from "./api";
import { applyMove } from "./order";

const KEY = ["tasks"];

/**
 * A mutation that (optionally) updates the cached board straight away and rolls back if the
 * server rejects the change. Either way it re-fetches afterwards so the cache converges on the truth.
 */
function useOptimistic<V>(mutationFn: (vars: V) => Promise<unknown>, apply?: (tasks: Task[], vars: V) => Task[]) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn,
    onMutate: async (vars: V) => {
      if (!apply) return undefined;
      await qc.cancelQueries({ queryKey: KEY });
      const previous = qc.getQueryData<Task[]>(KEY);
      qc.setQueryData<Task[]>(KEY, (old) => (old ? apply(old, vars) : old));
      return { previous };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.previous) qc.setQueryData(KEY, ctx.previous);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

const mapTask = (tasks: Task[], id: string, change: (t: Task) => Task) => tasks.map((t) => (t.id === id ? change(t) : t));

export function useTaskActions() {
  return {
    create: useOptimistic(api.createTask),
    update: useOptimistic(
      ({ id, patch }: { id: string; patch: TaskPatch }) => api.updateTask(id, patch),
      (tasks, { id, patch }) => mapTask(tasks, id, (t) => ({ ...t, ...patch })),
    ),
    // Reorder or change column: the card jumps immediately; the server re-numbers the column.
    move: useOptimistic(
      ({ id, status, index }: { id: string; status: Status; index: number }) => api.moveTask(id, { status, index }),
      (tasks, { id, status, index }) => applyMove(tasks, id, status, index),
    ),
    remove: useOptimistic(
      (id: string) => api.deleteTask(id),
      (tasks, id) => tasks.filter((t) => t.id !== id),
    ),
    addSubtask: useOptimistic(({ taskId, title }: { taskId: string; title: string }) => api.addSubtask(taskId, title)),
    toggleSubtask: useOptimistic(
      ({ taskId, id, done }: { taskId: string; id: string; done: boolean }) => api.updateSubtask(taskId, id, { done }),
      (tasks, { taskId, id, done }) =>
        mapTask(tasks, taskId, (t) => ({ ...t, subtasks: t.subtasks.map((s) => (s.id === id ? { ...s, done } : s)) })),
    ),
    removeSubtask: useOptimistic(
      ({ taskId, id }: { taskId: string; id: string }) => api.deleteSubtask(taskId, id),
      (tasks, { taskId, id }) => mapTask(tasks, taskId, (t) => ({ ...t, subtasks: t.subtasks.filter((s) => s.id !== id) })),
    ),
  };
}

export type TaskActions = ReturnType<typeof useTaskActions>;
