import type { HubNavigation } from '../features/hub/contracts.ts';
import type { DrawingPorts, GamePorts } from '../support/ports.ts';
import { createBoatNight } from '../features/boat-night/scene.ts';
import { createDiving } from '../features/diving/scene.ts';
import { createFarm } from '../features/farm/scene.ts';
import { createHubScene } from '../features/hub/scene.ts';
import { createMinigames } from '../features/minigames/scene.ts';
import { createRestaurant } from '../features/restaurant/scene.ts';
import { createVillage } from '../features/village/scene.ts';

export function createScenes(ports: GamePorts & DrawingPorts, onHubAction: (action: HubNavigation) => void) {
  const { model, actors, data, save, sfx, ui, getState } = ports;
  const drawing = { model, actors };
  const game = { data, sfx, ui };

  return {
    BoatNight: createBoatNight({ model }),
    Diving: createDiving({ ...game, ...drawing }),
    Farm: createFarm({ ...game, save, getState, ...drawing }),
    Village: createVillage({ ...game, save, getState, ...drawing }),
    Minigames: createMinigames({ data, ui, save, actors }),
    HubScene: createHubScene({ ...game, save, getState, ...drawing }, onHubAction),
    Restaurant: createRestaurant({ ...game, actors }),
  };
}

export type Scenes = ReturnType<typeof createScenes>;
