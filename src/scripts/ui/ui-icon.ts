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

export interface UiIconDeps {
  actors: ActorsApi;
  model: ModelFramePort;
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
    /* 人物 id（无冒号且在配置表里）只认头像入口 portraitUrl，它内部查唯一表得模型；
     * 带命名空间的资源键（ui:/fish: 等）才直走模型通道——图标组件不得直写 chars: 键。 */
    if (k.includes(':')) {
      const frame = deps.model.modelFrame(k, w, h, 0);
      if (frame) modelUrl = frame.toDataURL('image/png');
    } else if (k) {
      modelUrl = deps.actors.portraitUrl(k, Math.max(w, h));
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
