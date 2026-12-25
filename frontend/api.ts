export type Access = {
  user: string | null;
  users: [string, number][];
  roles: [string, string][];
  assigned: [string, string][];
  rights: boolean[];
  labels: Record<string, string>;
};
export type Summary = {
  id: number;
  title: string;
  description: string;
  phase: string;
  start: number | null;
  finish: number | null;
  judge: boolean;
  count: number;
  team: string | null;
};
export type Game = Pick<Summary, "id" | "title" | "description" | "phase"> & {
  judge: boolean;
  now: number;
  start: number | null;
  freeze: number | null;
  finish: number | null;
  invite: string | null;
  teammates: string[];
  notices: [string, string][];
  options: string[];
  roster: [string, string][];
  me: string | null;
  trend: [string, number, string][];
  ranks: [string, number][];
  done: number[];
  tasks: [string, string, number, string, string, number][];
  history: [number, number, number, string][];
};
export async function api<T>(path: string, data?: object): Promise<T> {
  const response = await fetch(
    "/api/" + path,
    data
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : { cache: "no-store" },
  );
  const json = await response.json();
  if (!response.ok) throw new Error(json.detail || "无法完成操作");
  return json;
}
export type Open = (action: string, target?: string) => void;
