import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { taskCreateSchema, type Status, type TaskCreate } from "../../shared/schemas";
import { api, type Task } from "./api";

const COLUMNS: { status: Status; label: string }[] = [
  { status: "TODO", label: "To do" },
  { status: "IN_PROGRESS", label: "In progress" },
  { status: "DONE", label: "Done" },
];

export default function Board() {
  const qc = useQueryClient();
  const tasks = useQuery({ queryKey: ["tasks"], queryFn: api.tasks });
  const refresh = () => qc.invalidateQueries({ queryKey: ["tasks"] });

  const create = useMutation({ mutationFn: api.createTask, onSuccess: refresh });
  const remove = useMutation({ mutationFn: api.deleteTask, onSuccess: refresh });

  // Optimistic update: the card jumps columns instantly; we roll back if the server says no.
  const move = useMutation({
    mutationFn: ({ id, status }: { id: string; status: Status }) => api.updateTask(id, { status }),
    onMutate: async ({ id, status }) => {
      await qc.cancelQueries({ queryKey: ["tasks"] });
      const previous = qc.getQueryData<Task[]>(["tasks"]);
      qc.setQueryData<Task[]>(["tasks"], (old) => old?.map((t) => (t.id === id ? { ...t, status } : t)));
      return { previous };
    },
    onError: (_err, _vars, ctx) => qc.setQueryData(["tasks"], ctx?.previous),
    onSettled: refresh,
  });

  return (
    <main>
      <NewTask pending={create.isPending} onCreate={(values, done) => create.mutate(values, { onSuccess: done })} />
      {tasks.isPending && <p className="notice" role="status">Loading tasks…</p>}
      {tasks.isError && <p className="notice" role="alert">Couldn’t load your tasks. Refresh to try again.</p>}
      {tasks.data && (
        <div className="columns">
          {COLUMNS.map(({ status, label }) => {
            const items = tasks.data.filter((t) => t.status === status);
            return (
              <section key={status} aria-label={label} className={`column ${status.toLowerCase()}`}>
                <h2>{label} <small>{items.length}</small></h2>
                {items.length === 0 && <p className="empty">Nothing here yet.</p>}
                <ul>
                  {items.map((t) => (
                    <li key={t.id} className="card">
                      <h3>{t.title}</h3>
                      {t.description && <p>{t.description}</p>}
                      <div className="actions">
                        <select
                          aria-label={`Status for ${t.title}`}
                          value={t.status}
                          onChange={(e) => move.mutate({ id: t.id, status: e.target.value as Status })}
                        >
                          {COLUMNS.map((c) => (
                            <option key={c.status} value={c.status}>{c.label}</option>
                          ))}
                        </select>
                        <button aria-label={`Delete ${t.title}`} onClick={() => remove.mutate(t.id)}>Delete</button>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </main>
  );
}

function NewTask({ onCreate, pending }: { onCreate: (v: TaskCreate, done: () => void) => void; pending: boolean }) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<TaskCreate>({ resolver: zodResolver(taskCreateSchema), defaultValues: { title: "", description: "" } });

  return (
    <form className="new" noValidate onSubmit={handleSubmit((v) => onCreate(v, () => reset()))}>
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
      <button type="submit" className="primary" disabled={pending}>Add task</button>
    </form>
  );
}
