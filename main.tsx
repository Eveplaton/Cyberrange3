import {useState,useEffect} from 'react'
import {createRoot} from 'react-dom/client'
import {Layers,Shield,ArrowUpRight,Terminal,ChartSpline,Clock,FileSearch,Activity,Database,Check,CircleUserRound} from 'lucide-react'
import './style.css'

type State={user:string|null,users:[string,number][],roles:[string,string][],assigned:[string,string][],rights:boolean[],labels:string[],phase:string,me:string|null,ranks:[string,number][],done:number[],tasks:[string,string,number,string,string][],history:[number,number,number,string][]}
const tabs=['比赛大厅','积分榜','提交记录']
const icons=[Terminal,ChartSpline,Clock,FileSearch,Activity,Database]
function App(){
 const [target,choose]=useState('')
 const [s,set]=useState<State>(),[page,go]=useState(0),[modal,show]=useState(''),[msg,tell]=useState(''),[id,pick]=useState(0),[offline,fail]=useState(false)
 async function refresh(){try{const r=await fetch('/api');if(!r.ok)throw Error();set(await r.json());fail(false)}catch{fail(true)}}
 useEffect(()=>{refresh();const t=setInterval(refresh,5000);return ()=>clearInterval(t)},[])
 function open(m:string){tell('');show(!s?.user&&['创建队伍','加入队伍','题目'].includes(m)?'登录':m)}
 async function send(op:string,value='',extra:object={}){
 try{const r=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op,value,...extra,task:id})})
 const data=await r.json()
 if(!r.ok){tell(data.detail);return}
 await refresh()
 if(op==='register'){open('登录');tell('注册成功，请登录');return}
 if(['login','logout','assign','toggle','role','add'].includes(op)){open('');go(op==='login'||op==='logout'?0:3);return}
 show('提示');tell(data)
 }catch{tell('连接失败，请稍后重试')}}
 if(!s)return <p>{offline?'连接失败，正在重试':'正在加载赛场…'}</p>
 const {phase,me,ranks,tasks,done,history}=s
 const next:Record<string,string[]>={'报名中':['比赛中'],'比赛中':['封榜中','已结束'],'封榜中':['已结束'],'已结束':['复现中'],'复现中':[]}
 const task=tasks[id]
 const [accounts,grant,judge]=s.rights
 const manage=accounts||grant
 const auth=['登录','注册','新建账号','新建角色','分配角色'].includes(modal)
 const roleform=modal==='新建角色'||modal==='分配角色'
 const actions:Record<string,string>={'登录':'login','注册':'register','新建账号':'add','新建角色':'role','分配角色':'assign'}
 return <><header><nav><strong><Layers/> Cyberrange</strong>{tabs.map((t,i)=><button key={t} className={page===i?'active':''} onClick={()=>go(i)}>{t}</button>)}<div className="right"/>{manage&&<button onClick={()=>go(3)}>权限后台</button>}{judge&&<button onClick={()=>open('裁判席')}><Shield size={17}/>裁判席</button>}<button onClick={()=>open(s.user?'我的账号':'登录')}><CircleUserRound size={18}/>{s.user||'登录 / 注册'}</button></nav></header>
 <main>{offline&&<p>连接中断，显示上次同步的数据</p>}
 {page===3&&manage?<><h2>账号与权限</h2><div className="toolbar">{accounts&&<button className="green" onClick={()=>open('新建账号')}>＋ 新建账号</button>}{grant&&<button onClick={()=>open('新建角色')}>＋ 新建角色</button>}</div>
 {s.users.map(([name,active])=><article key={name}><strong>{name}</strong>{active?'正常':'已停用'}<small>{grant&&(s.assigned.filter(x=>x[0]===name).map(x=>x[1]).join(' · ')||'普通选手')}</small><div className="right"/>{grant&&name!=='admin'&&<button onClick={()=>{choose(name);open('分配角色')}}>分配角色</button>}{accounts&&name!=='admin'&&name!==s.user&&<button onClick={()=>send('toggle','',{name})}>{active?'停用':'启用'}</button>}</article>)}
 {grant&&<><h2>角色权限明细</h2>{s.roles.map(([role,p])=><article key={role+p}>{role}<b>{p}</b></article>)}</>}</>:<><section><svg viewBox="0 0 620 300" preserveAspectRatio="none" aria-hidden="true">{Array.from({length:46},(_,i)=><path key={i} d={`M0 ${280+i*3} Q110 ${300-i*4} 230 ${170+i*3} T410 ${60+i*4} T660 ${90-i*3}`} fill="none" stroke="#74ffcb" opacity={.85-i*.014}/>)}</svg>
 <small>CYBERRANGE　 /　 SEASON 01</small>
 <h1>校园网络安全挑战赛</h1><p>● {phase}　 ·　团队赛　 ·　{ranks.length} 支队伍　 ·　6 道题目</p>
 <button className="green" onClick={()=>me?go(page===0?1:0):open('创建队伍')}>{me?(page===0?'查看积分榜':'返回赛场'):'报名参赛'} <ArrowUpRight size={18}/></button></section>
 <h2>{['比赛题目','队伍积分榜','本队提交记录'][page]} <small>{page===0?'已完成 '+done.length+' / 6':phase==='封榜中'?'公开排名已冻结':'每 5 秒刷新'}</small></h2>
 {page===0?<div className="grid">{tasks.map(([cat,title,points],i)=>{const Icon=icons[i];return <button className="card" key={i} onClick={()=>{pick(i);open(me?'题目':'创建队伍')}}><span><Icon size={20}/> {cat}<b>{points} pts</b></span><h3>{title}</h3><span>0{i+1}　/　{done.includes(i)?'已完成':phase==='报名中'?'待开赛':'查看题目'}{done.includes(i)?<Check/>:<ArrowUpRight/>}</span></button>})}</div>:
 page===1?<>{ranks.map(([team,score],i)=><article key={team}>#{i+1}　{team}{me===team?' · 本队':''}<b>{score} pts</b></article>)}{!ranks.length&&'暂无报名队伍'}</>:
 <>{history.map(([i,n,p,time],k)=><article key={k}>{tasks[i][1]}　{time} UTC<b>{n?p?'练习完成':'+'+n:'未通过'}</b></article>)}{!history.length&&'暂无提交记录'}</>}
 </>}</main>
 {modal&&<div className="shade"><form key={modal} onSubmit={e=>{e.preventDefault();const d=new FormData(e.currentTarget);if(auth){send(actions[modal],'',{name:modal==='分配角色'?target:d.get('name'),password:d.get('password'),items:d.getAll('items')});return}send(modal==='裁判席'?'phase':modal==='题目'?'submit':modal==='创建队伍'?'create':'join',String(d.get('value')))}}>
 <button type="button" className="close" onClick={()=>open('')}>×</button><h2>{modal==='题目'?task[1]:modal}</h2>
 {auth?<>{modal==='分配角色'?<p>{target} · 取消全部勾选可恢复普通选手权限</p>:<input required name="name" placeholder={roleform?'角色名称':'用户名'} autoComplete={roleform?'off':'username'}/>}
 {roleform?(modal==='新建角色'?s.labels:[...new Set(s.roles.map(x=>x[0]))]).map(x=><label key={x}><input type="checkbox" name="items" value={x} defaultChecked={modal==='分配角色'&&s.assigned.some(y=>y[0]===target&&y[1]===x)}/>{x}</label>):<input type="password" name="password" required placeholder="密码（至少 10 位）" autoComplete={modal==='登录'?'current-password':'new-password'}/>}
 <button className="green">{roleform?'保存':modal}</button>{['登录','注册'].includes(modal)&&<button type="button" onClick={()=>open(modal==='登录'?'注册':'登录')}>{modal==='登录'?'注册选手账号':'返回登录'}</button>}</>:modal==='我的账号'?<><p>{s.user} · {me||'尚未组队'}</p><button type="button" onClick={()=>send('logout')}>退出登录</button></>:modal==='裁判席'?next[phase].length?<><p>当前{phase}，状态变更不可撤销。</p><select name="value">{next[phase].map(x=><option key={x}>{x}</option>)}</select><button className="green">确认变更</button></>:'赛事已进入复现阶段':modal==='题目'?<>{task[3]||'开赛后解锁题目'}{task[4]&&<pre>{task[4]}</pre>}{!done.includes(id)&&['比赛中','封榜中','复现中'].includes(phase)&&<><input name="value" required placeholder="输入答案"/><button className="green">{phase==='复现中'?'练习提交（不计分）':'提交答案'}</button></>}</>:modal!=='提示'&&<><input name="value" required placeholder={modal==='创建队伍'?'输入队名，个人也可独立建队':'输入队伍码'}/><button className="green">{modal}</button><button type="button" onClick={()=>open(modal==='创建队伍'?'加入队伍':'创建队伍')}>{modal==='创建队伍'?'已有队伍码？加入队伍':'创建新队伍'}</button></>}
 {msg&&<p>{msg}</p>}</form></div>}</>}
createRoot(document.getElementById('root')!).render(<App/>)
