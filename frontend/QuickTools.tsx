import {
  lazy,
  Suspense,
  useState,
  useContext,
  createContext,
  useEffect,
} from "react";
import { createPortal } from "react-dom";
import { Wrench, X } from "lucide-react";
const Toolbox = lazy(() => import("./Toolbox"));
export const ToolsLocked = createContext(false);
export function QuickTools() {
  const [opened, set] = useState(false);
  const locked = useContext(ToolsLocked);
  useEffect(() => {
    if (!opened) return;
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        set(false);
      }
    }
    window.addEventListener("keydown", escape, true);
    return () => window.removeEventListener("keydown", escape, true);
  }, [opened]);
  if (locked) return null;
  return (
    <>
      <button type="button" onClick={() => set(true)}>
        <Wrench size={16} />
        快捷工具箱
      </button>
      {opened &&
        createPortal(
          <div className="quick33" role="dialog" aria-label="快捷工具箱">
            <button autoFocus onClick={() => set(false)}>
              <X size={16} />
              返回题目
            </button>
            <Suspense fallback="加载中…">
              <Toolbox compact />
            </Suspense>
          </div>,
          document.body,
        )}
    </>
  );
}
