import type { GamePorts, DrawingPorts } from '../../support/ports.ts';
import { createMinigamesGame } from './game.ts';
import { createMinigamesRenderer } from './view/renderer.ts';

export function createMinigames(deps: Pick<GamePorts, 'data' | 'save' | 'ui'> & Pick<DrawingPorts, 'actors' | 'data'>) {
  const { api, round, queries } = createMinigamesGame(deps);
  const render = createMinigamesRenderer(round, queries, deps);
  return Object.assign(api, { render });
}
