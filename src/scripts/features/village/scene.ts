import type { GamePorts, DrawingPorts } from '../../support/ports.ts';
import { createVillageGame } from './game.ts';
import { createVillageRenderer } from './view/renderer.ts';

export function createVillage(
  deps: Pick<GamePorts, 'data' | 'getState' | 'save' | 'sfx' | 'ui'> & Pick<DrawingPorts, 'actors' | 'model'>,
) {
  const { api, village, queries } = createVillageGame(deps);
  const { render, hitTest } = createVillageRenderer(village, queries, deps);
  const handleClick = api.onClick;
  return Object.assign(api, {
    render,
    onClick(x: number, y: number) {
      handleClick(x, y, hitTest(x, y));
    },
  });
}
