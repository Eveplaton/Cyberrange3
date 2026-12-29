export const categories = ["Web", "Misc", "Crypto", "Reverse", "Pwn"];
export const levels = ["简单", "中等", "困难"];
export const tasks = [
  [
    "失落的响应头",
    "微光档案馆迁移后，一份文档失去了索引。查看模拟响应的元数据，找到档案编号。",
    "CR-042",
  ],
  [
    "深海电台",
    "从海底观测站的最后一段电报中找出呼号。电报中用斜线分隔每组信号。",
    "N7",
  ],
  ["回环信笺", "找出信笺中重复出现的收件人代号。", "LYNX"],
  ["镜像迷城", "对照两组镜像编号，找出缺失的数字。", "8"],
  ["栈上的星光", "观察内存布局图中的标记，读出校验位。", "3"],
  ["Cookie 档案室", "从归档记录中找出最早建立的会话标签。", "JAN"],
  ["像素边界", "在像素矩阵中读出隐藏的三位编号。", "128"],
  ["纸带上的坐标", "找出纸带中连续出现三次的坐标代号。", "K2"],
  ["零点校时", "按时间排序，找到第一条记录的代号。", "T1"],
  ["寄存器快照", "找出唯一没有归零的寄存器编号。", "R3"],
  ["缓存疑云", "从给定的响应中找到缓存命中标记。", "HIT"],
  ["声纹拼图", "比较各段音频的元数据，找出不同的采样率。", "48"],
  ["黑白棋盘", "统计棋盘上黑色格子的数量。", "32"],
  ["偏移的指针", "定位标记所指向的单元编号。", "16"],
  ["边界来信", "从事件序列中读出最后一条消息的编号。", "9"],
].map(([name, prompt, answer], i) => ({
  id: 1001 + i,
  name,
  prompt,
  answer,
  cat: categories[i % 5],
  level: levels[[0, 1, 0, 1, 2, 0, 1, 2, 1, 2, 1, 0, 2, 0, 1][i]],
  docker: [0, 4, 5, 9, 10, 14].includes(i),
  count: [
    328, 264, 239, 198, 96, 321, 205, 117, 146, 67, 186, 288, 84, 312, 141,
  ][i],
  points: 100 * (1 + Math.floor(i / 5)),
}));
export type Task = (typeof tasks)[number];
export const phases = ["比赛中", "报名中", "已结束", "草稿"];
export type Contest = {
  id: number;
  name: string;
  phase: string;
  mode: string;
  count: number;
  date: string;
  joined: boolean;
};
export const events: Contest[] = [
  "2026 校园网络安全挑战赛",
  "冬季新生训练赛",
  "星火杯 · Web 专项挑战",
  "高校网络安全邀请赛",
  "极光杯 · 新年公开赛",
  "校队选拔赛 · 第二轮",
  "网络取证专项赛",
  "秋季新生入门赛",
  "ByteCTF 校内选拔赛",
  "校队周赛 · 第 12 期",
  "校队周赛 · 第 11 期",
  "夏季网络安全训练营",
].map((name, id) => ({
  id: id + 1,
  name,
  phase: phases[[0, 1, 1, 1, 3, 2, 2, 2, 2, 2, 2, 2][id]],
  mode: id % 3 === 0 ? "团队赛" : "个人赛",
  count: [36, 128, 96, 52, 0, 61, 87, 156, 59, 72, 65, 144][id],
  date: [
    "2026-12-26",
    "2026-12-28",
    "2026-12-29",
    "2026-12-31",
    "2027-01-01",
    "2026-12-21",
    "2026-12-16",
    "2026-11-30",
    "2026-11-20",
    "2026-11-13",
    "2026-11-06",
    "2026-08-10",
  ][id],
  joined: [0, 5, 8].includes(id),
}));
export type Lab = { task: number; event: number; end: number; renew: number };
export function time(sec: number) {
  return [Math.floor(sec / 3600), Math.floor(sec / 60) % 60, sec % 60]
    .map((n) => String(n).padStart(2, "0"))
    .slice(sec >= 3600 ? 0 : 1)
    .join(":");
}
