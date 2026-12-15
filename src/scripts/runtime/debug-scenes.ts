import { beginDive } from '../progression/settlement.ts';
import type { GameState } from '../support/types.ts';
import type { Scenes } from './scenes.ts';
import type { createSceneHost } from './scene-host.ts';

// 浏览器验收需要直接启动场景并读取实时属性。保留原对象上的 getter，内部场景的 start 始终不变。
function redirect<T extends { start: (...args: never[]) => void }>(scene: T, start: T['start']): T {
  return Object.create(scene, { start: { value: start, enumerable: true } });
}

export function createDebugScenes(
  scenes: Scenes,
  enter: ReturnType<typeof createSceneHost>['enter'],
  currentSave: () => GameState | null,
): Scenes {
  // 临时档可接受实际帧和输入，但该局的结果不得结算给玩家。
  function preview(state?: GameState | null) {
    return !!state && state !== currentSave();
  }

  return {
    Diving: redirect(scenes.Diving, opts => {
      const temporary = preview(opts.S);
      enter('dive', temporary ? opts : { ...opts, S: beginDive(opts.S) }, 'dive', temporary);
    }),
    HubScene: redirect(scenes.HubScene, opts => enter('hub', opts, 'hub', preview(opts?.S))),
    Restaurant: redirect(scenes.Restaurant, state => enter('restaurant', state, 'restaurant', preview(state))),
    Farm: redirect(scenes.Farm, opts => enter('farm', opts, 'farm', preview(opts?.S))),
    Village: redirect(scenes.Village, opts => enter('village', opts, 'village', preview(opts?.S))),
    Minigames: redirect(scenes.Minigames, opts => enter('minigame', opts, 'minigame', preview(opts.S))),
    BoatNight: redirect(scenes.BoatNight, opts => enter('boat-night', opts, 'boat-night', preview(opts?.S))),
  };
}
