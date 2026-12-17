import type { Credentials, Status } from "../../shared/schemas";

export type User = { id: string; email: string };
export type Subtask = { id: string; title: string; done: boolean };
export type Task = {
  id: string;
  title: string;
  description: string;
  status: Status;
  labels: string[];
  subtasks: Subtask[];
  createdAt: string;
};
export type TaskPatch = Partial<Pick<Task, "title" | "description" | "status" | "labels">>;

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

// One place that knows how to talk to the API: JSON in/out, cookies sent automatically.
async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...init.headers },
    credentials: "same-origin",
  });
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, body.error ?? "Request failed");
  return body as T;
}

const json = (method: string, data?: unknown): RequestInit => ({ method, body: data ? JSON.stringify(data) : undefined });

export const api = {
  // "Not signed in" is a normal answer here, not an error.
  me: () =>
    request<User>("/auth/me").catch((e) => {
      if (e instanceof ApiError && e.status === 401) return null;
      throw e;
    }),
  login: (c: Credentials) => request<User>("/auth/login", json("POST", c)),
  register: (c: Credentials) => request<User>("/auth/register", json("POST", c)),
  logout: () => request<void>("/auth/logout", json("POST")),

  tasks: () => request<Task[]>("/tasks"),
  createTask: (t: { title: string; description: string; labels: string[] }) => request<Task>("/tasks", json("POST", t)),
  updateTask: (id: string, patch: TaskPatch) => request<Task>(`/tasks/${id}`, json("PATCH", patch)),
  deleteTask: (id: string) => request<void>(`/tasks/${id}`, json("DELETE")),

  addSubtask: (taskId: string, title: string) => request<Subtask>(`/tasks/${taskId}/subtasks`, json("POST", { title })),
  updateSubtask: (taskId: string, id: string, patch: { title?: string; done?: boolean }) =>
    request<Subtask>(`/tasks/${taskId}/subtasks/${id}`, json("PATCH", patch)),
  deleteSubtask: (taskId: string, id: string) => request<void>(`/tasks/${taskId}/subtasks/${id}`, json("DELETE")),
};
