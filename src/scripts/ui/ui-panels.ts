import { uiProjection } from '../stores/ui-projection';

// 普通关闭、离场与用户明确选择继续的含义不同。先释放回调，再调用可能开启下一面板的业务代码。
export function createPanels(play: (name: string) => void) {
  let proceed: (() => void) | undefined;
  let titleAction: ((action: string) => void) | undefined;
  let confirm: (() => void) | undefined;
  let pixelPick: ((n: number) => void) | undefined;
  let returnToTitle = false;

  function close() {
    proceed = undefined;
    uiProjection.panel.id = null;
    uiProjection.panel.S = null;
    uiProjection.results = null;
    uiProjection.night = null;
    uiProjection.ending = null;
    uiProjection.photoAlbum = null;
  }

  function clear() {
    close();
    titleAction = confirm = pixelPick = undefined;
    returnToTitle = false;
    uiProjection.pixel = null;
    uiProjection.confirmOverwrite = false;
    uiProjection.confirmResetOpen = false;
  }

  function open(id: NonNullable<typeof uiProjection.panel.id>, next?: () => void) {
    clear();
    uiProjection.panel.id = id;
    proceed = next;
  }

  function showTitle(cb?: (action: string) => void) {
    open('title');
    titleAction = cb;
  }

  function confirmReset(cb?: () => void, overwrite = false) {
    uiProjection.confirmResetOpen = true;
    uiProjection.confirmOverwrite = overwrite;
    confirm = cb;
  }

  function showPixelSettings(opts: { value: number; sizes?: number[]; onPick: (n: number) => void }) {
    returnToTitle = uiProjection.panel.id === 'title';
    uiProjection.pixel = { value: opts.value, sizes: opts.sizes?.slice() ?? [1, 1.5, 2, 3, 4, 5] };
    uiProjection.panel.id = 'pixel';
    pixelPick = opts.onPick;
  }

  function runTitleAction(action: 'reset' | 'new' | 'challenge' | 'continue') {
    const fn = titleAction;
    // 重置只清除存档。用户仍需在标题页选择开始游戏。
    if (action !== 'reset') clear();
    fn?.(action);
  }

  const actions = {
    close() {
      play('menu');
      close();
    },
    proceed() {
      play(uiProjection.panel.id === 'night' ? 'coin' : 'menu');
      const next = proceed;
      close();
      next?.();
    },
    title(action: 'reset' | 'new' | 'challenge' | 'continue') {
      play('menu');
      if (action === 'reset' || (action !== 'continue' && uiProjection.title.hasSave)) {
        confirmReset(() => runTitleAction(action), action !== 'reset');
      } else runTitleAction(action);
    },
    confirm(accepted: boolean) {
      play(accepted ? 'bad' : 'menu');
      const fn = confirm;
      confirm = undefined;
      uiProjection.confirmResetOpen = false;
      uiProjection.confirmOverwrite = false;
      if (accepted) fn?.();
    },
    pickPixel(value: number) {
      pixelPick?.(value);
    },
    closePixel() {
      pixelPick = undefined;
      uiProjection.pixel = null;
      uiProjection.panel.id = returnToTitle ? 'title' : null;
      returnToTitle = false;
    },
    closeDebugNav() {
      play('menu');
      uiProjection.debugNav.open = false;
    },
  };

  return { actions, open, clear, showTitle, showPixelSettings, confirmReset };
}

export type PanelActions = ReturnType<typeof createPanels>['actions'];
