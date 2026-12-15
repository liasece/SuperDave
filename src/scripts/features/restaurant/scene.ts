import type { GamePorts, DrawingPorts } from '../../support/ports.ts';
import { createRestaurantGame } from './game.ts';
import { createRestaurantRenderer } from './view/renderer.ts';

export function createRestaurant(deps: Pick<GamePorts, 'data' | 'sfx' | 'ui'> & Pick<DrawingPorts, 'actors'>) {
  const { api, shop, queries } = createRestaurantGame(deps);
  const render = createRestaurantRenderer(shop, queries, deps);
  return Object.assign(api, { render });
}
