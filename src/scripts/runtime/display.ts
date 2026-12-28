import { MODEL_SPECS } from 'virtual:model-specs';
import { createModel3D, modelFrameId, type ModelSpecs } from '../render3d/model3d';
import { createActors } from '../render3d/actors';
import { createPixelSampler } from '../render3d/pixel-sampler';
import type { ModelFramePort } from '../support/ports';
import { uiProjection } from '../stores/ui-projection';
import { isRecord } from '../support/values';
import type { GameState } from '../support/types';
import type { SaveApi } from '../platform/save';
import type { SfxApi } from '../platform/sfx';

export const PIXEL_SIZES = [0.5, 1, 1.3, 1.5, 2, 3, 4, 5] as const;
const PIXEL_DEFAULT = 1.3;

/** 像素粒度展示：整数不带小数点，小数去掉尾随零（0.50 显示为 0.5），与按钮和顶栏共用同一口径。 */
function formatPixelSize(n: number): string {
  return String(Number(n.toFixed(2)));
}

export function createDisplay(save: Pick<SaveApi, 'load' | 'loadPixelSize' | 'savePixelSize'>, sfx: SfxApi, getState: () => GameState | null, invalidate: () => void) {
  const pixels = createPixelSampler(modelFrameId);
  const { drawPixelated } = pixels;
  let soundChoice = false;
  let pixelChoice: number | null = null;
  function normalizePixelSize(n: number): number {
    if (!Number.isFinite(n) || n === 0) return PIXEL_DEFAULT;
    const v = Math.round(n * 100) / 100;
    return n < 0 ? Math.max(-4, Math.min(-0.25, v)) : Math.min(5, Math.max(0.25, v));
  }

  function applyPixelSize(n: number) {
    pixels.setSize(normalizePixelSize(n));
    uiProjection.topBar.pixelText = '▦ 像素 ' + formatPixelSize(pixels.size);
    invalidate();
  }

  function setPixelSize(n: number): void {
    pixelChoice = normalizePixelSize(n);
    applyPixelSize(pixelChoice);
    const S = getState();
    if (S) {
      if (!isRecord(S.settings)) S.settings = { sound: false };
      S.settings.pixelSize = pixels.size;
    }
    save.savePixelSize(pixels.size);
    if (uiProjection.pixel) uiProjection.pixel.value = pixels.size;
  }

  /* ================= Model3D 与模型帧口 ================= */
  const specs = MODEL_SPECS as ModelSpecs;
  const model3d = createModel3D(specs);

  const modelPort: ModelFramePort = {
    modelFrame(key: string, w: number, h: number, tSec?: number, anim?: string): HTMLCanvasElement | null {
      try {
        return model3d.frameAtSec(key, tSec ?? 0, w, h, anim);
      } catch {
        return null;
      }
    },
    modelHas(key: string): boolean {
      try {
        return !!model3d.has(key);
      } catch {
        return false;
      }
    },
    modelAnchorPx(key: string, anchorName: string, w: number, h: number) {
      try {
        return model3d.anchorPx(key, anchorName, w, h);
      } catch {
        return null;
      }
    },
    drawPixelated,
  };

  const actors = createActors({
    model: modelPort,
    model3d,
  });

  function applySoundEnabled(on: boolean): void {
    sfx.setEnabled(on);
    uiProjection.topBar.soundOn = !!on;
  }

  function setSoundEnabled(on: boolean): void {
    soundChoice = !!on;
    applySoundEnabled(on);
  }

  function applySettings(): void {
    const S = getState();
    if (!S) return;
    if (!isRecord(S.settings)) S.settings = { sound: false };
    // 声音授权只在本次打开期间有效，读档与换场不主动开启声音。
    applySoundEnabled(soundChoice);
    const storedPx =
      typeof S.settings.pixelSize === 'number' && Number.isFinite(S.settings.pixelSize)
        ? normalizePixelSize(S.settings.pixelSize)
        : null;
    applyPixelSize(pixelChoice !== null ? pixelChoice : storedPx !== null ? storedPx : PIXEL_DEFAULT);
    if (pixelChoice !== null) S.settings.pixelSize = pixelChoice;
    pixelChoice = null;
  }

  function loadTitleSettings() {
    setSoundEnabled(false);
    const stored = save.loadPixelSize() ?? save.load()?.settings?.pixelSize;
    pixelChoice = typeof stored === 'number' && Number.isFinite(stored) ? normalizePixelSize(stored) : null;
    applyPixelSize(pixelChoice ?? PIXEL_DEFAULT);
  }

  function releaseScene() {
    model3d.releaseScene();
    pixels.clear();
  }

  return {
    specs,
    actors,
    modelPort,
    model3d,
    releaseScene,
    setSoundEnabled,
    applySettings,
    loadTitleSettings,
    setPixelSize,
    pixelSize: () => pixels.size,
  };
}
