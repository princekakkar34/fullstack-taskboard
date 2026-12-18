import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { subtaskCreateSchema, type SubtaskCreate } from "../../shared/schemas";
import type { Task } from "./api";
import type { TaskActions } from "./useTaskActions";

export default function Checklist({ task, actions }: { task: Task; actions: TaskActions }) {
  const [open, setOpen] = useState(false);
  const total = task.subtasks.length;
  const done = task.subtasks.filter((s) => s.done).length;

  return (
    <div className="checklist">
      <button type="button" className="link small" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        Checklist{total > 0 ? ` ${done}/${total}` : ""}
      </button>
      {total > 0 && <progress value={done} max={total} aria-label={`${done} of ${total} items done`} />}
      {open && (
        <>
          <ul>
            {task.subtasks.map((s) => (
              <li key={s.id}>
                <label>
                  <input
                    type="checkbox"
                    checked={s.done}
                    onChange={(e) => actions.toggleSubtask.mutate({ taskId: task.id, id: s.id, done: e.target.checked })}
                  />
                  <span className={s.done ? "done" : undefined}>{s.title}</span>
                </label>
                <button
                  type="button"
                  className="ghost"
                  aria-label={`Remove ${s.title}`}
                  onClick={() => actions.removeSubtask.mutate({ taskId: task.id, id: s.id })}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
          <AddItem onAdd={(title) => actions.addSubtask.mutate({ taskId: task.id, title })} />
        </>
      )}
    </div>
  );
}

function AddItem({ onAdd }: { onAdd: (title: string) => void }) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<SubtaskCreate>({ resolver: zodResolver(subtaskCreateSchema), defaultValues: { title: "" } });

  return (
    <form
      noValidate
      className="add-item"
      onSubmit={handleSubmit(({ title }) => {
        onAdd(title);
        reset();
      })}
    >
      <input aria-label="New checklist item" placeholder="Add an item" aria-invalid={!!errors.title} {...register("title")} />
      <button type="submit">Add item</button>
      {errors.title && <p className="error" role="alert">{errors.title.message}</p>}
    </form>
  );
}
