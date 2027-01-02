import { useEffect, useState } from "react";
import { RefreshCw, Search } from "lucide-react";
import { api } from "./api";
import "./audit.css";

const labels: Record<string, string> = {
  "bank-trash": "删除公共题目",
  "bank-archive": "批量归档",
  "bank-copy": "复制题目",
  "bank-category": "题目分类",
  "event-trash": "删除赛事",
  duplicate: "复制赛事",
  restore: "恢复资源",
  "import-preview": "导入预览",
  "import-confirm": "确认导入",
  "image-register": "镜像登记",
  "image-refresh": "镜像同步",
  "image-check": "镜像校验",
  "image-unregister": "取消镜像登记",
  "node-drain": "节点调度调整",
  "ai-model": "AI 模型管理",
  "ai-save": "保存模型",
  "ai-test": "测试模型",
  "ai-select": "切换模型",
  "ai-delete": "删除模型",
  "ai-discover": "读取本地模型",
  "wagner-chat": "Wagner 对话",
  "wagner-delete": "删除助教对话",
  "practice-coach": "练习助教",
  "lab-extend": "延长实例",
  "lab-cancel": "取消排队",
  security: "安全策略",
  "image-toggle": "镜像管理",
  "puzzle-check": "验证解谜",
  release: "发布或下架练习",
  practice: "练习提交",
  favorite: "收藏练习",
  "start-held": "赛前检查暂缓开赛",
  "lab-reserve": "比赛资源预留",
  pause: "暂停比赛",
  resume: "恢复比赛",
  extend: "比赛加时",
  "lab-start": "申请环境",
  "lab-renew": "续期",
  "lab-close": "关闭环境",
  "lab-force": "强制回收",
  "lab-ready": "环境就绪",
  "lab-recycled": "自动回收",
  "lab-failed": "实例异常",
  "lab-offline": "环境服务离线",
  register: "自主注册",
  login: "登录",
  logout: "退出登录",
  add: "创建用户",
  toggle: "启停账号",
  role: "新建角色",
  assign: "分配角色",
  audit: "查看审计",
  "new-event": "创建赛事",
  edit: "编辑赛事",
  phase: "切换阶段",
  remove: "移除成员",
  notice: "发布公告",
  detail: "查看赛事",
  create: "创建队伍",
  issue: "生成队伍码",
  revoke: "撤销队伍码",
  disband: "解散队伍",
  "transfer-captain": "转让队长",
  join: "加入队伍",
  leave: "退出或移除队员",
  solo: "个人报名",
  apply: "提交报名",
  withdraw: "撤回报名",
  approve: "通过报名",
  reject: "驳回报名",
  submit: "提交答案",
  bank: "公共题库",
  transfer: "赛事选题",
  upload: "上传文件",
  download: "下载文件",
  report: "WriteUp",
  export: "导出报告",
  "add-question": "创建题目",
  "edit-question": "编辑题目",
  "delete-question": "删除题目",
  request: "接口请求",
};
type Row = {
  id: number;
  actor: string | null;
  target: string;
  op: string;
  status: number | null;
  at: string;
  path: string | null;
  method: string | null;
  peer: string | null;
};
type Page = { items: Row[]; more: boolean };
export function Audit() {
  const [search, write] = useState("");
  const [query, set] = useState({ q: "", op: "", result: "all", history: [0] });
  const [rows, show] = useState<Page>();
  const [error, tell] = useState("");
  const cursor = query.history.at(-1)!;
  useEffect(() => {
    let active = true;
    show(undefined);
    tell("");
    const params = new URLSearchParams({
      q: query.q,
      op: query.op,
      result: query.result,
      before: String(cursor),
    });
    api<Page>("audit?" + params)
      .then((data) => {
        if (active) show(data);
      })
      .catch((e) => {
        if (active) tell(e.message);
      });
    return () => {
      active = false;
    };
  }, [query]);
  function filter(changes: Partial<typeof query>) {
    set({ ...query, q: search, ...changes, history: [0] });
  }
  return (
    <div className="audit panel">
      <div className="toolbar">
        <input
          type="search"
          aria-label="搜索审计"
          placeholder="账号、目标、接口或来源"
          maxLength={80}
          onKeyDown={(e) => {
            if (e.key === "Enter") filter({ q: e.currentTarget.value });
          }}
          value={search}
          onChange={(e) => write(e.target.value)}
        />
        <select
          aria-label="操作类型"
          value={query.op}
          onChange={(e) => filter({ op: e.target.value })}
        >
          <option value="">全部操作</option>
          {Object.entries(labels).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <select
          aria-label="请求结果"
          value={query.result}
          onChange={(e) => filter({ result: e.target.value })}
        >
          <option value="all">全部结果</option>
          <option value="denied">权限拒绝</option>
          <option value="failed">其他失败</option>
          <option value="success">请求成功</option>
        </select>
        <button className="green" onClick={() => filter({})}>
          <Search size={15} />
          查询
        </button>
        <button className="right" onClick={() => filter({})}>
          <RefreshCw size={15} />
          刷新
        </button>
      </div>
      <p>
        按时间倒序显示。来源为服务端看到的连接地址，经过代理时可能显示代理地址。
      </p>
      <div aria-live="polite">
        {error ||
          (!rows
            ? "正在读取…"
            : !rows.items.length
              ? "暂无符合条件的审计记录"
              : "")}
      </div>
      {rows?.items.map((x) => {
        const denied = x.status === 401 || x.status === 403;
        return (
          <div key={x.id} className="audit-line">
            <div>
              <strong>{labels[x.op] ?? x.op}</strong>
              <small>
                {new Date(x.at.replace(" ", "T") + "Z").toLocaleString(
                  "zh-CN",
                  { hour12: false },
                )}
              </small>
            </div>
            <div>
              操作人 · {x.actor ?? "访客"}
              <small>目标 · {x.target || "—"}</small>
            </div>
            <div>
              <code>{x.path ? x.method + " " + x.path : "历史或内部记录"}</code>
              <small>来源 · {x.peer || "未记录"}</small>
            </div>
            <span
              className={
                denied
                  ? "denied"
                  : !x.status
                    ? "internal"
                    : x.status >= 400
                      ? "failed"
                      : "ok"
              }
            >
              {!x.status
                ? "无状态码"
                : (denied
                    ? "权限拒绝"
                    : x.status >= 400
                      ? "请求失败"
                      : "请求成功") +
                  " · " +
                  x.status}
            </span>
          </div>
        );
      })}
      {rows && (
        <div className="toolbar">
          <small>第 {query.history.length} 页</small>
          <button
            className="right"
            disabled={!cursor}
            onClick={() =>
              set({ ...query, history: query.history.slice(0, -1) })
            }
          >
            上一页
          </button>
          <button
            disabled={!rows.more}
            onClick={() =>
              set({
                ...query,
                history: [...query.history, rows.items.at(-1)!.id],
              })
            }
          >
            下一页
          </button>
        </div>
      )}
    </div>
  );
}
