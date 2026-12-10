/**
 * Vue 图标解析 — 由旧 ui.js/ui2.js 的 makeIcon/iconNode 收敛而来。
 *
 * 因为 Vue 模板不能直接操作旧工厂返回的 DOM 节点，所以这里把
 * 「只取模型帧」一条规则收敛成组件可绑定的显示模型；模型帧取不到时
 * hasSource 为 false，由组件走字母兜底，不再有位图源回退。模型帧是
 * 单帧位图，不存在雪碧条带，图标也不需要雪碧容器。
 */
import { computed, type ComputedRef } from 'vue';
import type { ActorsApi, ModelFramePort } from '../support/ports';
import type { Model3DApi } from '../render3d/model3d';

export interface UiIconDeps {
  actors: ActorsApi;
  model: ModelFramePort;
  model3d?: Model3DApi | null;
}

export interface IconView {
  src: string;
  modelUrl: string | null;
  hasSource: boolean;
}

export function resolveIconView(deps: UiIconDeps, key: string | null | undefined, w: number, h: number): IconView {
  const k = key ? String(key) : '';
  let modelUrl: string | null = null;
  try {
    if (k && w === h && deps.actors.portraitUrl) {
      modelUrl = deps.actors.portraitUrl(k, w);
    }
    if (!modelUrl && k && deps.model3d?.frameAtSec) {
      const cv = deps.model3d.frameAtSec(k, 0, w, h);
      if (cv) modelUrl = cv.toDataURL('image/png');
    }
  } catch {
    modelUrl = null;
  }
  const src = modelUrl || '';
  return { src, modelUrl, hasSource: !!src };
}

export interface IconModel {
  view: ComputedRef<IconView>;
}

export function useIcon(
  deps: UiIconDeps,
  key: () => string | null | undefined,
  w: number,
  h: number,
): IconModel {
  const view = computed(() => resolveIconView(deps, key(), w, h));
  return { view };
}
