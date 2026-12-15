import type { GamePorts, DrawingPorts } from '../../support/ports.ts';
import { createFarmGame } from './game.ts';
import { createFarmRenderer } from './view/renderer.ts';

export function createFarm(
  deps: Pick<GamePorts, 'data' | 'getState' | 'save' | 'sfx' | 'ui'> & Pick<DrawingPorts, 'actors' | 'model'>,
) {
  const { api, farm, queries, layout } = createFarmGame(deps);
  const render = createFarmRenderer(farm, queries, layout, deps);
  return Object.assign(api, { render });
}
