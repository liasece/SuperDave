import type { GamePorts, DrawingPorts } from '../../support/ports.ts';
import type { HubNavigation } from './contracts.ts';
import { createHubGame } from './game.ts';
import { createHubRenderer } from './view/renderer.ts';

export function createHubScene(
  deps: Pick<GamePorts, 'data' | 'getState' | 'sfx' | 'ui' | 'save'> & Pick<DrawingPorts, 'actors' | 'model'>,
  onAction: (action: HubNavigation) => void,
) {
  const { api, hub, queries } = createHubGame(deps, onAction);
  const render = createHubRenderer(hub, queries, deps);
  return Object.assign(api, { render });
}
