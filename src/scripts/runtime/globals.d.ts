import type { CompatGameFacade, CompatUiFacade, CompatUi2Facade } from '../support/globals.ts';
import type { Scenes } from './scenes.ts';

// 仅为浏览器调试和自动验收开放。所有实例由 createRuntime 一次性注册。
declare global {
  interface Window extends Scenes {
    Game: CompatGameFacade;
    UI: CompatUiFacade;
    UI2: CompatUi2Facade;
    Save: import('../platform/save').SaveApi;
    DATA: import('../support/types').GameData;
    MODEL_SPECS: Record<string, unknown>;
    THREE: typeof import('three');
    __MODEL3D__: typeof import('../render3d/model-registry').MODEL_BUILDERS;
    Model3D: import('../render3d/model3d').Model3DApi;
    Actors: import('../support/ports').ActorsApi;
    SFX: import('../platform/sfx').SfxApi;
  }
}
