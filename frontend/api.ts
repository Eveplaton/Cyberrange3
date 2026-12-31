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
  pausedAt?: number | null;
  hold?: boolean;
  start: number | null;
  finish: number | null;
  judge: boolean;
  mode: "team" | "solo";
  count: number;
  tools: boolean;
  team: string | null;
  registrationStatus: string | null;
  now: number;
};
export type Game = Pick<Summary, "id" | "title" | "description" | "phase"> & {
  labs: Record<number, string>;
  judge: boolean;
  rule: {
    mode: "team" | "solo";
    minimum: number;
    maximum: number;
    capacity: number;
    late: number;
    manual: number;
    hours: number;
    inviteHours: number;
    tools: boolean;
    until_at: number | null;
    ended: number | null;
    legacy: number;
  };
  entries: {
    name: string;
    captain: string;
    people: string[];
    status: string;
    note: string;
  }[];
  myScore?: number | null;
  pausedAt?: number | null;
  hold?: boolean;
  stopReason?: string;
  approved: boolean;
  captain: boolean;
  canRegister: boolean;
  materials: Record<number, Asset[]>;
  origins: Record<number, [number, number]>;
  papers: {
    id: number;
    name: string;
    task: number;
    actor: string;
    status: string;
    note: string;
    until: number | null;
    at: number;
  }[];
  solved: number[];
  now: number;
  start: number | null;
  freeze: number | null;
  finish: number | null;
  invites: {
    id: number;
    code: string;
    user: string | null;
    state: string;
    expires: number;
  }[];
  teammates: string[];
  notices: [string, string][];
  options: string[];
  roster: [string, string][];
  me: string | null;
  trendTasks?: number[] | null;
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
export type Asset = { id: string; name: string; size: number };
export type ArenaProps = { g: Game; refresh: () => Promise<void> };
export async function upload(
  file: File,
  event = 0,
  pdf = false,
): Promise<Asset> {
  if (file.size > (pdf ? 10 : 30) * 1024 ** 2) throw Error("文件超出大小限制");
  const body = new FormData();
  body.set("file", file);
  const res = await fetch(
    "/api/v1/files?event=" + event + "&kind=" + (pdf ? "pdf" : "task"),
    { method: "POST", body },
  );
  if (!res.ok)
    throw Error(
      (await res.json().catch(() => ({}))).detail ||
        "上传失败，请检查大小和格式",
    );
  return res.json();
}
export function fileURL(id: string, eid = 0) {
  return "/api/v1/files/" + id + "?event=" + eid;
}
export function localTime(t: number) {
  const d = new Date(t * 1000);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
