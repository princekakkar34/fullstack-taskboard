import { DndContext, PointerSensor, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useForm } from "react-hook-form";
import { labelsFromText, taskFormSchema, type Status, type TaskForm } from "../../shared/schemas";
import { api } from "./api";
import TaskCard, { COLUMNS } from "./TaskCard";
import { useTaskActions } from "./useTaskActions";

export default function Board() {
  const tasks = useQuery({ queryKey: ["tasks"], queryFn: api.tasks });
  const actions = useTaskActions();
  // distance: a click on the handle isn't a drag until the pointer actually moves a few pixels
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  function onDragEnd({ active, over }: DragEndEvent) {
    const status = over?.id as Status | undefined;
    const task = tasks.data?.find((t) => t.id === active.id);
    if (status && task && task.status !== status) actions.update.mutate({ id: task.id, patch: { status } });
  }

  return (
    <main>
      <NewTask
        pending={actions.create.isPending}
        onCreate={(values, done) => actions.create.mutate(values, { onSuccess: done })}
      />
      {tasks.isPending && <p className="notice" role="status">Loading tasks…</p>}
      {tasks.isError && <p className="notice" role="alert">Couldn’t load your tasks. Refresh to try again.</p>}
      {tasks.data && (
        <DndContext sensors={sensors} onDragEnd={onDragEnd}>
          <div className="columns">
            {COLUMNS.map(({ status, label }) => {
              const items = tasks.data.filter((t) => t.status === status);
              return (
                <Column key={status} status={status} label={label} count={items.length}>
                  {items.length === 0 && <p className="empty">Nothing here yet. Drag a card here.</p>}
                  <ul className="cards">
                    {items.map((t) => (
                      <TaskCard key={t.id} task={t} actions={actions} />
                    ))}
                  </ul>
                </Column>
              );
            })}
          </div>
        </DndContext>
      )}
    </main>
  );
}

function Column({ status, label, count, children }: { status: Status; label: string; count: number; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  return (
    <section ref={setNodeRef} aria-label={label} className={`column ${status.toLowerCase()}${isOver ? " over" : ""}`}>
      <h2>
        {label} <small>{count}</small>
      </h2>
      {children}
    </section>
  );
}

type NewTaskValues = { title: string; description: string; labels: string[] };

function NewTask({ onCreate, pending }: { onCreate: (v: NewTaskValues, done: () => void) => void; pending: boolean }) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<TaskForm>({ resolver: zodResolver(taskFormSchema), defaultValues: { title: "", description: "", labels: "" } });

  return (
    <form
      className="new"
      noValidate
      onSubmit={handleSubmit((v) => onCreate({ ...v, labels: labelsFromText(v.labels) }, () => reset()))}
    >
      <div>
        <label htmlFor="title">Title</label>
        <input id="title" aria-invalid={!!errors.title} {...register("title")} />
        {errors.title && <p className="error" role="alert">{errors.title.message}</p>}
      </div>
      <div>
        <label htmlFor="description">Details (optional)</label>
        <input id="description" aria-invalid={!!errors.description} {...register("description")} />
        {errors.description && <p className="error" role="alert">{errors.description.message}</p>}
      </div>
      <div>
        <label htmlFor="labels">Labels</label>
        <input id="labels" placeholder="bug, urgent" aria-invalid={!!errors.labels} {...register("labels")} />
        {errors.labels && <p className="error" role="alert">{errors.labels.message}</p>}
      </div>
      <button type="submit" className="primary" disabled={pending}>Add task</button>
    </form>
  );
}
