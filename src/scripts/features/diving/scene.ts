import type { GamePorts, DrawingPorts } from '../../support/ports.ts';
import { createDivingGame } from './game.ts';
import { createDivingRenderer } from './view/renderer.ts';

export function createDiving(deps: Pick<GamePorts, 'data' | 'sfx' | 'ui'> & Pick<DrawingPorts, 'actors' | 'model'>) {
  const { api, dive, queries } = createDivingGame(deps);
  const render = createDivingRenderer(dive, queries, deps);
  return Object.assign(api, { render });
}
