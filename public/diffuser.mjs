// Original lathed studio model. Each quad has XYZ vertices; the camera projects
// and depth-sorts the visible faces. Runs without a GPU context or a model CDN.
const tau=2*Math.PI;
function turn(profile,material,n=64){
 const rings=profile.map(([r,y])=>Array.from({length:n},(_,i)=>[r*Math.cos(tau*i/n),y,r*Math.sin(tau*i/n)]));
 const faces=[];
 for(let j=1;j<rings.length;j++)for(let i=0;i<n;i++){
  const k=(i+1)%n, p=[rings[j-1][i],rings[j][i],rings[j][k],rings[j-1][k]];
  const angle=tau*(i+.5)/n,dr=profile[j][0]-profile[j-1][0],dy=profile[j][1]-profile[j-1][1],l=Math.hypot(dr,dy);
  faces.push({p,n:[dy*Math.cos(angle)/l,-dr/l,dy*Math.sin(angle)/l],material});
 }
 return faces;
}
const body=turn([[.47,-1],[.55,-.985],[.59,-.94],[.606,-.86],[.61,-.58],[.59,-.02],[.55,.18],[.50,.24],[.39,.265],[.32,.24]],0);
const trim=turn([[.606,-.84],[.609,-.83],[.609,-.811],[.606,-.805]],1);
const rim=turn([[.32,.24],[.305,.23],[.275,.195],[.26,.15]],2);
const well=turn([[.26,.15],[.24,.07],[.001,.055]],3);
const lens=turn([[.001,-.15],[.075,-.13],[.115,-.09],[.13,-.035],[.125,.015],[.095,.075],[.052,.137],[.001,.23]],2,40);
const vessel=[...body,...trim,...rim,...well];
const tones=[[43,43,43],[127,110,87],[226,148,65],[96,49,21]];
export function stageModel(host,count,reduced){
 const canvas=document.createElement('canvas'),cx=canvas.getContext('2d');if(!cx)return ()=>{};
 canvas.className='object-model';host.append(canvas);host.classList.add('model-ready');
 let frame=0,dead=false;
 // Independent compositor layers: no mesh sorting or canvas paint per falling frame.
 if(count&&!reduced()&&!document.hidden){
  let delay=140;
  for(let i=0;i<count;i++){
   const path=document.createElement('i'),drop=document.createElement('b'),ring=document.createElement('i');
   path.className='liquid-path';ring.className='liquid-ring';
   path.style.animationDelay=delay+'ms';drop.style.animationDelay=delay+'ms';
   ring.style.animationDelay=(delay+565)+'ms';path.append(drop);host.append(path,ring);
   for(const node of [path,ring])node.addEventListener('animationend',e=>{if(e.target===node)node.remove();});
   delay+=[485,665,425,570][i%4];
  }
 }
 function draw(ts){
  frame=0;if(dead||!canvas.isConnected)return;
  const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;
  const dpr=Math.min(devicePixelRatio||1,3);if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);}
  cx.setTransform(dpr,0,0,dpr,0,0);cx.clearRect(0,0,w,h);
  const stop=reduced()||document.hidden;
  const phase=stop||count?0:Math.min(1,(window.scrollY||0)/96),az=.48+phase*.28,tilt=.25+.055*phase;
  const A=Math.cos(az),B=Math.sin(az),C=Math.cos(tilt),D=Math.sin(tilt),scale=h*.46;
  function camera([x,y,z]){const depth=z*A+x*B;return [x*A-z*B,y*C-depth*D,y*D+depth*C];}
  function screen(p){const k=scale*5/(5-p[2]);return [w*.5+p[0]*k,h*.48-p[1]*k];}
  const batch=[];
  function add(mesh,yShift=0,s=1){
   for(const f of mesh){const n=camera(f.n),pts=f.p.map(([x,y,z])=>camera([x*s,y*s+yShift,z*s]));
    const mid=pts.reduce((a,p)=>a.map((v,i)=>v+p[i]/4),[0,0,0]);
    if(-n[0]*mid[0]-n[1]*mid[1]+n[2]*(5-mid[2])<=0)continue;
    const lam=Math.max(0,-n[0]*.63+n[1]*.64+n[2]*.43);
    const glint=Math.pow(Math.max(0,-n[0]*.42+n[1]*.4+n[2]*.81),f.material===2?21:8);
    const edge=Math.pow(1-Math.max(0,n[2]),3);
    const color=tones[f.material].map((v,i)=>Math.min(255,Math.round(v*(.54+.88*lam)+(f.material===2?95:30)*glint+edge*(i===0?28:20))));
    batch.push([mid[2],pts.map(screen),'rgb('+color.join(',')+')']);
   }
  }
  add(vessel);
  if(!count&&host.closest('.step-0'))add(lens,.70,.70);
  const shadow=cx.createRadialGradient(w/2,h*.95,1,w/2,h*.95,scale*.93);shadow.addColorStop(0,'rgba(49,31,16,.33)');shadow.addColorStop(1,'rgba(49,31,16,0)');
  cx.save();cx.translate(0,h*.95);cx.scale(1,.11);cx.translate(0,-h*.95);cx.fillStyle=shadow;cx.fillRect(0,h*.95-scale,w,scale*2);cx.restore();
  batch.sort((a,b)=>a[0]-b[0]);cx.lineJoin='round';cx.lineWidth=.55;
  for(const [,pts,color]of batch){cx.beginPath();cx.moveTo(...pts[0]);for(let i=1;i<4;i++)cx.lineTo(...pts[i]);cx.closePath();cx.fillStyle=cx.strokeStyle=color;cx.fill();cx.stroke();}

 }
 function schedule(){if(!dead&&!frame)frame=requestAnimationFrame(draw);}
 const ro=new ResizeObserver(schedule);ro.observe(host);if(host.closest('.step-0'))window.addEventListener('scroll',schedule,{passive:true});const mq=matchMedia('(prefers-reduced-motion: reduce)');mq.addEventListener('change',schedule);document.addEventListener('visibilitychange',schedule);schedule();
 return ()=>{dead=true;cancelAnimationFrame(frame);ro.disconnect();window.removeEventListener('scroll',schedule);mq.removeEventListener('change',schedule);document.removeEventListener('visibilitychange',schedule);};
}
