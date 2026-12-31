import * as T from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
const scenes=await (await fetch('scenes.json')).json();
await Promise.all([document.fonts.load('800 40px Cairo','زيت 27'),document.fonts.load('600 40px Cairo','زيت 27')]);
let acc=0;for(const s of scenes){s.t0=acc;acc+=s.dur}
window.total=acc;
const R=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
R.setPixelRatio(devicePixelRatio);R.setSize(innerWidth,innerHeight);R.shadowMap.enabled=true;R.shadowMap.type=T.PCFSoftShadowMap;
R.toneMapping=T.ACESFilmicToneMapping;R.toneMappingExposure=1.02;document.body.prepend(R.domElement);
const S=new T.Scene();S.background=new T.Color('#efe6d3');S.fog=new T.Fog('#efe6d3',26,75);
S.environment=new T.PMREMGenerator(R).fromScene(new RoomEnvironment(),.04).texture;S.environmentIntensity=.55;
const cam=new T.PerspectiveCamera(42,innerWidth/innerHeight,.1,200);
S.add(new T.HemisphereLight('#fff6e0','#b9a98a',.7));
const sun=new T.DirectionalLight('#fff0d0',2.6);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
Object.assign(sun.shadow.camera,{left:-15,right:15,top:15,bottom:-15,near:1,far:60});sun.shadow.bias=-.0006;sun.shadow.normalBias=.03;sun.shadow.radius=5;S.add(sun,sun.target);
// helpers
let seed=7;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647};
const cl=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),sm=(x,a=0,b=1)=>{x=cl((x-a)/(b-a));return x*x*x*(x*(x*6-15)+10)},mix=(a,b,k)=>a+(b-a)*k;
const pop=x=>{x=cl(x);return x===0?0:1+2.2*Math.pow(x-1,3)+1.2*Math.pow(x-1,2)};
const M=(c,r=.5,m=0,o={})=>new T.MeshStandardMaterial({color:c,roughness:r,metalness:m,...o});
const steel=M('#c9ced0',.26,.92),dark=M('#3d4430',.5,.3),cream=M('#fbf3e1',.55),olive=M('#6f7d2c',.4),wood=M('#7a5636',.85),paste=M('#77752f',.55),brass=M('#c79a3c',.3,.85),belt=M('#33352e',.85);
const oil=new T.MeshPhysicalMaterial({color:'#e0a512',roughness:.12,clearcoat:1,emissive:'#8a5a00',emissiveIntensity:.35});
const glass=new T.MeshPhysicalMaterial({color:'#e8f4f2',roughness:.04,transparent:true,opacity:.2,clearcoat:1,side:T.DoubleSide,depthWrite:false});
const add=(p,g,m,x=0,y=0,z=0,sh=true)=>{const o=new T.Mesh(g,m);o.position.set(x,y,z);o.castShadow=sh&&!m.transparent;o.receiveShadow=true;p.add(o);return o};
const box=(w,h,d,r=.08)=>new RoundedBoxGeometry(w,h,d,4,Math.min(r,w/2.1,h/2.1,d/2.1)),cyl=(a,b,h,n=48,...k)=>new T.CylinderGeometry(a,b,h,n,1,...k),sph=(r,n=32)=>new T.SphereGeometry(r,n,n*.7|0);
const lathe=(pts,n=64)=>new T.LatheGeometry(pts.map(p=>new T.Vector2(...p)),n);
const grp=(p,x=0,y=0,z=0)=>{const g=new T.Group();g.position.set(x,y,z);p.add(g);return g};
function label(p,w,h,x,y,z,o={}){const c=document.createElement('canvas');c.width=w*220;c.height=h*220;const g=c.getContext('2d'),tx=new T.CanvasTexture(c);tx.colorSpace=T.SRGBColorSpace;tx.anisotropy=8;
 const m=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:tx,transparent:true,toneMapped:false}));m.position.set(x,y,z);p.add(m);let last;
 m.set=s=>{if(s===last)return;last=s;g.clearRect(0,0,c.width,c.height);if(o.bg){g.fillStyle=o.bg;g.beginPath();g.roundRect(0,0,c.width,c.height,c.height*.24);g.fill()}
  g.fillStyle=o.fg||'#2c3119';g.textAlign='center';g.textBaseline='middle';g.direction='rtl';let f=c.height*(o.k||.55);g.font=`800 ${f}px Cairo`;const tw=g.measureText(s).width;if(tw>c.width*.9){f*=c.width*.9/tw;g.font=`800 ${f}px Cairo`}
  g.fillText(s,c.width/2,c.height*.54);tx.needsUpdate=true};return m}
// instanced helper
const D=new T.Object3D();
const oliveGeo=sph(.2,20);oliveGeo.scale(.82,1.12,.82);
const leafGeo=(()=>{const g=new T.SphereGeometry(.2,10,6);g.scale(.32,1.25,.07);return g})();
const cols=['#7d8f2f','#8d9a3a','#5f6f28','#58304a','#6d7a2b','#432a3c'].map(c=>new T.Color(c));
function inst(p,geo,mat,n,tint){const m=new T.InstancedMesh(geo,mat,n);m.castShadow=m.receiveShadow=true;m.frustumCulled=false;if(tint)for(let i=0;i<n;i++)m.setColorAt(i,tint(i));p.add(m);
 m.put=(i,x,y,z,s=1,rx=0,ry=0,rz=0)=>{D.position.set(x,y,z);D.rotation.set(rx,ry,rz);D.scale.setScalar(Math.max(s,1e-4));D.updateMatrix();m.setMatrixAt(i,D.matrix)};m.done=()=>m.instanceMatrix.needsUpdate=true;return m}
const oMat=()=>new T.MeshPhysicalMaterial({color:'#fff',roughness:.32,clearcoat:.6,clearcoatRoughness:.25});
const lMat=()=>M('#fff',.6);const lt=()=>new T.Color(['#7f9150','#94a468','#5f7440'][rnd()*3|0]);
const olives=(p,n)=>inst(p,oliveGeo,oMat(),n,()=>cols[rnd()*cols.length|0]);
// world
const SP=12,X=i=>i*SP;
const fl=add(S,new T.PlaneGeometry(400,200),M('#e9dcc0',.75),60,0,0);fl.rotation.x=-Math.PI/2;fl.castShadow=false;
const st=[...Array(10)].map((_,i)=>grp(S,X(i)));
const up=[];
// connecting line: rail between stations 3..10, pipe above
add(S,box(X(8)-2,.16,.5),steel,X(5.6),.5,-2.6);
for(let i=0;i<24;i++)add(S,cyl(.07,.07,.5,12),dark,X(1.8)+i*4,.25,-2.6);
{const pipe=add(S,cyl(.16,.16,X(5),24),brass,X(6.7),4.9,-2.6);pipe.rotation.z=Math.PI/2}
for(let i=0;i<10;i++)if(i!==1)add(st[i],cyl(3.3,3.4,.18,80),cream,0,.09,0);
// 1 scale
{const g=st[0];add(g,box(3.6,.9,2.6,.2),dark,0,.65,0);add(g,cyl(.35,.45,.4),steel,0,1.25,0);
 const bowl=grp(g,0,1.45,0);const b=add(bowl,lathe([[0,0],[1,.02],[1.6,.35],[1.95,1],[2,1.08],[1.9,1.05],[1.55,.42],[.95,.1],[0,.08]]),steel);b.material=steel.clone();b.material.side=T.DoubleSide;
 const L=label(g,2.5,.62,0,.68,1.32,{bg:'#f7f0dc',k:.66});const n=170,o=olives(bowl,n),P=[];
 for(let i=0;i<n;i++){const k=i/n,y=.3+k*1.25,rm=(y<1?.75+.95*Math.sqrt(y-.2):1.6*(1.62-y)/.62+.1),a=i*2.39996,r=rm*Math.sqrt((i%23+.5)/23);P.push([Math.cos(a)*r,y,Math.sin(a)*r,rnd()*6,rnd()*6])}
 up.push((t,s,d)=>{const e=d*.72;for(let i=0;i<n;i++){const ti=.15+i/n*e,q=cl((s-ti)/.45),[x,y,z,a,b2]=P[i];const h=y+(1-q*q)*6;o.put(i,x,q>0?h:-9,z,q>0?1:0,a+(1-q)*4,0,b2)}o.done();
  bowl.position.y=1.45-.12*sm(s,0,e);const kg=5*cl((s-.5)/e);L.set(kg.toFixed(1)+' كغ')})}
// 2 tree
{const g=st[1];add(g,cyl(5,5.2,.14,80),M('#a99a63',.95),0,.07,0);
 const tr=new T.CatmullRomCurve3([[0,0,-.6],[.25,1.2,-.6],[-.2,2.3,-.5],[.15,3.5,-.4]].map(a=>new T.Vector3(...a)));add(g,new T.TubeGeometry(tr,30,.42,14),wood);add(g,cyl(.4,.85,.7,14),wood,0,.35,-.6);
 const crown=grp(g,0,3.2,-.4);for(let i=0;i<9;i++){const a=i*.7,c=new T.CatmullRomCurve3([new T.Vector3(0,-.2,0),new T.Vector3(Math.cos(a)*.9,.8,Math.sin(a)*.8),new T.Vector3(Math.cos(a)*2,1.2+(i%3)*.5,Math.sin(a)*1.7)]);add(crown,new T.TubeGeometry(c,14,.1,8),wood)}
 const nl=1500,lv=inst(crown,leafGeo,lMat(),nl,lt),no=90,ol=olives(crown,no);const rp=(sh)=>{const a=rnd()*6.283,u=rnd()*2-1,r=Math.cbrt(mix(sh,1,rnd())),q=Math.sqrt(1-u*u);return[Math.cos(a)*q*r*2.4,1.4+u*r*1.7,Math.sin(a)*q*r*2]};
 for(let i=0;i<nl;i++){const p=rp(.25);lv.put(i,...p,1.25,rnd()*6,rnd()*6,rnd()*6)}lv.done();
 const P=[...Array(no)].map(()=>{const p=rp(.75);if(p[2]<0)p[2]*=-1;return[...p,1.7+rnd()*2.4,rnd()*6]});
 const cv=document.createElement('canvas');cv.width=cv.height=64;const c=cv.getContext('2d');c.strokeStyle='#2f6b46';c.lineWidth=7;c.strokeRect(0,0,64,64);const tx=new T.CanvasTexture(cv);tx.wrapS=tx.wrapT=T.RepeatWrapping;tx.repeat.set(26,18);tx.anisotropy=8;
 const net=add(g,new T.PlaneGeometry(6.6,4.8),M('#fff',.8,0,{map:tx,transparent:true,alphaTest:.3,side:T.DoubleSide}),0,.17,1.2);net.rotation.x=-Math.PI/2;const roll=add(g,cyl(.2,.2,4.8,24),M('#2f6b46',.8));roll.rotation.x=Math.PI/2;
 up.push((t,s,d)=>{const k=sm(s,.1,1.5);net.scale.x=Math.max(k,.001);net.position.x=-3.3+3.3*k;roll.position.set(-3.3+6.6*k,.3,1.2);roll.scale.set(1.3-k,1,1.3-k);
  const sh=sm(s,1.3,1.7)*(1-sm(s,d-1.4,d-.6));crown.rotation.z=Math.sin(s*24)*.035*sh;crown.position.x=Math.sin(s*24)*.05*sh;
  for(let i=0;i<no;i++){const[x,y,z,ti,r]=P[i],q=Math.max(0,s-ti),fl=-3.2+.3,yy=y-6*q*q;const land=yy<fl;const tl=Math.sqrt((y-fl)/6),b=land?Math.abs(Math.sin((q-tl)*9))*.35*Math.exp(-(q-tl)*5):0;ol.put(i,x*(1+.1*cl(q)),land?fl+b:yy,z+cl(q)*.6,1.05,r+q*3*(land?0:1),0,r)}ol.done()})}
// conveyor
const conveyor=(g,y,w=7.2)=>{add(g,box(w,.22,2.2,.1),belt,0,y,0);add(g,box(w,.3,.12),steel,0,y+.08,1.15);add(g,box(w,.3,.12),steel,0,y+.08,-1.15);for(const x of[-2.6,2.6])for(const z of[-.9,.9])add(g,cyl(.09,.09,y,12),steel,x,y/2,z);const rs=[];for(let i=0;i<8;i++){const r=add(g,cyl(.13,.13,2.1,16),steel,-w/2+.5+i*(w-1)/7,y-.22,0);r.rotation.x=Math.PI/2;rs.push(r)}return rs};
// 3 cleaning
{const g=st[2];conveyor(g,1.5);const hood=grp(g,0,4.9,0);add(hood,lathe([[1.75,-.9],[1.1,.1],[1.05,.9]]),(()=>{const m=steel.clone();m.side=T.DoubleSide;return m})());add(hood,new T.TorusGeometry(1.75,.07,12,64),brass,0,-.9,0).rotation.x=Math.PI/2;
 const fan=grp(hood,0,-.35,0);add(fan,sph(.25),brass);const bl=[];for(let i=0;i<6;i++){const a=grp(fan);a.rotation.y=i*Math.PI/3;const m=add(a,box(1,.05,.42,.02),olive,.65,0,0);m.rotation.x=.55;bl.push(m)}
 const n=72,o=olives(g,n),nl=110,l=inst(g,leafGeo,lMat(),nl,lt);const P=[...Array(n)].map((_,i)=>[i/n*7,(rnd()-.5)*1.8,rnd()*.14,rnd()*6]),Q=[...Array(nl)].map(()=>[(rnd()-.5)*6.4,(rnd()-.5)*1.8,rnd()*6,.9+rnd()*2.2]);
 up.push((t,s,d)=>{hood.position.y=4.9+(1-sm(s,-.6,.5))*4;bl.forEach((b,i)=>b.scale.setScalar(Math.max(.001,pop((s-.1-i*.08)/.35))));fan.rotation.y=Math.pow(Math.max(0,s-.5),1.5)*7;
  for(let i=0;i<n;i++){const[x,z,y,r]=P[i];o.put(i,((x+t*.75)%7)-3.5,1.82+y,z,1,Math.PI/2,0,r-t*3)}o.done();
  for(let i=0;i<nl;i++){const[x,z,r,ti]=Q[i],k=cl((s-ti)/1.2),e=k*k,a=r+k*9,rr=mix(Math.hypot(x,z),.35,Math.min(1,k*1.15)),a0=Math.atan2(z,x)+k*5;l.put(i,Math.cos(a0)*rr,2.05+e*3.4,Math.sin(a0)*rr,k>=1?0:1.35,a,a*.6,r)}l.done()})}
// 4 washing
{const g=st[3];const tub=add(g,box(6.6,1.3,2.8,.15),glass,0,1.35,0,false);const wat=new T.MeshPhysicalMaterial({color:'#7cc4d6',roughness:.08,transparent:true,opacity:.55,clearcoat:1});add(g,box(6.4,.95,2.6,.1),wat,0,1.25,0,false);add(g,box(6.8,.16,3,.06),steel,0,.65,0);for(const x of[-2.7,2.7])add(g,box(.2,.6,2.6),steel,x,.35,0);
 const bar=grp(g,0,4.3,0);add(bar,cyl(.14,.14,6.6,24),steel).rotation.z=Math.PI/2;const nz=[-2.2,-1.1,0,1.1,2.2].map(x=>{const a=grp(bar,x,-.1,0);add(a,cyl(.1,.26,.42,24),brass,0,-.2,0);return a});
 const n=80,o=olives(g,n),P=[...Array(n)].map(()=>[(rnd()-.5)*5.6,(rnd()-.5)*2.1,rnd()*6,rnd()]);const nd=700,dr=inst(g,sph(.045,8),new T.MeshPhysicalMaterial({color:'#a9dcea',roughness:.05,clearcoat:1}),nd),Q=[...Array(nd)].map((_,i)=>[i%5,rnd()*6.28,Math.sqrt(rnd()),rnd()]);dr.castShadow=false;
 const dust=M('#8f7a58',.95);const dn=60,du=inst(g,sph(.05,8),dust,dn),DP=[...Array(dn)].map(()=>[(rnd()-.5)*5.6,(rnd()-.5)*2,rnd()]);
 up.push((t,s,d)=>{nz.forEach((a,i)=>a.scale.setScalar(Math.max(.001,pop((s-.05-i*.13)/.35))));
  for(let i=0;i<n;i++){const[x,z,r,k]=P[i];o.put(i,x+Math.sin(t*.9+r)*.12,1.68+Math.sin(t*3+r)*.07+(k-.5)*.2,z,1.05,r+t*1.2,t*.5,r)}o.done();
  for(let i=0;i<nd;i++){const[j,a,rr,ph]=Q[i],on=s-.4-j*.13;const u=((t*1.9+ph)%1);const vis=on>u/1.9;dr.put(i,nz[j].position.x+Math.cos(a)*rr*.62*u,3.75-2.05*u,Math.sin(a)*rr*.8*u,vis?1:0)}dr.done();
  for(let i=0;i<dn;i++){const[x,z,k]=DP[i],f=sm(s,.7+k*1.4,2+k*1.8);du.put(i,x,1.95-f*1.1,z,1.2*(1-f*.8))}du.done()})}
// 5 crusher
{const g=st[4];const fr=grp(g,0,2.7,0);const sh=(r,d,m)=>{const q=add(fr,cyl(r,r,d,64,true,Math.PI*.0,Math.PI),m);q.rotation.x=Math.PI/2;return q};const s2=steel.clone();s2.side=T.DoubleSide;const back=add(fr,cyl(2.1,2.1,.15,64),dark,0,0,-.95);back.rotation.x=Math.PI/2;add(fr,new T.TorusGeometry(2.1,.13,16,80),steel,0,0,.75);const rim=add(fr,cyl(2.1,2.1,1.7,64,true),s2,0,0,-.1);rim.rotation.x=Math.PI/2;
 for(let i=0;i<40;i++){const a=i/40*6.283;const h=add(fr,sph(.06,10),dark,Math.cos(a)*1.98,Math.sin(a)*1.98,.35);}
 const rot=grp(fr,0,0,-.2);add(rot,cyl(.42,.42,.9,40),brass).rotation.x=Math.PI/2;const arms=[];for(let i=0;i<4;i++){const a=grp(rot);a.rotation.z=i*Math.PI/2;add(a,box(.22,1.35,.3),steel,0,.85,0);add(a,box(.62,.4,.55,.08),steel,0,1.5,0);arms.push(a)}
 for(const x of[-1.6,1.6])add(g,box(.35,1.6,1.5),dark,x,.9,-.2);
 add(g,lathe([[1.3,1.2],[.5,0]],48),s2,0,4.75,-.1);const tray=add(g,box(3,.3,2),steel,0,.35,.3);const heap=add(g,sph(1,40),paste,0,.45,.35);
 const hero=grp(g,0,3.1,2.1),mk=si=>{const h=grp(hero);const a=add(h,new T.SphereGeometry(.72,40,28,0,Math.PI),new T.MeshPhysicalMaterial({color:'#7d8f2f',roughness:.3,clearcoat:.7}));a.scale.set(.85,1.15,.85);const f=add(h,new T.CircleGeometry(.72,40),M('#c5c265',.5,0,{side:T.DoubleSide}));f.scale.set(.85,1.15,1);h.rotation.y=si>0?Math.PI/2:-Math.PI/2;const w=grp(hero);w.add(h);return w};const A=mk(1),B=mk(-1);const pit=add(hero,sph(.33),wood);pit.scale.set(.8,1.25,.8);
 const n=60,bits=inst(g,sph(.1,8),M('#fff',.6),n,i=>new T.Color(i%5?'#7b7a30':'#7a5636')),P=[...Array(n)].map(()=>[rnd()*6.28,rnd()*1.7,rnd()]);
 up.push((t,s,d)=>{rot.rotation.z=-(Math.pow(Math.max(0,s-.1),1.6)*4);const k=sm(s,.3,.9),o=sm(s,.9,1.5),c=sm(s,2.2,3);hero.scale.setScalar(Math.max(.001,k*(1-c)));hero.position.set(0,mix(3.1,2.7,c),mix(2.1,.4,c));A.position.x=.72*o;B.position.x=-.72*o;A.rotation.y=.95*o;B.rotation.y=-.95*o;pit.rotation.y=t;pit.scale.setScalar(1);pit.scale.set(.8,1.25,.8);
  for(let i=0;i<n;i++){const[a,r,p]=P[i],v=s>1.8?1:0,u=(t*1.4+p)%1;i%2?bits.put(i,Math.cos(a-t*7)*r,2.7+Math.sin(a-t*7)*r,.3,v):bits.put(i,Math.cos(a)*.5,mix(1.1,.5,u),.4+Math.sin(a)*.4,v)}bits.done();const hh=sm(s,1.9,d-.3);heap.scale.set(1.25*hh+.001,.75*hh+.001,.8*hh+.001)})}
// 6 malaxer
{const g=st[5];const s2=steel.clone();s2.side=T.DoubleSide;const tr=add(g,cyl(1.5,1.5,5,64,true,Math.PI/2,Math.PI),s2,0,2.1,0);tr.rotation.set(0,0,Math.PI/2);tr.rotation.set(Math.PI/2,0,Math.PI/2,'YXZ');
 tr.geometry=new T.CylinderGeometry(1.5,1.5,5,64,1,true,0,Math.PI);tr.geometry.rotateZ(Math.PI/2);tr.rotation.set(0,0,0);tr.geometry.computeBoundingBox();if(tr.geometry.boundingBox.max.y>.5)tr.geometry.rotateX(Math.PI);tr.geometry.computeBoundingBox();const bb=tr.geometry.boundingBox;if(bb.max.z-bb.min.z<2)tr.geometry.rotateX(Math.PI/2);tr.geometry.computeBoundingBox();if(tr.geometry.boundingBox.max.y>.5)tr.geometry.rotateX(Math.PI);
 const pa=add(g,box(4.8,.7,2.5,.25),paste,0,1.6,0);for(const x of[-2.55,2.55]){add(g,box(.16,2.6,3.2,.08),dark,x,1.35,0)}
 const sp=grp(g,0,2.05,0);add(sp,cyl(.13,.13,5.3,20),brass).rotation.z=Math.PI/2;const pts=[];for(let i=0;i<=160;i++){const a=i/160*Math.PI*6;pts.push(new T.Vector3(-2.2+i/160*4.4,Math.cos(a)*1.12,Math.sin(a)*1.12))}const rib=add(sp,new T.TubeGeometry(new T.CatmullRomCurve3(pts),260,.12,10),steel);for(let i=0;i<7;i++){const a=i/6*Math.PI*6,q=add(sp,cyl(.06,.06,1.12,10),steel,-2.2+i/6*4.4,Math.cos(a)*.56,Math.sin(a)*.56);q.rotation.x=a}
 const lens=grp(g,0,4.75,1.2);const disc=add(lens,new T.CircleGeometry(1.35,64),M('#8a8638',.7),0,0,0);add(lens,new T.TorusGeometry(1.38,.11,20,80),brass);const n=70,dr=inst(lens,sph(.13,20),oil.clone(),n),P=[...Array(n)].map((_,i)=>{const a=i*2.4,r=1.18*Math.sqrt((i+.5)/n);const c=[[-.45,.35],[.5,.1],[-.1,-.55]][i%3];return[Math.cos(a)*r,Math.sin(a)*r,c[0],c[1],rnd()]});const big=[[-.45,.35],[.5,.1],[-.1,-.55]].map(c=>add(lens,sph(1),oil,c[0],c[1],.1));
 const L=label(g,2.7,.66,0,2.75,1.95,{bg:'#2c3119',fg:'#f6d77a',k:.6});
 up.push((t,s,d)=>{sp.rotation.x=t*1.3;lens.scale.setScalar(Math.max(.001,pop((s-.5)/.6)));for(let i=0;i<n;i++){const[x,y,a,b,r]=P[i],k=sm(s,1.6+r*1.6,2.8+r*2);dr.put(i,mix(x,a,k)+Math.sin(t*2+r*9)*.02,mix(y,b,k),.1,(.55+r*.5)*(1-k*.6))}dr.done();big.forEach((b,i)=>{const k=.05+.38*sm(s,1.9,4.9-i*.2);b.scale.set(k*(1+.04*Math.sin(t*4+i)),k,k*.6)});
  L.set(Math.round(mix(0,30,sm(s,.2,2)))+(s>2.3?Math.round(30*sm(s,2.3,4)):0)+' دقيقة')})}
// 7 temperature
{const g=st[6];const p=add(g,cyl(.75,.75,7,48),steel,0,1.9,0);p.rotation.z=Math.PI/2;for(const x of[-2.2,2.2]){add(g,cyl(1,1,.25,48),brass,x,1.9,0).rotation.z=Math.PI/2;add(g,box(.4,1.2,1),dark,x,.7,0)}add(g,cyl(.22,.22,1.1,24),brass,0,2.9,0);
 const ga=grp(g,0,4.5,.3);const ring=add(ga,new T.TorusGeometry(1.7,.2,24,90),steel);const face=add(ga,cyl(1.66,1.66,.14,80),cream,0,0,-.05);face.rotation.x=Math.PI/2;const tk=[],A=v=>Math.PI*1.25-v/50*Math.PI*1.5;
 for(let v=0;v<=50;v+=2.5){const a=A(v),big=v%10===0;const m=add(ga,box(big?.3:.16,big?.06:.035,.04,.01),v>27?M('#b5452c',.5):olive,Math.cos(a)*1.38,Math.sin(a)*1.38,.06);m.rotation.z=a;tk.push(m);if(big){const l=label(ga,.5,.34,Math.cos(a)*1.02,Math.sin(a)*1.02,.07,{k:.85});l.set(''+v);tk.push(l)}}
 const arc=add(ga,new T.TorusGeometry(1.56,.05,10,60,Math.PI*1.5*27/50),M('#6f8f2c',.4),0,0,.06);arc.rotation.z=A(27);const nd=grp(ga,0,0,.13);add(nd,box(1.35,.09,.05,.02),M('#b5452c',.4),.5,0,0);add(ga,cyl(.17,.17,.2,30),brass,0,0,.15).rotation.x=Math.PI/2;const L=label(ga,.85,.5,0,-.88,.09,{k:.8});
 up.push((t,s,d)=>{ga.position.y=4.5+(1-sm(s,-.5,.5))*3;ring.rotation.z=(1-sm(s,0,1))*3;tk.forEach((m,i)=>m.scale.setScalar(Math.max(.001,pop((s-.5-i*.025)/.3))));const k=sm(s,1.3,3.6),v=27*k+(s>3.4?Math.sin((s-3.4)*11)*.7*Math.exp(-(s-3.4)*2.2):0);nd.rotation.z=A(v);nd.scale.setScalar(Math.max(.001,pop((s-.9)/.4)));L.set(Math.round(27*k)+'°');arc.scale.setScalar(Math.max(.001,sm(s,3.2,3.8)))})}
// 8 centrifuge
{const g=st[7];add(g,cyl(1.5,2,.9,64),dark,0,.6,0);const c=grp(g,0,3,0);const a0=Math.PI*.28,al=Math.PI*1.44;const ds=T.DoubleSide;const mm=(col,o={})=>new T.MeshPhysicalMaterial({color:col,roughness:.3,clearcoat:.6,side:ds,...o});
 const pie=(r0,r1,h,m)=>{const sh=new T.Shape();sh.absarc(0,0,r1,a0,a0+al,false);sh.absarc(0,0,r0,a0+al,a0,true);const q=new T.ExtrudeGeometry(sh,{depth:h,bevelEnabled:false,curveSegments:60});q.rotateX(-Math.PI/2);q.translate(0,-h/2,0);q.rotateY(Math.PI);return add(c,q,m)};
 // opening faces camera (+z)
 const pc=new T.Color('#77752f'),cOil=new T.Color('#e8ad15'),cW=new T.Color('#78bfd2'),cP=new T.Color('#5a4a26');const m1=mm('#77752f'),m2=mm('#77752f'),m3=mm('#77752f');const l1=pie(.25,.85,2.9,m1),l2=pie(.85,1.35,2.75,m2),l3=pie(1.35,1.95,2.6,m3);[l1,l2,l3].forEach(l=>l.rotation.y=Math.PI/2);
 add(c,cyl(2.12,2.12,3.3,72,true),glass,0,0,0,false);for(const y of[-1.65,1.65])add(c,new T.TorusGeometry(2.12,.1,16,80),steel,0,y,0).rotation.x=Math.PI/2;const ax=grp(c);add(ax,cyl(.18,.18,4.2,24),brass);const bolts=grp(c);for(let i=0;i<12;i++){const a=i/12*6.283;add(bolts,sph(.1,14),brass,Math.cos(a)*2.12,1.78,Math.sin(a)*2.12);add(bolts,sph(.1,14),brass,Math.cos(a)*2.12,-1.78,Math.sin(a)*2.12)}
 const Ls=[['زيت','#e8ad15','#2c3119'],['ماء','#78bfd2','#173a44'],['تفل','#5a4a26','#fff']].map(([w,b,f],i)=>{const l=label(g,1.05,.5,-1.25+i*1.25,5.45,1.2,{bg:b,fg:f,k:.66});l.set(w);return l});const L=label(g,2.9,.62,0,.95,2.15,{bg:'#f7f0dc',k:.56});
 up.push((t,s,d)=>{bolts.rotation.y=Math.pow(Math.max(0,s),2)*1.6;ax.rotation.y=bolts.rotation.y;const k=sm(s,2.6,4.6);m1.color.lerpColors(pc,cOil,k);m2.color.lerpColors(pc,cW,k);m3.color.lerpColors(pc,cP,k);l1.scale.y=1+.06*k;l3.scale.y=1-.05*k;c.position.x=Math.sin(t*50)*.008*sm(s,.5,2);Ls.forEach((l,i)=>l.scale.setScalar(Math.max(.001,pop((s-3.8-i*.35)/.4))));L.set(Math.round(3000*sm(s,.2,3.2)/10)*10+' دورة/دقيقة')})}
// 9 lab
{const g=st[8];add(g,box(4.6,.3,2.4),wood,0,1.1,0);for(const x of[-1.9,1.9])add(g,box(.25,1,2),wood,x,.55,0);
 const tb=grp(g,-.95,1.3,.2);add(tb,lathe([[0,0],[.35,.06],[.5,.3],[.52,.6],[.52,3.6],[.6,3.66]]),glass,0,.05,0,false);const of=add(tb,lathe([[0,.02],[.32,.08],[.45,.3],[.46,.6],[.46,2.7],[0,2.7]]),oil,0,.05,0);const dp=add(tb,sph(.13),oil,0,4,0);add(g,box(.12,3.2,.12),steel,-1.75,2.8,-.2);add(g,box(1,.12,.12),steel,-1.35,3.6,-.2);add(tb,new T.TorusGeometry(.56,.06,12,40),steel,0,2.3,0).rotation.x=Math.PI/2;
 const me=grp(g,1.05,1.3,.2);add(me,box(1,4.1,.35,.15),cream,0,2.05,0);add(me,box(.34,3.3,.1,.05),dark,-.15,1.95,.17);const bar=add(me,box(.24,1,.1,.04),oil,-.15,.4,.23);const th=add(me,box(.62,.07,.12,.02),M('#b5452c',.4),-.1,2.95,.26);for(let i=0;i<=10;i++)add(me,box(.14,.03,.04,.01),olive,.24,.4+i*.32,.2);
 const L=label(g,2,.72,1.05,6.0,.4,{bg:'#2c3119',fg:'#f6d77a',k:.66}),L2=label(g,2,.42,1.05,5.42+.05,.42,{k:.8});L2.set('الحد الأعلى للحموضة');
 up.push((t,s,d)=>{const f=sm(s,.2,2);of.scale.set(1,Math.max(.001,f),1);const u=(s*1.8)%1;dp.position.y=mix(4.4,2.7*f,u*u);dp.visible=s>0&&s<2;const h=2.55*sm(s,2,4.3);bar.scale.y=Math.max(.001,h);bar.position.y=.4+h/2;th.scale.setScalar(Math.max(.001,pop((s-1.6)/.4)));L.set((.8*sm(s,2,4.3)).toFixed(1)+'%');L.scale.setScalar(Math.max(.001,pop((s-1.8)/.4)));L2.scale.setScalar(Math.max(.001,pop((s-3.6)/.4)))})}
// 10 bottle
{const g=st[9];add(g,cyl(2.9,2.9,.3,80),wood,0,1.3,0);add(g,cyl(.4,.8,1.1,40),wood,0,.65,0);const b=grp(g,-.55,1.45,0);const prof=[[0,0],[.72,0],[.8,.08],[.8,2.1],[.7,2.45],[.32,2.95],[.27,3.1],[.27,3.75],[.33,3.78]];
 const dg=new T.MeshPhysicalMaterial({color:'#2f4a1e',roughness:.06,transparent:true,opacity:.52,clearcoat:1,side:T.DoubleSide,depthWrite:false});const bt=add(b,lathe(prof),dg);bt.castShadow=true;const of=add(b,lathe([[0,.05],[.68,.05],[.74,.12],[.74,2.05],[.66,2.4],[0,2.4]]),oil);const cap=add(b,cyl(.33,.33,.5,40),brass,0,3.9,0);const nz=grp(b,0,5.1,0);add(nz,cyl(.24,.12,.9,30),steel);const jet=add(b,cyl(.06,.06,1,16),oil,0,3,0);
 const lb=add(b,new T.CylinderGeometry(.815,.815,1.1,48,1,true,-.75,1.5),cream,0,1.15,0);const L=label(b,.9,.62,0,1.15,.825,{k:.62});L.set('زيت زيتون');
 const br=grp(g,1.35,1.5,.75);const crust=add(br,box(1.5,.26,1.15,.13),M('#9a5d28',.9),0,.1,0);add(br,box(1.36,.27,1.01,.12),M('#e3bf82',.98),0,.125,0);for(let i=0;i<26;i++)add(br,sph(.025+.025*rnd(),8),M('#c99c5c',1),(rnd()-.5)*1.15,.255,(rnd()-.5)*.8);const drop=add(br,sph(.13),oil);const pud=add(br,sph(.42),oil,0,.27,0);const lv=inst(g,leafGeo,lMat(),14,lt);for(let i=0;i<14;i++)lv.put(i,1.1+Math.cos(i)*.9,1.52,-1+Math.sin(i*2)*.5,1.5,1.5,i,i*2);lv.done();const o=olives(g,9);for(let i=0;i<9;i++)o.put(i,.8+(i%3)*.42,1.62,-1.1+(i/3|0)*.36,1,1.5,0,i);o.done();
 up.push((t,s,d)=>{const f=sm(s,.3,2.5);of.scale.y=Math.max(.001,f);const on=s>.2&&s<2.5;jet.visible=on;const y0=2.4*f+.05,y1=4.7;jet.scale.y=y1-y0;jet.position.y=(y0+y1)/2;nz.position.y=5.1+sm(s,2.6,3.2)*5;nz.visible=s<3.2;cap.position.y=mix(7.5,3.8,sm(s,2.7,3.5));cap.rotation.y=s*6*(s<3.8?1:0);cap.visible=s>2.6;const k=cl((s-3.6)/.55);drop.position.y=mix(2.4,.3,k*k);drop.visible=s>3.3&&k<1;const p=sm(s,4.1,4.9);pud.scale.set(p*1.15+.001,.07*p+.001,p*.7+.001)})}
// camera keys relative to the station: [pos,look] start, end
const K=[
 [[[2.4,6.6,12.5],[0,2.1,0]],[[-1.2,4.4,11.4],[0,2,0]]],
 [[[-2.5,5.6,14.5],[0,3.7,0]],[[2.6,2.6,13],[.2,2.4,0]]],
 [[[-2.6,3.4,12.6],[0,3,0]],[[2,4,12.4],[0,3.1,0]]],
 [[[-3.4,5.2,11.4],[0,2.3,0]],[[2.2,3.2,11.2],[0,2.4,0]]],
 [[[-2,4.4,12],[0,2.9,0]],[[1.5,2.6,11.6],[0,2.7,0]]],
 [[[.8,4.6,12],[0,3.8,0]],[[-1.4,6.4,13.4],[0,3.3,0]]],
 [[[-3.4,3.8,12.4],[0,3.4,0]],[[1.2,4.5,10.6],[0,3.9,0]]],
 [[[-4.4,5.6,12.6],[0,3,0]],[[3.4,6.6,12.4],[0,3.1,0]]],
 [[[-3,3.6,13.2],[.1,3.6,0]],[[1.4,4.2,11.8],[.1,3.7,0]]],
 [[[-2.4,4.8,12.6],[.2,3.1,0]],[[1.6,4,11],[.3,2.9,0]]]];
for(const k of K)for(const q of k)q[1][1]-=.75;K[1].forEach(q=>q[1][1]+=.25);K[7].forEach(q=>q[1][1]-=.35);K[8].forEach(q=>q[1][1]+=.75);K[4].forEach(q=>q[1][1]+=.3);
const v=(a,i)=>new T.Vector3(a[0]+X(i),a[1],a[2]);const TR=.55;
function camera(t){let i=scenes.findIndex(s=>t<s.t0+s.dur);if(i<0)i=9;const s=scenes[i],a=s.t0+(i?TR:0),last=i===9,b=last?s.t0+5:s.t0+s.dur-TR;let P,L;
 const at=(j,k)=>[v(K[j][0][0],j).lerp(v(K[j][1][0],j),k),v(K[j][0][1],j).lerp(v(K[j][1][1],j),k)];
 const tr=(j,k)=>{const A=at(j,1),B=at(j+1,0),e=sm(k);const p=A[0].lerp(B[0],e);p.y+=Math.sin(e*Math.PI)*.5;p.z+=Math.sin(e*Math.PI)*1.2;return[p,A[1].lerp(B[1],e)]};
 if(i&&t<a)[P,L]=tr(i-1,(t-s.t0+TR)/(2*TR));else if(!last&&t>b)[P,L]=tr(i,(t-b)/(2*TR));else{const x=cl((t-a)/(b-a));[P,L]=at(i,x*x*(3-2*x));if(last&&t>b){const e=sm(t,b,s.t0+s.dur-.3);P.lerp(new T.Vector3(X(9)+24,9.5,9.5),e);L.lerp(new T.Vector3(X(9)-13.5,.6,0),e);S.fog.near=mix(26,45,e);S.fog.far=mix(75,170,e)}else{S.fog.near=26;S.fog.far=75}}
 cam.position.copy(P);cam.lookAt(L);sun.target.position.set(L.x,0,0);sun.position.set(L.x-7,17,11);const wide=last?sm(t,b,s.t0+s.dur-.3):0;const w=mix(15,42,wide);Object.assign(sun.shadow.camera,{left:-w,right:w,top:w,bottom:-w});sun.shadow.camera.updateProjectionMatrix();return i}
const E1=document.getElementById('step'),E2=document.getElementById('cap');
window.renderAt=t=>{const i=camera(t);up.forEach((f,j)=>{f(t,t-scenes[j].t0,scenes[j].dur);st[j].visible=i===9||Math.abs(j-i)<2});const s=scenes[i],l=t-s.t0;E1.textContent=s.step;E2.textContent=s.text;const o=Math.min(sm(l,.05,.4),i===9?1:1-sm(l,s.dur-.3,s.dur));E1.style.opacity=E2.style.opacity=i===0?Math.min(1,1-sm(l,s.dur-.3,s.dur)):o;E1.style.transform=`translateX(${(1-o)*4}vw)`;R.render(S,cam)};
window.renderAt(0);window.ready=true;
