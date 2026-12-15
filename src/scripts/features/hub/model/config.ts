export const PLAYER_START = { x: 370, y: 604 }; // 出生在南埠码头旁：第一眼先看到出海入口，与旧版出生点相对第一家店的观感一致
export const INTERACT_RANGE = 118;
export const MOVE_SPEED = 160; // px/s，横向峰值速度：陆地行走新标定（画面高 160、景深 1 时每轮两步前进 85px、0.5s 一轮），与 village/farm 同口径
/* 面板行命中检测（与 drawPanel 使用同一份几何：行高 56，见下） */
export const PANEL_RECT = { x: 160, y: 88, w: 960, h: 564 };
export const ROW_H = 56;
/* 世界层按脚线交错排序：建筑（墙根 516）、玩家（当前行走纵深）、前景灯笼
 * （690，比行走带下沿 642 还靠前）三类同表按脚线升序绘制——脚线小的先画
 * （远），脚线大的后画（近）。玩家走到后沿 500 时排在建筑之前，建筑遮住
 * 其脚踝一线；走到前沿则盖在建筑前面；前景灯笼永远在最后，压住过路时
 * 的小腿，构成相机前的第四层。旧版是建筑→气泡→浮尘→玩家固定顺序，
 * 玩家无论站多深都盖住所有建筑。 */
export const HUB_ICONS: Record<string, string> = {
  dock: 'ui:icon_boat', ferry: 'ui:icon_boat', farm: 'fish:bluetang',
  landfarm: 'ui:icon_crop', restaurant: 'ui:icon_restaurant',
};
export const HUB_FRONT_LAMPS = [245, 745, 1245, 1745, 2245, 2745, 3245, 3745, 4245];
