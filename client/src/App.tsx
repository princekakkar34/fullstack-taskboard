import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import AuthForm from "./AuthForm";
import Board from "./Board";
import ThemeToggle from "./ThemeToggle";

export default function App() {
  const qc = useQueryClient();
  const me = useQuery({ queryKey: ["me"], queryFn: api.me });
  const logout = useMutation({
    mutationFn: api.logout,
    onSuccess: () => {
      qc.setQueryData(["me"], null);
      qc.removeQueries({ queryKey: ["tasks"] });
    },
  });

  if (me.isPending) return <p className="notice" role="status">Loading…</p>;
  if (me.isError) return <p className="notice" role="alert">Can’t reach the server yet. If it was asleep, give it a minute and refresh.</p>;
  if (!me.data) return <AuthForm />;

  return (
    <>
      <header className="top">
        <h1>Taskboard</h1>
        <span>{me.data.email}</span>
        <ThemeToggle />
        <button onClick={() => logout.mutate()}>Sign out</button>
      </header>
      <Board />
    </>
  );
}
