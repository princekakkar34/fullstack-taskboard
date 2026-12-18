import { zodResolver } from "@hookform/resolvers/zod";
import { useDraggable } from "@dnd-kit/core";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { labelsFromText, labelsToText, taskFormSchema, type Status, type TaskForm } from "../../shared/schemas";
import type { Task, TaskPatch } from "./api";
import Checklist from "./Checklist";
import type { TaskActions } from "./useTaskActions";

export const COLUMNS: { status: Status; label: string }[] = [
  { status: "TODO", label: "To do" },
  { status: "IN_PROGRESS", label: "In progress" },
  { status: "DONE", label: "Done" },
];

export default function TaskCard({ task, actions }: { task: Task; actions: TaskActions }) {
  const [editing, setEditing] = useState(false);
  const { listeners, setNodeRef, transform, isDragging } = useDraggable({ id: task.id, disabled: editing });
  const save = (patch: TaskPatch) => actions.update.mutate({ id: task.id, patch });

  return (
    <li
      ref={setNodeRef}
      className={`card${isDragging ? " dragging" : ""}`}
      style={transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : undefined}
    >
      {editing ? (
        <EditForm task={task} onSave={save} onClose={() => setEditing(false)} />
      ) : (
        <>
          <div className="card-head">
            {/* Only the handle starts a drag, so the buttons, select and checkboxes stay clickable.
                Keyboard users move cards with the Status menu below. */}
            <button type="button" className="handle" aria-label={`Drag ${task.title}`} title="Drag to another column" {...listeners}>
              ⠿
            </button>
            <h3>{task.title}</h3>
            <button type="button" className="ghost" aria-label={`Edit ${task.title}`} onClick={() => setEditing(true)}>
              Edit
            </button>
          </div>
          {task.description && <p>{task.description}</p>}
          {task.labels.length > 0 && (
            <ul className="labels" aria-label="Task labels">
              {task.labels.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          )}
          <Checklist task={task} actions={actions} />
          <div className="actions">
            <select
              aria-label={`Status for ${task.title}`}
              value={task.status}
              onChange={(e) => save({ status: e.target.value as Status })}
            >
              {COLUMNS.map((c) => (
                <option key={c.status} value={c.status}>
                  {c.label}
                </option>
              ))}
            </select>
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
    defaultValues: { title: task.title, description: task.description, labels: labelsToText(task.labels) },
  });

  return (
    <form
      noValidate
      className="edit"
      onSubmit={handleSubmit((v) => {
        onSave({ title: v.title, description: v.description, labels: labelsFromText(v.labels) });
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

      <div className="actions">
        <button type="button" onClick={onClose}>Cancel</button>
        <button type="submit" className="primary">Save</button>
      </div>
    </form>
  );
}
