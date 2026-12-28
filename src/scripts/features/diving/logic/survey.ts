import { STATIONS, surveyAt, voyageLeg } from '../../../data/voyages.ts';
import type { GamePorts } from '../../../support/ports.ts';
import type { DivingSession } from '../model/session.ts';
import { SAMPLE_RADIUS, SAMPLE_TIME } from '../model/expedition.ts';

export function recordStation(d: DivingSession, deps: Pick<GamePorts,'ui'|'sfx'>, dt: number) {
  const leg = voyageLeg(d.save);
  const run = d.survey;
  if (!leg || run.stops >= leg.route.length || d.player.anim.deadT > 0) return;
  const point = STATIONS[leg.route[run.stops]];
  if (Math.hypot(d.player.x - point.x, d.player.y - point.y) > SAMPLE_RADIUS) {
    run.steady = 0;
    return;
  }
  const action = surveyAt(leg.survey, run.stops);
  if (action === 'steady' && (run.steady += dt) < SAMPLE_TIME) return;
  if (action === 'lens') {
    if (d.activeTool !== 'camera' || !d.toolPressed) return;
    // 同一次快门只给一个目标，防止浮标恰在鱼群旁边时重复写入相册。
    d.toolPressed = false;
    d.keys.Space = false;
    d.photoFlashT = .45;
  }
  run.stops++;
  run.steady = 0;
  const heal = Math.min(d.player.hpMax - d.player.hp, d.save.voyage?.projects.includes('clinic') ? 2 : 1);
  d.player.hp += heal;
  const gain = Math.min(12, Math.ceil(d.player.oxygenMax - d.player.oxygen));
  d.player.oxygen = Math.min(d.player.oxygenMax, d.player.oxygen + 12);
  deps.ui.toast(point.name + '  ' + run.stops + '/' + leg.route.length + (heal ? '  体力 +' + heal : '') + (gain ? '  补氧 +' + gain : ''), 'good');
  deps.sfx.play('ding');
}
