import { FLOOR_H, PLATFORMS, SURFACE_Y, WORLD_H, type Platform } from '../../../data/reef.ts';
import type { ModelFramePort } from '../../../support/ports';

type Camera = { x: number; y: number };
type Surface = CanvasRenderingContext2D;
const W = 1280, H = 720;
const noise = (i: number) => .5 + .5 * Math.sin(i*71.7+Math.cos(i*45.45)*8);
const unit = (n:number) => Math.max(0,Math.min(1,n));

// 光谱以世界坐标采样。角色在同一视野内上下游动时，水面亮度不会跟着改变。
const water = [
  [140, 106, 235, 234], [305, 24, 192, 225], [630, 4, 131, 198],
  [1150, 6, 97, 173], [1820, 10, 68, 133], [2450, 18, 48, 106],
  [3220, 25, 28, 83], [3950, 15, 21, 60], [4800, 4, 14, 38],
];
function colour(y:number) {
  let i=1;
  while (i<water.length-1 && y>water[i][0]) i++;
  const a=water[i-1], b=water[i], f=unit((y-a[0])/(b[0]-a[0]));
  return 'rgb('+[1,2,3].map(c=>Math.round(a[c]+(b[c]-a[c])*f)).join(',')+')';
}

export function glow(ctx:Surface,x:number,y:number,r:number,color:string) {
  const g=ctx.createRadialGradient(x,y,0,x,y,r);
  g.addColorStop(0,color);
  g.addColorStop(1,color.slice(0,7)+'00');
  ctx.fillStyle=g;
  ctx.fillRect(x-r,y-r,r*2,r*2);
}

// 从同一个静态模型投影派生水雾渐隐。模型缓存淘汰后，这里的弱引用也同时失效。
const mist = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();
function misted(source:HTMLCanvasElement) {
  const hit=mist.get(source);
  if (hit) return hit;
  const cv=document.createElement('canvas');
  cv.width=source.width; cv.height=source.height;
  const c=cv.getContext('2d')!;
  c.drawImage(source,0,0);
  const fade=c.createLinearGradient(0,0,0,cv.height);
  fade.addColorStop(0,'#fff'); fade.addColorStop(.42,'#fff');
  fade.addColorStop(.78,'#ffffff92'); fade.addColorStop(1,'#ffffff00');
  c.globalCompositeOperation='destination-in';
  c.fillStyle=fade;
  c.fillRect(0,0,cv.width,cv.height);
  mist.set(source,cv);
  return cv;
}

// 远处的礁山从海床连续向上生长。中景依附在可游地形后侧，水道的开口能看到更远的一层。
function ridges(ctx:Surface,model:ModelFramePort,camera:Camera,deep:number) {
  ctx.save();
  ctx.imageSmoothingEnabled=false;
  function draw(id:number,x:number,y:number,w:number,h:number,flip:boolean,alpha:number) {
    if(x+w<0 || x>W || y>H || y+h<0) return;
    const frame=model.modelFrame('scene:reef_ridge_'+id,960,540,0);
    if (!frame) return;
    ctx.globalAlpha=alpha;
    if (flip) { ctx.save(); ctx.translate(Math.round(2*x+w),0); ctx.scale(-1,1); }
    ctx.drawImage(misted(frame),Math.round(x),Math.round(y),Math.round(w),Math.round(h));
    if (flip) ctx.restore();
  }
  const ox=camera.x*.32, oy=camera.y*.36;
  for (let row=0;row<6;row++) {
    for(let col=-1;col<7;col++) {
      const i=row*13+col;
      draw((i+3)%3,col*685-ox,240+row*418+noise(i)*160-oy,830,650,i%2===0,.235-.12*deep);
    }
  }
  for (const [i,p] of PLATFORMS.entries()) {
    if (p.kind==='ledge' || p.w<340 || (i%3===2 && p.ty>1100)) continue;
    const w=1.35*p.w+172, h=490+Math.min(p.depth*.8,325);
    const x=(p.cx-camera.x-640)*.77+640-w*.5+(noise(i+67)-.5)*300;
    const y=(p.ty-camera.y-360)*.78+360-125-noise(i+12)*135;
    draw((i*7+2)%3,x,y,w,h,p.cx>3840 ? i%3!==0 : i%3===0,.64-.26*deep);
  }
  ctx.restore();
}

function sunbeams(ctx:Surface,camera:Camera,t:number,amount:number) {
  if(amount<=0) return;
  const sea=Math.max(SURFACE_Y-camera.y,0);
  ctx.save();
  ctx.globalCompositeOperation='screen';
  ctx.globalAlpha=amount;
  // 透过相邻浪谷的光束具有相近方向，边缘随波面散开。横向渐变保留柔和半影。
  const offset=camera.x*.22+camera.y*.18;
  const step=690;
  for(let band=Math.floor(offset/step)-1;band<=Math.floor(offset/step)+3;band++) {
    const base=band*step+75-offset+Math.sin(band*1.7+t*.24)*42;
    const slope=-.28+.05*Math.sin(t*.3+band);
    glow(ctx,base,sea-40,396,'#b9fffa71');
    ctx.save();
    ctx.translate(base,sea);
    ctx.transform(1,0,slope,1,0,0);
    for (let j=0;j<9;j++) {
      const k=band*17+j;
      const w=j===0? 198 : 9+noise(k+18)*52;
      const x=j===0? 0 : (noise(k)-.5)*382+Math.sin(t*.45+k)*16;
      const lit=ctx.createLinearGradient(x-w,0,x+w,0);
      lit.addColorStop(0,'#a8eaff00');
      lit.addColorStop(.38,j===0?'#bff8fd24':'#bffaff13');
      lit.addColorStop(.56,j===0?'#b4ffff38':'#cffdff38');
      lit.addColorStop(1,'#84f2ff00');
      ctx.fillStyle=lit;
      ctx.fillRect(x-w,0,w*2,H);
    }
    ctx.restore();
  }
  if (camera.y<390) {
    const light=ctx.createLinearGradient(0,sea,0,sea+153);
    light.addColorStop(0,'#eaffffc9'); light.addColorStop(.14,'#6bfff772'); light.addColorStop(1,'#64ddff00');
    ctx.globalAlpha=unit(1-(camera.y-SURFACE_Y)/250);
    ctx.fillStyle=light; ctx.fillRect(0,sea,W,155);
    for(let i=0;i<160;i++) {
      const x=((noise(i)*1650-camera.x*.44+t*9)%1650+1650)%1650-110;
      const y=SURFACE_Y-camera.y+Math.pow(noise(i+203),3)*68;
      ctx.fillStyle=i%4?'#cdffff67':'#ffffffa3';
      ctx.fillRect(x,y,5+noise(i+23)*65*(.78+.22*Math.sin(i+t*1.7)),1+noise(i)*3);
    }
  }
  ctx.restore();
}

export function drawWater(ctx:Surface,model:ModelFramePort,camera:Camera,t:number) {
  const grad=ctx.createLinearGradient(0,0,0,H);
  for (let i=0;i<=8;i++) grad.addColorStop(i/8,colour(camera.y+H*i/8));
  ctx.fillStyle=grad;
  ctx.fillRect(0,0,W,H);
  const deep=unit((camera.y-1200)/2300);
  if (deep>0) {
    ctx.save();
    ctx.globalAlpha=deep;
    glow(ctx,550+Math.sin(camera.x/420)*460,160,705,'#185ebbb3');
    glow(ctx,655+Math.cos(camera.y/400)*620,580,490,'#71359d73');
    ctx.restore();
  }
  ridges(ctx,model,camera,deep);
  if (camera.y>WORLD_H-FLOOR_H-H-540 && Math.abs(camera.x+640-4070)<1360) {
    const x=640+(4070-camera.x-640)*.8, y=WORLD_H-FLOOR_H-camera.y;
    const cave=model.modelFrame('scene:reef_grotto',960,540,0);
    glow(ctx,x,y-97,456,'#0a90b3ca');
    if (cave) ctx.drawImage(cave,x-480,y-540,960,540);
    ctx.save();
    ctx.globalCompositeOperation='screen';
    for(const side of [-1,1]) {
      glow(ctx,x+side*224,y-31,175,'#37d2be6d');
      glow(ctx,x+side*195,y-374,127,'#6949f261');
    }
    glow(ctx,x,y-230,167,'#00f2f536');
    ctx.restore();
  }
  sunbeams(ctx,camera,t,Math.pow(unit(1-camera.y/2370),1.65));
  const bottom=WORLD_H-FLOOR_H-camera.y;
  if (bottom<H) {
    const floor=ctx.createLinearGradient(0,bottom,0,H);
    floor.addColorStop(0,'#5e9ba6'); floor.addColorStop(.16,'#264662'); floor.addColorStop(1,'#040f26');
    ctx.fillStyle=floor;
    for (let i=Math.floor(camera.x/7);i<(camera.x+W)/7;i++) {
      const y=bottom-Math.round(6*noise(i)+6*Math.sin(i*.2));
      ctx.fillRect(i*7-camera.x,y,7,H-y);
    }
  }
  ctx.save();
  ctx.globalCompositeOperation='screen';
  for(let i=0;i<140;i++) {
    const x=((noise(i+145)*1540+Math.sin(t*.25+i)*18-camera.x*.68)%1540+1540)%1540-80;
    const y=((noise(i)*900-t*(3+noise(5*i)*9)-camera.y*.65)%900+900)%900-70;
    const l=1+noise(i+42)*2;
    ctx.globalAlpha=.15+noise(i*7)*.36+.14*Math.sin(t*1.2+i);
    if(deep>.2 && i%5===0) glow(ctx,x,y,13,'#5af6ff9c');
    ctx.fillStyle=deep>.2?'#8afdfa':'#ebfffa';
    ctx.fillRect(x,y,l,l);
  }
  ctx.restore();
}

function shadow(ctx:Surface,p:Platform) {
  const left=p.cx-p.w/2, base=p.ty+p.depth;
  const g=ctx.createLinearGradient(0,p.ty,0,base+195);
  g.addColorStop(0,'#07294a0a'); g.addColorStop(.62,'#04194369'); g.addColorStop(1,'#08113300');
  ctx.fillStyle=g;
  ctx.beginPath();
  ctx.moveTo(left,p.ty); ctx.lineTo(left+p.w,p.ty);
  ctx.lineTo(left+p.w-80,base+200); ctx.lineTo(left-155,base+200);
  ctx.fill();
}

// 在岩壁侧缘绘制层叠的薄片珊瑚。下面的暗色裙边和上部亮缘共享同一个投影。
function plates(ctx:Surface,model:ModelFramePort,p:Platform,i:number,t:number) {
  if (p.depth<210) return;
  const sign=i%3===0?1:-1;
  const x=p.cx+sign*(p.w*.5-Math.max(34,p.w*.078));
  const y=p.ty+Math.min(160,p.depth*.36);
  const night=p.ty>2350;
  const frame=model.modelFrame('scene:reef_plates_'+(night?2:Math.floor(i/2)%2),152,100,0);
  if (!frame) return;
  if(night) glow(ctx,x,y+15,102+9*Math.sin(t+i),'#0cfff850');
  ctx.save();
  ctx.translate(x,y+15);
  if(sign<0) ctx.scale(-1,1);
  ctx.drawImage(frame,-54,-50,152,100);
  ctx.restore();
}

// 同一组折射纹在相邻的沙面和岩壁上连续移动。斜射光扫过岩层上沿后随深度衰减。
function caustics(ctx:Surface,p:Platform,t:number,focus:number) {
  const left=p.cx-p.w/2, h=Math.min(210,p.depth*.6);
  ctx.save();
  ctx.beginPath();
  ctx.rect(left+6,p.ty,p.w-12,h);
  ctx.clip();
  const beam=ctx.createLinearGradient(focus-128,p.ty,focus+132,p.ty+77);
  beam.addColorStop(0,'#72ffe900'); beam.addColorStop(.42,'#98fff74f');
  beam.addColorStop(.6,'#a8fff328'); beam.addColorStop(1,'#8cdcff00');
  ctx.fillStyle=beam; ctx.fillRect(left,p.ty,p.w,h);
  const lines=ctx.createLinearGradient(0,p.ty,0,p.ty+h);
  lines.addColorStop(0,'#ffffe767');lines.addColorStop(.31,'#b2fffa34');lines.addColorStop(1,'#9de6ff00');
  ctx.strokeStyle=lines;
  ctx.lineWidth=1.28;
  ctx.beginPath();
  // 相邻水纹共享交点，波峰移动时形成不断收放的亮斑。
  const iSeed=p.cx*.02;
  const node=(col:number,row:number)=>{
    const phase=col*5.4+row*3.1+iSeed;
    return [left+col*82+(row%2)*31+Math.sin(t*.62+phase)*23,
      p.ty+row*39+Math.sin(t*.75+phase*.61)*14];
  };
  for(let j=-1;j<6;j++) {
    for(let col=-1;col<=p.w/82;col++){
      const [x,y]=node(col,j);
      const [u,v]=node(col+1,j);
      const [a,b]=node(col,j+1);
      ctx.moveTo(u,v);
      ctx.quadraticCurveTo((u+x)/2,(y+v)/2+Math.cos(t*.7+col+j)*25,x,y);
      ctx.quadraticCurveTo((x+a)/2+Math.sin(t+col)*17,(y+b)*.5,a,b);
    }
  }
  ctx.stroke();
  ctx.restore();
}

export function drawReef(ctx:Surface,model:ModelFramePort,camera:Camera,t:number) {
  const visible=PLATFORMS.filter(p=>Math.abs(p.cx-camera.x-W/2)<W/2+p.w/2+175 &&
    p.ty<camera.y+H+130 && p.ty+p.depth+200>camera.y);
  for(const p of visible) shadow(ctx,p);
  // 相接的台阶共享深色岩芯。倒角留下的透明窄缝没有通路，不能从缝里透出远山。
  ctx.fillStyle='#122d48';
  for(const p of visible) for(const q of visible) {
    const edge=p.cx+p.w/2;
    if (edge!==q.cx-q.w/2) continue;
    const top=Math.max(p.ty,q.ty),bottom=Math.min(p.ty+p.depth,q.ty+q.depth);
    if (bottom-top>36) ctx.fillRect(edge-p.w*.12,top+3,(p.w+q.w)*.12,bottom-top-35);
  }
  for (const p of visible) {
    const i=PLATFORMS.indexOf(p), left=p.cx-p.w/2;
    const variant=p.kind==='ledge'?4:p.ty>2900?3:p.ty>1300?2:i%2;
    const frame=model.modelFrame('scene:reef_shelf_'+variant,640,360,0);
    const top=p.ty-7, h=p.depth+8;
    if (!frame) {
      ctx.fillStyle='#214259'; ctx.fillRect(left,p.ty,p.w,p.depth);
      ctx.fillStyle='#ebd6a7'; ctx.fillRect(left,p.ty,p.w,8);
      continue;
    }
    ctx.save();
    if ((i*7)%5<2) { ctx.translate(2*p.cx,0); ctx.scale(-1,1); }
    // 伸缩岩壁时保持砂盖的投影厚度。短桥和高柱的碰撞面都落在同一条亮边上。
    const cut=p.kind==='ledge'?78:42;
    const cap=p.kind==='ledge'?36:48;
    const slice=(sy:number,sh:number,y:number,height:number)=>{
      if (!model.drawPixelated?.(ctx,frame,0,sy,frame.width,sh,left,y,p.w,height))
        ctx.drawImage(frame,0,sy,frame.width,sh,left,y,p.w,height);
    };
    slice(0,cut,top,cap);
    slice(cut,frame.height-cut,top+cap,h-cap);
    ctx.restore();
    // 浅水的聚光纹随水面起伏移动，深水的发光生物提供局部照明。
    ctx.save();
    ctx.globalCompositeOperation='screen';
    if(p.ty<2150) {
      ctx.globalAlpha=unit(1-p.ty/2350);
      const focus=p.cx+Math.sin(t*.36+i)*p.w*.31;
      caustics(ctx,p,t,focus);
      glow(ctx,focus,p.ty,205,'#fff5c75e');
      for(let k=0;k<p.w/13;k++) {
        const a=k*7+i*31;
        const x=left+25+noise(a+12)*(p.w-80)+Math.sin(a+t*.61)*16;
        const y=p.ty+noise(a)*Math.min(30,h*.05)+Math.cos(t*1.2+x*.045)*3;
        ctx.fillStyle=k%4?'#ffffe287':'#cefffcac';
        ctx.fillRect(x,y,4+noise(a+32)*23,1+noise(k)*3);
      }
    } else {
      glow(ctx,p.cx+p.w*.27,p.ty-20,160,'#3948ff45');
      glow(ctx,p.cx-p.w*.31,p.ty-17,136,'#48f3ff42');
    }
    ctx.restore();
    plates(ctx,model,p,i,t);
  }
}
