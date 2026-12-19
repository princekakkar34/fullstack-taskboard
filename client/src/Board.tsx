import {
  closestCorners,
  DndContext,
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
} from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import { labelsFromText, taskFormSchema, type Status, type TaskForm } from "../../shared/schemas";
import { api } from "./api";
import { columnOf, resolveDrop, STATUSES } from "./order";
import { matches } from "./search";
import TaskCard, { COLUMNS } from "./TaskCard";
import { useTaskActions } from "./useTaskActions";

/** The search box lives in the URL (?q=...) so a filtered board can be bookmarked or reloaded. */
function useSearchQuery() {
  const [q, setQ] = useState(() => new URLSearchParams(window.location.search).get("q") ?? "");
  useEffect(() => {
    const url = new URL(window.location.href);
    if (q) url.searchParams.set("q", q);
    else url.searchParams.delete("q");
    window.history.replaceState(null, "", url);
  }, [q]);
  return [q, setQ] as const;
}

export default function Board() {
  const tasks = useQuery({ queryKey: ["tasks"], queryFn: api.tasks });
  const actions = useTaskActions();
  const [query, setQuery] = useSearchQuery();
  const [hover, setHover] = useState<Status | null>(null);
  // distance: a click on the handle isn't a drag until the pointer actually moves a few pixels
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const all = tasks.data ?? [];
  const filtering = query.trim() !== "";
  const shown = filtering ? all.filter((t) => matches(t, query)) : all;

  const statusOf = (overId: string | number | undefined) =>
    all.find((t) => t.id === overId)?.status ?? (STATUSES.includes(overId as Status) ? (overId as Status) : null);

  function onDragOver({ over }: DragOverEvent) {
    setHover(statusOf(over?.id));
  }

  function onDragEnd({ active, over }: DragEndEvent) {
    setHover(null);
    if (!over) return;
    const translated = active.rect.current.translated;
    const below = !!translated && translated.top > over.rect.top + over.rect.height / 2;
    const drop = resolveDrop(all, String(active.id), String(over.id), below);
    if (drop) actions.move.mutate({ id: String(active.id), ...drop });
  }

  const moveToEnd = (id: string, status: Status) =>
    actions.move.mutate({ id, status, index: columnOf(all, status).filter((t) => t.id !== id).length });

  return (
    <main>
      <NewTask
        pending={actions.create.isPending}
        onCreate={(values, done) => actions.create.mutate(values, { onSuccess: done })}
      />
      {tasks.isPending && <p className="notice" role="status">Loading tasks…</p>}
      {tasks.isError && <p className="notice" role="alert">Couldn’t load your tasks. Refresh to try again.</p>}
      {tasks.data && (
        <>
          <div className="toolbar" role="search">
            <input
              type="search"
              aria-label="Search tasks"
              placeholder="Search titles, details, labels, checklist items…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {filtering && (
              <p role="status">
                {shown.length} of {all.length} tasks
              </p>
            )}
          </div>
          {filtering && shown.length === 0 && <p className="notice">No tasks match “{query.trim()}”.</p>}
          <DndContext
            sensors={sensors}
            collisionDetection={closestCorners}
            onDragOver={onDragOver}
            onDragEnd={onDragEnd}
            onDragCancel={() => setHover(null)}
          >
            <div className="columns">
              {COLUMNS.map(({ status, label }) => {
                const items = columnOf(shown, status);
                return (
                  <Column key={status} status={status} label={label} count={items.length} highlight={hover === status}>
                    {items.length === 0 && !filtering && <p className="empty">Nothing here yet. Drag a card here.</p>}
                    <SortableContext items={items.map((t) => t.id)} strategy={verticalListSortingStrategy}>
                      <ul className="cards">
                        {items.map((t, i) => (
                          <TaskCard
                            key={t.id}
                            task={t}
                            actions={actions}
                            index={i}
                            size={items.length}
                            reorderable={!filtering}
                            onMoveToStatus={(s) => moveToEnd(t.id, s)}
                          />
                        ))}
                      </ul>
                    </SortableContext>
                  </Column>
                );
              })}
            </div>
          </DndContext>
        </>
      )}
    </main>
  );
}

function Column({
  status,
  label,
  count,
  highlight,
  children,
}: {
  status: Status;
  label: string;
  count: number;
  highlight: boolean;
  children: ReactNode;
}) {
  const { setNodeRef } = useDroppable({ id: status });
  return (
    <section ref={setNodeRef} aria-label={label} className={`column ${status.toLowerCase()}${highlight ? " over" : ""}`}>
      <h2>
        {label} <small>{count}</small>
      </h2>
      {children}
    </section>
  );
}

type NewTaskValues = { title: string; description: string; labels: string[]; dueDate: string | null };

function NewTask({ onCreate, pending }: { onCreate: (v: NewTaskValues, done: () => void) => void; pending: boolean }) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<TaskForm>({
    resolver: zodResolver(taskFormSchema),
    defaultValues: { title: "", description: "", labels: "", dueDate: "" },
  });

  return (
    <form
      className="new"
      noValidate
      onSubmit={handleSubmit((v) =>
        onCreate({ ...v, labels: labelsFromText(v.labels), dueDate: v.dueDate || null }, () => reset()),
      )}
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
      <div>
        <label htmlFor="due">Due date</label>
        <input id="due" type="date" aria-invalid={!!errors.dueDate} {...register("dueDate")} />
        {errors.dueDate && <p className="error" role="alert">{errors.dueDate.message}</p>}
      </div>
      <button type="submit" className="primary" disabled={pending}>Add task</button>
    </form>
  );
}
