import { useState, useEffect } from "react";
import { events, tasks, type Lab, type Contest } from "./data";
export type View = ReturnType<typeof usePreview>;
export function usePreview() {
  const [role, setRole] = useState("管理员"),
    [dark, theme] = useState(false),
    [small, fold] = useState(false),
    [closed, collapse] = useState<string[]>([]),
    [hash, route] = useState(location.hash),
    [panel, show] = useState(""),
    [tick, advance] = useState(0),
    [list, setList] = useState(events),
    [saved, save] = useState([1002, 1006]),
    [done, solve] = useState([1003, 1006, 1008, 1012, 1014]),
    [solved, record] = useState([
      "1-1001",
      "1-1007",
      "1-1003",
      "1-1009",
      "1-1002",
    ]),
    [labs, setLabs] = useState<Lab[]>([
      { task: 1011, event: 1, end: 1300, renew: 0 },
      { task: 1001, event: 0, end: 737, renew: 0 },
    ]),
    [message, notify] = useState(""),
    [target, pick] = useState(1),
    [filters, filter] = useState({
      cat: "全部",
      query: "",
      level: "",
      status: "",
      type: "",
      favorite: false,
      page: 0,
    }),
    [history, log] = useState<Record<string, string[]>>({}),
    [hidden, hide] = useState<number[]>([]);
  const [, page = "", id = "", , task = ""] = hash.split("/");
  const guest = role === "访客",
    admin = role === "管理员";
  const active = labs.filter((l) => l.end > tick && !hidden.includes(l.event));
  const go = (where: string) => {
    show("");
    location.hash = "#/" + where;
  };
  const switchRole = (r: string) => {
    setRole(r);
    go(r === "管理员" ? "users" : "");
  };
  const update = (c: Contest) =>
    setList((old) => [c, ...old.filter((x) => x.id !== c.id)]);
  useEffect(() => {
    const change = () => {
      route(location.hash);
      show("");
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", change);
    const start = Date.now();
    const timer = setInterval(
      () => advance(Math.floor((Date.now() - start) / 1000)),
      1000,
    );
    return () => {
      clearInterval(timer);
      window.removeEventListener("hashchange", change);
    };
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, [dark]);
  useEffect(() => {
    if (message) {
      const id = setTimeout(() => notify(""), 2400);
      return () => clearTimeout(id);
    }
  }, [message]);
  const match = list.find((c) => c.id === Number(id) && !hidden.includes(c.id));
  const queryTask = tasks.find((t) => t.id === Number(task));
  const live = tick < 9256;
  return {
    small,
    fold,
    closed,
    collapse,
    page,
    id,
    match,
    queryTask,
    guest,
    admin,
    role,
    switchRole,
    go,
    dark,
    theme,
    panel,
    show,
    tick,
    live,
    list,
    update,
    saved,
    save,
    done,
    solve,
    solved,
    record,
    active,
    labs,
    setLabs,
    message,
    notify,
    target,
    pick,
    filters,
    filter,
    history,
    log,
    hidden,
    hide,
  };
}
