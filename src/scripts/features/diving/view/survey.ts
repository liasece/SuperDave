import { STATIONS, FISHING_GROUNDS, goalLabel, surveyAt, surveyNames, voyageLeg } from '../../../data/voyages.ts';
import { fieldCount } from '../../../progression/voyage.ts';
import { PX_PER_M, SURFACE_Y, WORLD_W } from '../../../data/reef.ts';
import type { DrawingPorts, SceneView } from '../../../support/ports.ts';
import type { DivingSession } from '../model/session.ts';
import { SAMPLE_RADIUS, SAMPLE_TIME, SITES } from '../model/expedition.ts';

type Dive = SceneView<DivingSession>;
type Context = CanvasRenderingContext2D;

export function drawBuoy(ctx: Context, d: Dive, { actors }: Pick<DrawingPorts,'actors'>) {
  const leg = voyageLeg(d.save);
  const n = d.survey.stops;
  if (!leg || n >= leg.route.length) return;
  const p = STATIONS[leg.route[n]];
  if (Math.abs(p.x-d.camera.x-640)>780 || Math.abs(p.y-d.camera.y-360)>500) return;
  ctx.save();
  ctx.translate(p.x,p.y);
  ctx.fillStyle = '#ffdc6220';
  ctx.strokeStyle = '#fff1ab';
  ctx.lineWidth = 2;
  ctx.setLineDash([6,5]);
  ctx.beginPath(); ctx.arc(0,0,SAMPLE_RADIUS,0,Math.PI*2); ctx.fill(); ctx.stroke();
  ctx.setLineDash([]);
  if (d.survey.steady) {
    ctx.strokeStyle = '#74ffe0';
    ctx.lineWidth = 7;
    ctx.beginPath(); ctx.arc(0,0,SAMPLE_RADIUS,-Math.PI/2,Math.PI*(d.survey.steady*2/SAMPLE_TIME-.5)); ctx.stroke();
  }
  actors.draw(ctx,'scene:reef_buoy',{x:0,y:Math.sin(d.elapsed*2)*4,anchor:'center',w:76,h:98});
  ctx.restore();
}

export function drawSurvey(ctx: Context, d: Dive, chart: boolean) {
  const v = d.save.voyage;
  const leg = voyageLeg(d.save);
  if (!leg || !v) return;
  const { stops, portraits, fishName } = d.survey;
  const p = stops < leg.route.length ? STATIONS[leg.route[stops]] : null;
  const action = surveyAt(leg.survey,stops);
  const step = action === 'lens' && d.activeTool === 'camera' ? '圈内按空格拍照' : surveyNames[action];
  const count = fieldCount(v, d.caught, portraits);
  const goal = goalLabel(leg, fishName) + ' ' + count + '/' + leg.count;
  const needFish = !p && leg.goal === 'special' && count < leg.count;
  const ground = needFish && STATIONS[FISHING_GROUNDS[d.survey.zone][0]];
  const destination = p || ground;
  const line = destination ? (p ? p.name : fishName + '渔场') + ' · ' + Math.round((destination.y-SURFACE_Y)/PX_PER_M) + ' 米' : '调查完成 · 可结束潜水';
  ctx.save();
  ctx.textAlign='left'; ctx.textBaseline='middle'; ctx.font='bold 16px system-ui';
  if (chart) {
    const scale=608/WORLD_W;
    leg.route.forEach((id,i) => {
      const point=STATIONS[id], x=182+point.x*scale, cy=144+point.y*scale;
      // 船下的采样点靠近补氧点。让编号避开星光和玩家圆点，细线指回真实位置。
      const overlap = [...SITES,d.player].some(q => Math.hypot(q.x-point.x,q.y-point.y)*scale < 26);
      const y = overlap ? cy + (cy < 185 ? 32 : -28) : cy;
      if (overlap) {
        ctx.strokeStyle = '#ffde89';
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(x,cy); ctx.lineTo(x,y); ctx.stroke();
      }
      ctx.fillStyle=i<stops?'#a5fce1':i===stops?'#ffcb51':'#dfedff';
      ctx.strokeStyle='#04192e';ctx.lineWidth=2;
      ctx.beginPath();ctx.arc(x,y,10,0,Math.PI*2);ctx.fill();ctx.stroke();
      ctx.fillStyle='#072341';ctx.textAlign='center';ctx.font='bold 13px system-ui';
      ctx.fillText(i<stops?'✓':String(i+1),x,y);
    });
    if (ground) {
      ctx.strokeStyle = '#68ffcf';ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(182+ground.x*scale,144+ground.y*scale,17,0,2*Math.PI);ctx.stroke();
    }
    ctx.textAlign='left';ctx.font='bold 17px system-ui';
    ctx.fillStyle='#072239f7';ctx.beginPath();ctx.roundRect(322,566,636,72,12);ctx.fill();
    ctx.fillStyle='#ffdb75';ctx.fillText(leg.name+'   ·   浮标 '+stops+'/'+leg.route.length+'   '+line,344,587);
    ctx.fillStyle='#dcffff';ctx.fillText(goal+'   ·   '+(p?step:'带回港口后记录进度'),344,615);
  } else {
    ctx.fillStyle='#06243cde'; ctx.beginPath();ctx.roundRect(278,14,480,62,10);ctx.fill();
    ctx.fillStyle='#ffd46d';ctx.fillText('浮标 '+stops+'/'+leg.route.length+'    '+line,334,33);
    ctx.font='15px system-ui';ctx.fillStyle='#dbf9ff';
    ctx.fillText(goal + (p ? '   ·   '+step : '   ·   按住 M 看海图'),334,58);
    if (destination) {
      ctx.translate(305,45);
      ctx.rotate(Math.atan2(destination.y-d.player.y,destination.x-d.player.x));
      ctx.fillStyle='#ffce5b';ctx.beginPath();ctx.moveTo(14,0);ctx.lineTo(-10,10);ctx.lineTo(-5,0);ctx.lineTo(-10,-10);ctx.fill();
    }
  }
  ctx.restore();
}
