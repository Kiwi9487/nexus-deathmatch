/* 检视动作的量具，由 inspect-fit.mjs 注入 lab.html 页面运行：摆姿势、体素化枪身、量陷入深度、搜手型。 */
window.setup = async (id) => { await a.arsenal.load(id,'fp'); vm.equip(id); Object.assign(G,{gun:id,mag:9,reloadT:0,equipT:0,low:0,ads:0,pos:[-1,0,-7.5]}); st.camera.fov=70.5; st.camera.position.set(-1,1.62,-7.5); st.camera.lookAt(3,1.5,0); st.camera.updateMatrixWorld(); st.vcam.fov=54; st.vcam.updateProjectionMatrix(); vm.insp.reset(); vm.inspect=0; vm.cyc=9; for(let i=0;i<40;i++) vm.update(G,{dx:0,dy:0},st.camera,1/60,i/60) }
// 穿模检查：把每个部件体素化成实心，再看手臂顶点陷进去多深
window.VOX = {}
window.voxel = (part, key) => { if (VOX[key]) return VOX[key]
  const h=0.003, pts=[]; part.updateMatrixWorld(true); const inv=part.matrixWorld.clone().invert(); const lo=[9,9,9],hi=[-9,-9,-9], tris=[]
  part.traverse(o=>{ if(!o.isMesh||/glass/.test(o.name))return; const g=o.geometry,P=g.attributes.position,I=g.index,m=inv.clone().multiply(o.matrixWorld),v=[]; for(let i=0;i<P.count;i++){const q=new THREE.Vector3().fromBufferAttribute(P,i).applyMatrix4(m); v.push(q); q.toArray().forEach((x,k)=>{lo[k]=Math.min(lo[k],x);hi[k]=Math.max(hi[k],x)})} for(let i=0;i<I.count;i+=3) tris.push([v[I.getX(i)],v[I.getX(i+1)],v[I.getX(i+2)]]) })
  const PAD=14,O=lo.map(x=>x-PAD*h),N=hi.map((x,k)=>Math.ceil((x-O[k])/h)+PAD),[X,Y,Z]=N,D=new Int16Array(X*Y*Z).fill(-1),id=(x,y,z)=>x+X*(y+Y*z); const q=new THREE.Vector3()
  for(const [a,b,c] of tris){const L=Math.max(a.distanceTo(b),b.distanceTo(c),a.distanceTo(c)),n=Math.max(1,Math.ceil(L/(h*0.6))); for(let i=0;i<=n;i++)for(let j=0;j<=n-i;j++){const u=i/n,w=j/n; q.set(a.x+(b.x-a.x)*u+(c.x-a.x)*w,a.y+(b.y-a.y)*u+(c.y-a.y)*w,a.z+(b.z-a.z)*u+(c.z-a.z)*w); D[id(Math.floor((q.x-O[0])/h),Math.floor((q.y-O[1])/h),Math.floor((q.z-O[2])/h))]=1 }}
  // 从外面灌水：0 = 外部
  let S=[0]; D[0]=0; const st=[1,-1,X,-X,X*Y,-X*Y]; while(S.length){const i=S.pop(),x=i%X,y=((i/X)|0)%Y,z=(i/(X*Y))|0; const ok=[x<X-1,x>0,y<Y-1,y>0,z<Z-1,z>0]; for(let k=0;k<6;k++)if(ok[k]&&D[i+st[k]]===-1){D[i+st[k]]=0;S.push(i+st[k])}}
  for(let i=0;i<D.length;i++) if(D[i]===-1) D[i]=1
  // 离表面几格
  let F=[]; for(let i=0;i<D.length;i++) if(D[i]===1){ D[i]=999 } ; for(let i=0;i<D.length;i++) if(D[i]===0){ for(const s of st) if(D[i+s]===999){D[i+s]=1;F.push(i+s)} }
  while(F.length){const G=[]; for(const i of F)for(const s of st) if(D[i+s]>D[i]+1){D[i+s]=D[i]+1;G.push(i+s)} F=G}
  // 外面离表面几格，记成负数
  F=[]; const ins=(i)=>{const x=i%X,y=((i/X)|0)%Y,z=(i/(X*Y))|0;return x>0&&x<X-1&&y>0&&y<Y-1&&z>0&&z<Z-1}; const E=new Int16Array(D.length).fill(999); for(let i=0;i<D.length;i++) if(D[i]>0){E[i]=0;F.push(i)}
  while(F.length){const G=[]; for(const i of F)for(const s of ins(i)?st:[]) if(E[i+s]>E[i]+1){E[i+s]=E[i]+1;G.push(i+s)} F=G}
  for(let i=0;i<D.length;i++) if(D[i]<=0) D[i]=-E[i]
  return VOX[key]={O,N,D,h} }
window.gapAt = (v,p) => { const c=[p.x,p.y,p.z]; let ex=0; const g=c.map((q,k)=>{const n=Math.floor((q-v.O[k])/v.h),m=Math.min(v.N[k]-1,Math.max(0,n));ex+=Math.abs(n-m);return m}); return (Math.max(0,-v.D[g[0]+v.N[0]*(g[1]+v.N[1]*g[2])])+ex)*v.h*1000 }
window.depthAt = (v,p) => { const x=Math.floor((p.x-v.O[0])/v.h),y=Math.floor((p.y-v.O[1])/v.h),z=Math.floor((p.z-v.O[2])/v.h); if(x<0||y<0||z<0||x>=v.N[0]||y>=v.N[1]||z>=v.N[2])return 0; return Math.max(0,v.D[x+v.N[0]*(y+v.N[1]*z)])*v.h*1000 }
window.armv = () => { if(window.AV) return AV; AV=[]; vm.arms.traverse(o=>{ if(!o.isSkinnedMesh) return; const S=o.geometry.attributes.skinIndex,W=o.geometry.attributes.skinWeight; for(let i=0;i<S.count;i++){ let b=0,m=-1; for(let k=0;k<4;k++){const w=W.getComponent(i,k); if(w>m){m=w;b=S.getComponent(i,k)}} const n=o.skeleton.bones[b].name.replace(/^Bip01_?/,'').replace(/[_ ]/g,''); const g=/Finger/.test(n)?n[0]+'finger':/Hand/.test(n)?n[0]+'hand':/Forearm|UpperArm/i.test(n)?n[0]+'arm':null; if(g) AV.push([o,i,g]) } }); return AV }
window.probe1 = (id) => { vm.root.updateMatrixWorld(true); vm.arms.updateMatrixWorld(true); const q=new THREE.Vector3(),r=new THREE.Vector3(),out={},parts=Object.entries(vm.parts).filter(([k])=>k!=='glass'&&k!=='trigger').map(([k,p])=>[k,voxel(p,id+k),p.matrixWorld.clone().invert()])
  const vi=st.vcam.matrixWorldInverse.copy(st.camera.matrixWorld).invert(); let near=9
  for(const [o,i,g] of armv()){ o.getVertexPosition(i,q); q.applyMatrix4(o.matrixWorld); for(const [k,v,m] of parts){ const d=depthAt(v,r.copy(q).applyMatrix4(m)); if(d>0){const e=out[g+'>'+k]||=[0,0]; e[0]=Math.max(e[0],d); if(d>6)e[1]++} } r.copy(q).applyMatrix4(vi); if(r.z<0&&Math.abs(r.y)<-r.z*0.51&&Math.abs(r.x)<-r.z*0.91) near=Math.min(near,-r.z) }
  let gn=9; vm.m.group.traverse(o=>{ if(!o.isMesh) return; const P=o.geometry.attributes.position; for(let i=0;i<P.count;i+=5){ r.fromBufferAttribute(P,i).applyMatrix4(o.matrixWorld).applyMatrix4(vi); if(r.z<0&&Math.abs(r.y)<-r.z*0.51&&Math.abs(r.x)<-r.z*0.91) gn=Math.min(gn,-r.z)} })
  return {out,near,gn} }
window.clipcheck = async (id, step=3) => { await setup(id); const base=probe1(id), T=vm.insp.constructor&&0; vm.startInspect(); const rows={}; let t=0,f=0,near=9,gn=9; const nears=[]
  while(vm.insp.on&&t<20){ vm.update(G,{dx:0,dy:0},st.camera,1/60,t); t+=1/60; if(f++%step) continue; const r=probe1(id); if(r.near<near)near=r.near; if(r.gn<gn)gn=r.gn
    for(const k in r.out){ const b=base.out[k]||[0,0],e=rows[k]||={max:0,at:0,n:0,base:b,spans:[]}; const [d,n]=r.out[k]; if(d>e.max){e.max=d;e.at=t} if(n>e.n)e.n=n; if(d>Math.max(b[0]+4,9)&&n>Math.max(3,b[1]*1.4)) e.spans.push([+t.toFixed(2),d,n]) } }
  return {id,T:t,near,gn,rows} }
// 量着陷入程度挑出来以后看画面定下的手型，不再搜
window.PIN={r44:{cyl:[-4,-4.8,1.6,0.94,-11.09,-11.22,-15.99],flick1:[-1.1,3.7,1.8,0.99,22.68,-2.15,11.07]}}
// 自动贴合：小范围挪动手型，直到手指、手掌不再陷进枪里
window.vset = (side, re) => { const k=side+re; window.VS||={}; if(VS[k]) return VS[k]; const R=new RegExp(re), o=[]; vm.arms.traverse(m=>{ if(!m.isSkinnedMesh)return; const S=m.geometry.attributes.skinIndex,W=m.geometry.attributes.skinWeight; for(let i=0;i<S.count;i++){let b=0,x=-1;for(let k=0;k<4;k++){const w=W.getComponent(i,k);if(w>x){x=w;b=S.getComponent(i,k)}} const n=m.skeleton.bones[b].name.replace(/^Bip01_?/,'').replace(/[_ ]/g,''); if(n[0]===side&&R.test(n.slice(1)))o.push([m,i])}}); return VS[k]=o }
window.pen = (id, vs, tol=3) => { vm.root.updateMatrixWorld(true); let s=0,mx=0,n=0; const q=new THREE.Vector3(),r=new THREE.Vector3(),ps=Object.entries(vm.parts).filter(([k])=>k!=='glass'&&k!=='trigger').map(([k,p])=>[voxel(p,id+k),p.matrixWorld.clone().invert()]); for(const [o,i] of vs){o.getVertexPosition(i,q);q.applyMatrix4(o.matrixWorld);let d=0;for(const [v,m] of ps)d=Math.max(d,depthAt(v,r.copy(q).applyMatrix4(m))); if(d>tol){s+=(d-tol);n++} mx=Math.max(mx,d)} return [s,mx,n] }
// 贴合：每根手指和手掌离该握的部件还差几毫米
window.FULL=/^(hold|mag|under|fore|can1|can2|shells2?|slide|slapped)$/; window.PINCH=/^(lrack|tee|rack|bolt|knob)$/
window.touch = (id,side,key) => { const full=FULL.test(key),pn=PINCH.test(key); if(!full&&!pn)return ()=>0; const names=key==='mag'||key==='cyl'?['mag']:/^(lrack|tee|rack)$/.test(key)?['charge']:/^(bolt|knob|slide)$/.test(key)?['bolt']:key==='fore'?['charge']:null
  const all=Object.keys(vm.parts).filter(k=>k!=='glass'&&k!=='trigger'), use=names&&vm.parts[names[0]]?names:all, sets=(full?['Finger1','Finger2','Finger3','Finger4','Hand','Finger0']:['Finger1','Finger2']).map(n=>vset(side,n+(n==='Hand'?'':'')).filter((_,i)=>i%2===0)), q=new THREE.Vector3(),r=new THREE.Vector3(); if(side==='L'&&key==='hold'&&/^(p9|r44|m8|e50|f18)$/.test(id))return()=>0
  return ()=>{ const ps=use.map(k=>[voxel(vm.parts[k],id+k),vm.parts[k].matrixWorld.clone().invert()]); let s=0; sets.forEach((S,j)=>{let g=99; for(const [o,i] of S){o.getVertexPosition(i,q);q.applyMatrix4(o.matrixWorld); for(const [v,m] of ps)g=Math.min(g,gapAt(v,r.copy(q).applyMatrix4(m)))} s+=Math.max(0,g-3)*(full?[9,9,8,6,14,5][j]:12)}); return s } }
window.rnd = () => { let u=0; for(let i=0;i<4;i++)u+=Math.random(); return u-2 }
window.search = (f, x0, sig, n) => { let b=x0.slice(),fb=f(b),s=1; for(let i=0;i<n;i++){ const c=b.map((x,j)=>x+(Math.random()<0.6?rnd()*sig[j]*s:0)),v=f(c); if(v<fb){fb=v;b=c;s=Math.min(1.3,s*1.15)}else s=Math.max(0.12,s*0.985) } return [b,fb] }
window.seek = (T) => { let t=0; vm.startInspect(); while(t<T-1e-6){vm.update(G,{dx:0,dy:0},st.camera,1/60,t);t+=1/60} return t }
window.snaps = (ts) => { const o=[]; let t=0; vm.startInspect(); for(const T of ts){ while(t<T-1e-6){vm.update(G,{dx:0,dy:0},st.camera,1/60,t);t+=1/60} o.push({t:vm.insp.t,x:vm.insp.x.slice(),T}) } return o }
window.go = (s) => { const I=vm.insp; I.t=s.t; I.x.set(s.x); I.v.fill(0); I.live=true; I.k=1; vm.inspect=Math.max(s.t,0.001); vm.update(G,{dx:0,dy:0},st.camera,0,s.t) }
window.fitgun = async (id, FIT, CLIPS, budget, LIVE = FIT) => {
  await setup(id); const C=CLIPS[id], F=LIVE[id]={}, log=[]
  const hand={l:'L',r:'R'}
  for (const side of ['l','r']) if (C[side]) { const K=C[side], fing=vset(hand[side],'Finger|Hand')
    // 接触点
    const seen=new Set(); K.forEach((k,i)=>{ const key=k[1]; if(key==='hold'&&k[0]<0.3&&!(K[i+1]&&K[i+1][1]==='hold'))return; if(typeof key!=='string'||['off','twirl','loop'].includes(key)||(id==='s2'&&key==='fore')||(side==='r'&&key==='hold')||seen.has(key))return; seen.add(key); const fk=key==='hold'?'hold'+side:key; if(PIN[id]?.[key]){F[fk]=PIN[id][key];return} const n=K[i+1]&&K[i+1][1]===key?K[i+1][0]:k[0]; const ts=[...new Set((n>k[0]?[k[0]+0.02,(k[0]+n)/2,n-0.02]:[k[0]]).map(t=>key==='hold'?Math.min(Math.max(t,0.4),C.T-0.5):t).filter(t=>t>=k[0]||key==='hold'))].sort((a,b)=>a-b); vm.insp.reset(); vm.inspect=0; const S=snaps(ts)
      const tc=touch(id,hand[side],key), con=FULL.test(key)||PINCH.test(key); const x0=F[fk]||[0,0,0,1,0,0,0], ev=(x)=>{ F[fk]=x; let s=0; for(const q of S){go(q);const e=pen(id,fing,5);s+=e[0]+e[1]*6+tc()} return s/S.length+(Math.hypot(x[0],x[1],x[2])**1.3)*(con?1.5:4)+Math.abs(x[3]-1)*(con?200:500)+(x[3]>1.5||x[3]<0.5?1e5:0)+(Math.abs(x[4])+Math.abs(x[5])+Math.abs(x[6]))*3+(Math.max(Math.abs(x[4]),Math.abs(x[5]),Math.abs(x[6]))>28?1e5:0) }
      const a=ev(x0); let x1=x0,v1=a; if(con)for(const dx of [-12,0,12,24,36])for(const dy of [-12,0,12,24,36]){const c=[key==='bolt'||key==='knob'||key==='rack'?-dx/2:dx/2,key==='hold'?dy:key==='mag'?-dy/2:dy/3,0,1,0,0,0],q=ev(c);if(q<v1){v1=q;x1=c}}
      const [x,v]=search(ev,x1,con?[9,9,7,0.15,8,8,8]:[5,5,5,0.12,7,7,7],budget*3); F[fk]=x.map((q,j)=>j<3?Math.round(q*10)/10:Math.round(q*100)/100); go(S[0]); log.push(`${key} ${Math.round(a)}→${Math.round(v)} 差${Math.round(tc())} 陷${pen(id,fing,5).slice(0,2).map(Math.round)} ${F[fk]}`) })
    // 途中绕开的方向
    const arm=vset(hand[side],'Finger|Hand|Forearm')
    for(let i=0;i<K.length-1;i++){ const a=K[i],b=K[i+1]; if(a[1]===b[1]||b[0]-a[0]<0.1||/twirl|loop/.test(a[1]+b[1])||(/can/.test(a[1])&&/can/.test(b[1]))||(b[2]&&!Math.hypot(...b[2])))continue; const ts=[]; for(let j=1;j<=7;j++)ts.push(a[0]+(b[0]-a[0])*j/8); vm.insp.reset(); vm.inspect=0; const S=snaps(ts), n=side+(i+1), x0=F[n]||b[2]||(side==='l'?[-0.07,-0.05,0.02]:[0.05,0.01,0.02])
      const ev=(x)=>{ F[n]=x; let s=0,m=0; for(const q of S){go(q);const e=pen(id,arm,4);s+=e[0];m=Math.max(m,e[1])} const h=Math.hypot(...x); return s/S.length+m*12+h*900+Math.max(0,h-(side==='r'?0.06:0.11))*20000 }
      const e0=ev(x0); if(e0<200+Math.hypot(...x0)*700){ if(!C[side][i+1][2]&&!F[n])0; delete F[n]; if(x0!==b[2]&&F[n]===undefined&&0)F[n]=x0; continue } const [x,v]=search(ev,x0,[0.03,0.03,0.03],budget); F[n]=x.map(q=>Math.round(q*1000)/1000); log.push(`${n} ${Math.round(e0)}→${Math.round(v)} ${F[n]}`) }
  }
  return {F,log} }
