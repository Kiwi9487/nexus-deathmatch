/* 自动跑雪山地图，专找能爬出去、掉出去、卡死的地方。用法：node test/escape.mjs [秒数] [随机种子]；掉出地图或困住就以 1 退出 */
import snow from '../next/core/maps/snow.js'
import {createWorld} from '../next/core/world.js'
import {createSim,createState,addPlayer} from '../next/core/sim.js'
import {BTN} from '../next/core/constants.js'
const W=createWorld(snow),secs=+process.argv[2]||20,seed=+process.argv[3]||1,G=W.land
let sd=seed*7919+13;const R=()=>{sd=(sd*1103515245+12345)&0x7fffffff;return sd/0x7fffffff}
const s=createState(seed),p=addPlayer(s,1,'a',true),sim=createSim(W,s);s.phase='live'
const P=q=>q.map((v,i)=>(i===0?v+64:i===2?48-v:v).toFixed(1)).filter((_,i)=>1).join(' ')
const been=new Map();const keep=()=>{const k=p.pos.map((v,i)=>Math.floor(v/(i===1?.6:.8))).join();if(!been.has(k))been.set(k,{n:0,snap:structuredClone(p),up:globalThis.cur})}
for(const q of W.spawns){sim.spawn(p);p.pos=[q.x,q.y,q.z];p.vel=[0,0,0];keep()}
const T0=Date.now(),esc=new Map();let tk=0,falls=0,steepN=0,hi=[0]
while(Date.now()-T0<secs*1000){let c=null,k=0;for(const v of been.values()){const w=1/(1+v.n)**2;k+=w;if(R()*k<w)c=v}
 c.n++;globalThis.cur=c;Object.assign(p,structuredClone(c.snap));let yaw=R()*6.283,b=BTN.FWD
 for(let i=0;i<110;i++){if(i%18===0){if(R()<.35)yaw+=(R()-.5)*2.4;b=BTN.FWD|(R()<.6?BTN.SPRINT:0)|(R()<.3?BTN.DASH:0)|(R()<.12?BTN.CROUCH:0)}
  p.hp=100;s.timeLeft=300;s.tick=1;const a=[...p.pos];if(p.ground)p.gg=[...a];sim.step({1:{seq:++tk,buttons:b|(R()<.12?BTN.JUMP:0),yaw,pitch:0}})
  if(a[1]<-2.7&&p.pos[1]>-2){falls++;if(falls<3)console.log('掉',P(a),'→',P(p.pos),'从',P(c.snap.pos),'路线',(()=>{let o=[],q=c;while(q&&o.length<40){o.push(P(q.snap.pos));q=q.up}return o.slice(0,14).join(' < ')})());break}
  if(p.ground&&!p.climb){const g=G.at(p.pos[0],p.pos[2]),n=G.normal(p.pos[0],p.pos[2]);if(Math.abs(g-p.pos[1])<.15&&n[1]<.6){steepN++;const key=[Math.round((p.pos[0]+64)/2)*2,Math.round((48-p.pos[2])/2)*2].join();const o=esc.get(key)||{n:0,from:P(c.snap.pos),y:0};o.n++;o.y=Math.max(o.y,p.pos[1]);esc.set(key,o)}
   if(p.pos[1]>hi[0])hi=[p.pos[1],P(p.pos)];keep()}}}
console.log('到过',been.size,'掉出',falls,'陡坡上',steepN,'最高',hi[1]);console.log([...esc].sort((a,b)=>b[1].n-a[1].n).slice(0,14).map(([k,o])=>k+' 高'+o.y.toFixed(1)+' ×'+o.n+' 来自 '+o.from).join('\n'))

{let bad=[];const L=[...been.values()];for(let i=0;i<L.length;i+=Math.ceil(L.length/900)){const q=L[i].snap;let ok=false;for(let tr=0;tr<10&&!ok;tr++){Object.assign(p,structuredClone(q));let yaw=tr*.63+R();for(let k=0;k<64*4&&!ok;k++){if(k%40===39)yaw+=(R()-.5)*3;p.hp=100;s.timeLeft=300;sim.step({1:{seq:++tk,buttons:BTN.FWD|(k%30<2?BTN.JUMP:0),yaw,pitch:0}});ok=Math.hypot(p.pos[0]-q.pos[0],p.pos[2]-q.pos[2])>3}}if(!ok)bad.push(P(q.pos))}
console.log('困住',bad.length,bad.slice(0,12).join(' | '));if(falls||bad.length)process.exit(1)}
