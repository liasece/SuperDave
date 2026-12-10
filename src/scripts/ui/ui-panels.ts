/**
 * Vue 面板打开状态 — 只负责 panel id 与回调的单例协调。
 *
 * 因为旧 UI 与 UI2 是两个命令式模块，同一个 modal 不能同时打开，
 * 但标题屏与确认框、像素设置之间又允许叠加，所以这里不把所有面板
 * 都合并成一个互斥的 panel 字段；门面负责普通 modal 的互斥，
 * 标题屏、像素设置和确认框保留各自旧有的组合关系，组件再按
 * 投影里的状态渲染。这样既保持旧行为，也避免 Vue 组件彼此持锁。
 */

export type PanelCloseHandler = ((id: string | null, action?: string) => void) | null;

let modalClose: PanelCloseHandler = null;
let fullClose: PanelCloseHandler = null;
let titleAction: ((action: string) => void) | null = null;
let pixelPick: ((n: number) => void) | null = null;
let pixelValue = 1.3;
let confirmAction: (() => void) | null = null;
/* 菜单三栏（菜单域 #85）与店面五宫格（#277-#283）的宿主回调登记，与上面
 * title/pixel 同式：本文件只登记「谁接」，不持有业务状态；状态位在
 * ui-projection（panel.id='menu' / restaurantChrome），由组合根写入。 */
export type MenuUiAction = 'confirm' | 'startService' | 'discardPool' | 'autoSupply' | 'enhance';
export type MenuActionHandler = ((action: MenuUiAction, payload?: unknown) => void) | null;
export type RestaurantTabHandler = ((tabId: string) => void) | null;
let menuActionHandler: MenuActionHandler = null;
let restaurantTabHandler: RestaurantTabHandler = null;

export function setModalCloseHandler(fn: PanelCloseHandler): void {
  modalClose = fn;
}

export function setFullCloseHandler(fn: PanelCloseHandler): void {
  fullClose = fn;
}

export function takeModalClose(): PanelCloseHandler {
  const fn = modalClose;
  modalClose = null;
  return fn;
}

export function takeFullClose(): PanelCloseHandler {
  const fn = fullClose;
  fullClose = null;
  return fn;
}

export function invokeModalClose(id: string | null = null, action?: string): void {
  const fn = takeModalClose();
  if (fn) fn(id, action);
}

export function invokeFullClose(id: string | null = null, action?: string): void {
  const fn = takeFullClose();
  if (fn) fn(id, action);
}

export function setTitleAction(fn: ((action: string) => void) | null): void {
  titleAction = fn;
}

export function invokeTitleAction(action: string): void {
  const fn = titleAction;
  titleAction = null;
  if (fn) fn(action);
}

export function setPixelPick(fn: ((n: number) => void) | null, value: number): void {
  pixelPick = fn;
  pixelValue = value;
}

export function invokePixelPick(n: number): void {
  pixelValue = n;
  if (pixelPick) pixelPick(n);
}

export function getPixelValue(): number {
  return pixelValue;
}

export function setConfirmAction(fn: (() => void) | null): void {
  confirmAction = fn;
}

export function invokeConfirmAction(): void {
  const fn = confirmAction;
  confirmAction = null;
  if (fn) fn();
}

export function clearAllPanelHandlers(): void {
  modalClose = null;
  fullClose = null;
  titleAction = null;
  pixelPick = null;
  confirmAction = null;
  menuActionHandler = null;
  restaurantTabHandler = null;
}

/** 菜单动作用（MenuPanel 确认/开始营业/废弃菜单池/自动供应/强化落点）。
 *  payload 形状见 ui-projection.MenuConfirmPayload；未登记时静默（面板仍可
 *  纯本地编排并直写 S.restaurant.menu，宿主只负责同步餐厅份量池与开店）。 */
export function setMenuActionHandler(fn: MenuActionHandler): void {
  menuActionHandler = fn;
}

export function invokeMenuAction(action: MenuUiAction, payload?: unknown): void {
  if (menuActionHandler) menuActionHandler(action, payload);
}

/** 五宫格点格（RestaurantChrome）：tabId 为 menu/research/staff/ingredients/decor。
 *  灰锁态由组件拦下不调用，宿主收到后决定开面板还是切 pending 态。 */
export function setRestaurantTabHandler(fn: RestaurantTabHandler): void {
  restaurantTabHandler = fn;
}

export function invokeRestaurantTab(tabId: string): void {
  if (restaurantTabHandler) restaurantTabHandler(tabId);
}
