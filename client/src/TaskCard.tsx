import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { labelsFromText, labelsToText, taskFormSchema, type Status, type TaskForm } from "../../shared/schemas";
import type { Task, TaskPatch } from "./api";
import Checklist from "./Checklist";
import { dueState, formatDue } from "./dates";
import type { TaskActions } from "./useTaskActions";

export const COLUMNS: { status: Status; label: string }[] = [
  { status: "TODO", label: "To do" },
  { status: "IN_PROGRESS", label: "In progress" },
  { status: "DONE", label: "Done" },
];

type Props = {
  task: Task;
  actions: TaskActions;
  index: number; // position within its column as shown
  size: number; // cards in that column
  reorderable: boolean; // false while a search is active: positions in a filtered list would be misleading
  onMoveToStatus: (status: Status) => void;
};

export default function TaskCard({ task, actions, index, size, reorderable, onMoveToStatus }: Props) {
  const [editing, setEditing] = useState(false);
  const { setNodeRef, setActivatorNodeRef, listeners, transform, transition, isDragging } = useSortable({
    id: task.id,
    disabled: editing || !reorderable,
  });
  const save = (patch: TaskPatch) => actions.update.mutate({ id: task.id, patch });
  const step = (delta: number) => actions.move.mutate({ id: task.id, status: task.status, index: index + delta });
  const due = dueState(task.dueDate, task.status);

  return (
    <li
      ref={setNodeRef}
      className={`card${isDragging ? " dragging" : ""}`}
      style={{ transform: CSS.Transform.toString(transform), transition }}
    >
      {editing ? (
        <EditForm task={task} onSave={save} onClose={() => setEditing(false)} />
      ) : (
        <>
          <div className="card-head">
            {/* Only the handle starts a drag, so buttons, the select and checkboxes stay clickable.
                Keyboard users have the arrow buttons and the Status menu below. */}
            <button
              type="button"
              ref={setActivatorNodeRef}
              className="handle"
              aria-label={`Drag ${task.title}`}
              title={reorderable ? "Drag to reorder or move to another column" : "Clear the search to reorder"}
              disabled={!reorderable}
              {...listeners}
            >
              ⠿
            </button>
            <h3>{task.title}</h3>
            <button type="button" className="ghost" aria-label={`Edit ${task.title}`} onClick={() => setEditing(true)}>
              Edit
            </button>
          </div>
          {task.description && <p>{task.description}</p>}
          {task.dueDate && (
            <span className={`due ${due ?? ""}`}>
              Due {formatDue(task.dueDate)}
              {due === "overdue" ? " · overdue" : due === "today" ? " · today" : ""}
            </span>
          )}
          {task.labels.length > 0 && (
            <ul className="labels" aria-label="Task labels">
              {task.labels.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          )}
          <Checklist task={task} actions={actions} />
          <div className="actions">
            <select aria-label={`Status for ${task.title}`} value={task.status} onChange={(e) => onMoveToStatus(e.target.value as Status)}>
              {COLUMNS.map((c) => (
                <option key={c.status} value={c.status}>
                  {c.label}
                </option>
              ))}
            </select>
            <span className="move">
              <button type="button" aria-label={`Move ${task.title} up`} disabled={!reorderable || index === 0} onClick={() => step(-1)}>
                ↑
              </button>
              <button type="button" aria-label={`Move ${task.title} down`} disabled={!reorderable || index >= size - 1} onClick={() => step(1)}>
                ↓
              </button>
            </span>
            <button type="button" aria-label={`Delete ${task.title}`} onClick={() => actions.remove.mutate(task.id)}>
              Delete
            </button>
          </div>
        </>
      )}
    </li>
  );
}

function EditForm({ task, onSave, onClose }: { task: Task; onSave: (patch: TaskPatch) => void; onClose: () => void }) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<TaskForm>({
    resolver: zodResolver(taskFormSchema),
    defaultValues: {
      title: task.title,
      description: task.description,
      labels: labelsToText(task.labels),
      dueDate: task.dueDate ?? "",
    },
  });

  return (
    <form
      noValidate
      className="edit"
      onSubmit={handleSubmit((v) => {
        onSave({ title: v.title, description: v.description, labels: labelsFromText(v.labels), dueDate: v.dueDate || null });
        onClose();
      })}
    >
      <label htmlFor={`edit-title-${task.id}`}>Edit title</label>
      <input id={`edit-title-${task.id}`} aria-invalid={!!errors.title} {...register("title")} />
      {errors.title && <p className="error" role="alert">{errors.title.message}</p>}

      <label htmlFor={`edit-desc-${task.id}`}>Edit details</label>
      <input id={`edit-desc-${task.id}`} aria-invalid={!!errors.description} {...register("description")} />
      {errors.description && <p className="error" role="alert">{errors.description.message}</p>}

      <label htmlFor={`edit-labels-${task.id}`}>Edit labels (comma-separated)</label>
      <input id={`edit-labels-${task.id}`} aria-invalid={!!errors.labels} {...register("labels")} />
      {errors.labels && <p className="error" role="alert">{errors.labels.message}</p>}

      <label htmlFor={`edit-due-${task.id}`}>Edit due date</label>
      <input id={`edit-due-${task.id}`} type="date" aria-invalid={!!errors.dueDate} {...register("dueDate")} />
      {errors.dueDate && <p className="error" role="alert">{errors.dueDate.message}</p>}

      <div className="actions">
        <button type="button" onClick={onClose}>Cancel</button>
        <button type="submit" className="primary">Save</button>
      </div>
    </form>
  );
}
