import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
const dir = resolve(process.argv[2] || "preview/dist");
const slides = [];
for (const [name, title] of [
  ["lobby", "比赛大厅"],
  ["home", "选手首页"],
  ["practice", "题库"],
  ["arena", "比赛"],
  ["admin", "赛事管理"],
  ["guest", "访客首页"],
]) {
  const frames = [];
  for (const src of [
    name + "3",
    name + "4",
    "dark-" + name + "4",
    "phone-" + name + "4",
    "night-" + name + "4",
  ]) {
    frames.push(
      "data:image/png;base64," +
        (await readFile(resolve(dir, src + ".png"), "base64")),
    );
  }
  slides.push([title, frames]);
}
await writeFile(
  resolve(dir, "Cyberrange-Compare.html"),
  `<!doctype html>
<html lang="zh-CN"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Cyberrange · V3 / V4</title>
<style>*{box-sizing:border-box}body{background:#edf2f0;color:#15211e;font:14px system-ui;margin:0;padding:16px}main{max-width:1366px;margin:auto}header,nav,aside{display:flex;gap:6px;align-items:center;flex-wrap:wrap}header{justify-content:space-between}b{font-size:18px;letter-spacing:-.5px}button{background:transparent;color:#455a54;border:0;border-radius:7px;font:inherit;padding:8px 10px;cursor:pointer}button[aria-pressed=true]{background:#087a5c;color:#fff}section{display:flex;gap:12px;justify-content:center;align-items:flex-start}figure{flex:1;margin:0;min-width:0;text-align:center}img{width:100%;object-fit:contain;max-height:calc(100dvh - 172px);display:block}figcaption{padding:8px;color:#52635f}p{color:#52635f;font-size:13px}aside{margin:10px 0}aside button{background:white}a{color:#087a5c}@media(max-width:840px){section{display:block}img{max-height:78vh}}</style>
<main><header><b>Cyberrange　/　V4.0</b><nav></nav><a href="Cyberrange-V4.html">交互预览 ↗</a></header><aside></aside><section></section><p>桌面截图 1366 × 768　·　手机截图 390 × 844　·　来自本地模拟数据。旧版后台使用赛事管理权限，新版展示完整导航。使用左右方向键切换页面。</p></main>
<script>const data=${JSON.stringify(slides)}
let page=0,mode=0
const labels=['V3 原版','V4 浅色','V4 深色','手机浅色','手机深色']
function buttons(selector,all,current,on){const root=document.querySelector(selector);root.replaceChildren();all.forEach((name,i)=>{const b=document.createElement('button');b.textContent=name;b.setAttribute('aria-pressed',current===i);b.onclick=()=>{on(i);render()};root.append(b)})}
function render(){const [title,frames]=data[page]
if(mode>frames.length)mode=0
buttons('nav',data.map(s=>s[0]),page,i=>page=i)
buttons('aside',['并排对比',...labels.slice(0,frames.length)],mode,i=>mode=i)
const root=document.querySelector('section');root.replaceChildren()
for(const index of mode?[mode-1]:[0,1]){const figure=document.createElement('figure'),cap=document.createElement('figcaption'),image=new Image();cap.textContent=labels[index]+' · '+title;image.src=frames[index];image.alt=cap.textContent;figure.append(cap,image);root.append(figure)}
}
document.onkeydown=e=>{if(!['ArrowLeft','ArrowRight'].includes(e.key))return;page=(page+data.length+(e.key==='ArrowLeft'?-1:1))%data.length;render()}
render()</script></html>`,
);
