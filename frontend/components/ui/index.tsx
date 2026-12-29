import { useRef, useEffect, type ReactNode } from "react";
import { X, ChevronLeft, ChevronRight, Search } from "lucide-react";
export function Modal({
  children,
  title,
  close,
  drawer = false,
}: {
  children: ReactNode;
  title: string;
  close: () => void;
  drawer?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = ref.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return (
    <dialog
      aria-label={title}
      ref={ref}
      className={drawer ? "drawer" : ""}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="dialogContent">
        <div className="between">
          <h2>{title}</h2>
          <button className="icon" aria-label="关闭面板" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export function Find({
  value,
  change,
  hint,
}: {
  value: string;
  change: (s: string) => void;
  hint: string;
}) {
  return (
    <label className="find">
      <Search />
      <input
        type="search"
        aria-label={hint}
        placeholder={hint}
        value={value}
        onChange={(e) => change(e.target.value)}
      />
    </label>
  );
}
export function Pick({
  name,
  value,
  change,
  items,
}: {
  name: string;
  value: string;
  change: (s: string) => void;
  items: string[];
}) {
  return (
    <select
      aria-label={name}
      value={value}
      onChange={(e) => change(e.target.value)}
    >
      <option value="">全部{name}</option>
      {items.map((x) => (
        <option key={x}>{x}</option>
      ))}
    </select>
  );
}
export function Pager({
  page,
  total,
  size,
  go,
}: {
  page: number;
  total: number;
  size: number;
  go: (n: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / size));
  return (
    <div className="pager muted">
      共 {total} 条{" "}
      <button
        className="icon"
        disabled={!page}
        aria-label="上一页"
        onClick={() => go(page - 1)}
      >
        <ChevronLeft />
      </button>
      {page + 1} / {pages}
      <button
        className="icon"
        aria-label="下一页"
        disabled={page >= pages - 1}
        onClick={() => go(page + 1)}
      >
        <ChevronRight />
      </button>
    </div>
  );
}
