import { PLATFORMS, PX_PER_M, SURFACE_Y, WORLD_W, WORLD_H } from '../../../data/reef.ts';
import { glow } from './reef-view.ts';

type Point={x:number;y:number};
type Surface=CanvasRenderingContext2D;
import { AIR, BONUS, SITES } from '../model/expedition.ts';

function star(ctx:Surface,x:number,y:number,r:number,ink:string) {
  ctx.fillStyle=ink;
  ctx.beginPath();
  for(let i=0;i<8;i++) {
    const angle=i*Math.PI/4, length=i%2?r*.34:r;
    ctx.lineTo(x+Math.cos(angle)*length,y+Math.sin(angle)*length);
  }
  ctx.closePath();
  ctx.fill();
}

export function drawSignals(ctx:Surface,found:ReadonlySet<number>,t:number,camera:Point) {
  ctx.save();
  SITES.forEach((p,i)=>{
    if(found.has(i) || Math.abs(p.x-camera.x-640)>765 || Math.abs(p.y-camera.y-360)>480) return;
    const y=p.y+Math.sin(t*1.8+i)*6;
    glow(ctx,p.x,y,86,'#65fff3b0');
    star(ctx,p.x,y,17,'#087194');
    star(ctx,p.x,y,14,'#f2ffff');
    star(ctx,p.x-14,y-10,4+Math.sin(t*3)*2,'#fff9bb');
    for(let k=0;k<7;k++) {
      const u=(t*.34+k/7)%1;
      ctx.fillStyle='#ccfff4';
      ctx.globalAlpha=1-u;
      ctx.fillRect(p.x+Math.sin(k*7+u*8)*22,y-78*u,3,3);
    }
    ctx.globalAlpha=1;
  });
  ctx.restore();
}

export function drawChart(ctx:Surface,found:ReadonlySet<number>,player:Point,open:boolean) {
  ctx.save();
  ctx.textAlign='left';
  ctx.textBaseline='middle';
  ctx.font='bold 16px sans-serif';
  if(!open) {
    ctx.translate(765,0);
    ctx.fillStyle='#06243cce';
    ctx.beginPath(); ctx.roundRect(18,16,170,38,8); ctx.fill();
    ctx.fillStyle='#a8fff3'; ctx.fillText('按住 M 看海图',30,36);
    star(ctx,145,35,8,'#c2fff2');
    ctx.fillStyle='#ffffff'; ctx.fillText(found.size+'/'+SITES.length,157,36);
    ctx.restore();
    return;
  }
  ctx.fillStyle='#02112288'; ctx.fillRect(0,0,1280,720);
  ctx.fillStyle='#061e35f7'; ctx.strokeStyle='#74c6d6'; ctx.lineWidth=1.5;
  ctx.beginPath(); ctx.roundRect(154,76,966,478,17); ctx.fill(); ctx.stroke();
  ctx.fillStyle='#f1fffc'; ctx.font='bold 23px sans-serif'; ctx.fillText('潜水海图',182,113);
  ctx.font='16px sans-serif'; ctx.fillStyle='#98cfde'; ctx.fillText('松开 M 继续潜水',965,113);
  // 直接投影物理矩形，保持世界宽高比，让窄井、折返和断崖的实际开口可读。
  const left=182, top=144, scale=608/WORLD_W, height=WORLD_H*scale;
  ctx.save(); ctx.translate(left,top);
  const sea=ctx.createLinearGradient(0,0,0,height);
  sea.addColorStop(0,'#258faf'); sea.addColorStop(.5,'#105481'); sea.addColorStop(1,'#131f4e');
  ctx.fillStyle=sea; ctx.fillRect(0,0,608,height);
  ctx.fillStyle='#c5ffff'; ctx.fillRect(0,SURFACE_Y*scale,608,1);
  for(const p of PLATFORMS) {
    const x=(p.cx-p.w/2)*scale,y=p.ty*scale,w=p.w*scale;
    ctx.fillStyle='#051b34'; ctx.fillRect(x,y,w,p.depth*scale);
    ctx.fillStyle='#6daad2'; ctx.fillRect(x,y,w,2);
  }
  SITES.forEach((p,i)=>{
    const x=p.x*scale,y=p.y*scale;
    star(ctx,x,y,10,found.has(i)?'#77e5b6':'#ffffff');
    ctx.fillStyle='#ffffff'; ctx.font='bold 13px sans-serif'; ctx.fillText('ABCD'[i],x+9,y-4);
  });
  const x=player.x*scale,y=player.y*scale;
  ctx.strokeStyle='#ffdb68'; ctx.lineWidth=2;
  ctx.beginPath();ctx.arc(x,y,10,0,Math.PI*2);ctx.stroke();
  ctx.fillStyle='#ffdb68';ctx.beginPath();ctx.arc(x,y,5,0,Math.PI*2);ctx.fill();
  ctx.restore();
  ctx.fillStyle='#ffdb68'; ctx.font='bold 17px sans-serif';
  ctx.fillText('●  当前位置   '+Math.round((player.y-SURFACE_Y)/PX_PER_M)+' 米',821,163);
  ctx.fillStyle='#defaff';ctx.fillText('本次探索    '+found.size+' / '+SITES.length,821,214);
  SITES.forEach((p,i)=>{
    const y=255+i*38;
    ctx.fillStyle=found.has(i)?'#7eebbd':'#fff';
    ctx.fillText('ABCD'[i]+'    '+p.name,821,y);
    ctx.fillText(found.has(i)?'已发现':Math.round((p.y-SURFACE_Y)/PX_PER_M)+' 米',1012,y);
  });
  ctx.fillStyle='#b0e1e9';ctx.font='16px sans-serif';
  ctx.fillText('靠近星光，每处补氧最多 '+AIR+' 点。',821,434);
  ctx.fillText('一次潜水找齐四处，获得',821,467);
  ctx.fillStyle='#ffdb68';ctx.font='bold 21px sans-serif';
  ctx.fillText(BONUS+' 円'+(found.size===SITES.length?'   已计入本次收入':''),821,501);
  ctx.restore();
}
