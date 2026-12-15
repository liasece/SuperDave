import { RESTAURANT_CAMERA, SEAT_XS, SEAT_Z, PLATE_Z } from '../../../data/restaurant-layout.ts';
import type { NormRecipe } from '../contracts.ts';

export const CONFIG = {
  VIEW_W: 1280,             // 画布宽（契约固定）
  VIEW_H: 720,              // 画布高（契约固定）

  NIGHT_TIME: 90,           // 每晚营业总秒数
  HUD_URGENT_TIME: 10,      // 剩余时间低于此值时 HUD 计时变红，制造打烊前的紧迫感
  SPAWN_STOP_REMAIN: 6,     // 剩余时间低于此值不再放新客进店，保证已进店的客人有饱腹机会

  MAX_SEATS: SEAT_XS.length,
  SPAWN_FIRST_DELAY: 1.2,   // 每晚开场到第一位客人进店的缓冲，给玩家准备时间（pending 阶段不计时，点开始营业时重新起算）
  SKIP_MULT: 3,             // 长按跳过倍速（演示值，#222）：营业时钟与顾客推进 ×3，火候指针保持原速，见 update
  SPAWN_INTERVAL_BASE: 5.0, // 第 1 天的客人生成间隔（秒）；2026-12-10 由 6.5 加密，配合翻倍配方价校准还债可赢性。#225 的进一步加密须与债务平衡联合校准，本轮不先加密
  SPAWN_INTERVAL_STEP: 0.5, // 每过一天间隔缩短的秒数：天数越多客流越密，难度自然上升
  SPAWN_INTERVAL_MIN: 2.8,  // 间隔下限，防止后期密到无法操作
  SPAWN_RETRY_DELAY: 0.8,   // 没座位可放时的短重试间隔，避免空等整个生成周期

  WALK_IN_SPEED: 260,       // 客人入场行走速度 px/s
  WALK_OUT_SPEED: 300,      // 满意离店速度
  ANGRY_WALK_OUT: 380,      // 生气离店速度：走得更快，情绪通过速度外显

  PATIENCE_BASE: 16,        // 第 1 天客人耐心秒数
  PATIENCE_STEP: 0.5,       // 每天耐心递减秒数：后期客人更急躁
  PATIENCE_MIN: 10,         // 耐心下限
  TEA_TARGET: 3,
  TEA_BONUS: 600,
  TEA_RATIO: 0.6,           // 倒茶窗 = 耐心 × 0.6：原作只定性要求未及时倒茶红脸差评
                            // （S63/S70），未给秒数；取六成使窗口短于耐心、长于一次判定
  BEER_RATIO: 0.85,         // 倒酒窗 = 耐心 × 0.85：同茶窗口径，未及时倒酒同样红脸差评（S63）
  BEER_CHANCE: 0.4,         // 需要啤酒的顾客占比：与茶窗独立起算，两窗可同时存在
  TABLE_DIRTY_TIMEOUT: 12,  // 清桌窗秒数：原作只定性要求未及时清桌红脸差评（S63），
                            // 低到留给玩家一次判定加一次点击的机动窗口
  PATIENCE_FACTOR_MIN: 0.6, // 报酬里的耐心系数下限（ patience 见底时客人只肯付六折）
  PATIENCE_FACTOR_MAX: 1.2, // 耐心系数上限（耐心满格时最高 1.2 倍，鼓励快上菜）

  REP_MAX: 100,             // 声誉满值；头部改粉色好评条按此满值显示当前/上限数字（#76），三心显示退役
  REP_ANGRY_PENALTY: 20,    // 单个客人生气离店扣的声誉：约 5 个生气客即提前打烊

  STAR_FACTORS: [1.0, 1.5, 2.2], // 一/二/三星料理的报酬系数，三星跃升明显，激励练判定
  PRICE_ROUND: 100,         // 报酬四舍五入到的整百数，贴合日元现金感

  COOK_PICKUP_DELAY: 1.5,   // 料理做好后客人取餐的延迟秒数（契约要求）
  EAT_DURATION: 2.0,        // 进食时长秒数（契约要求）

  JUDGE_SEGMENTS: 2,        // 火候判定的段数（演示定值，原作段数待核，#425）
  JUDGE_SPEED_1: 0.85,      // 第 1 段指针往返速度：每秒扫过条长的比例
  JUDGE_SPEED_MUL: 1.5,     // 第 2 段速度倍率（第二段更快，提高上限）
  JUDGE_GREEN_HALF: 0.11,   // Good 绿区半宽（占条长比例）
  JUDGE_GOLD_HALF: 0.04,    // Perfect 金区半宽：窄得多，完美判定靠精度不靠蒙
  JUDGE_ZONE_MIN: 0.3,      // 判定区中心的随机范围：位置不固定，防止背板
  JUDGE_ZONE_MAX: 0.7,
  JUDGE_TIMEOUT: 5,         // 单段玩家长时间不按则自动记 miss，避免无限拖延卡住经营节奏

  /* 动画接入（#63–#76）：只控制视觉与人物位移，不参与价格、耐心和判定计算。
   * SERVE 阶段是顾客状态机之外的戴夫视觉行走；客人在此期间仍处于 pickup，
   * 因此原有 1.5 秒取餐计时和 cook 单份判定契约不变。 */
  SERVE_SPEED: 185,         // 戴夫端盘往返速度 px/s：标定口径为 chefWalk 独立周期 8/24 秒一轮、
                            // 88x120 绘制尺寸下每轮行进约 64 像素，步态时钟速率见 SERVE_WALK_T_RATE；
                            // 已核对 serveAnim 只在顾客进入 pickup 时启动（resolveCook），
                            // pickup→eating 由 pickupTimer 达 1.5 秒独立决定，serveAnim 只移动自身 x 并自清，
                            // 故本值只影响出菜视觉层行走快慢与步态推进，顾客真实状态计时不受影响
  SERVE_PAUSE: 0.42,        // 放下餐盘以及戴夫回吧台前的短暂停顿秒数（休闲节奏：视觉停顿 ×1.5，不改端盘速度）
  SERVE_RETURN_X: 640,      // 戴夫吧台后待命点，厨房与客座之间的分界

  ANGRY_STAND_DURATION: 0.7, // 愤怒客人拍桌起身的停顿秒数；期间不移动、不重复扣评（休闲节奏适度延长，会延后离席但不改差评结算）
  ANGRY_CHAIR_DURATION: 1.35,  // 倒椅提示的保留秒数（只保存视觉计时，不占用座位；纯视觉 ×1.5）

  TEA_ANIM_DURATION: 1.05,   // 倒茶动作时长（纯视觉 ×1.5）；茶水窗口仍按原茶计时判定
  CLEAN_TIME: 1.1,         // 清桌动作保留时长（纯视觉 ×1.5）；点击当帧仍完成原有清理逻辑
  CLOSED_LAMP_DURATION: 2.4, // 打烊逐盏关灯的视觉时长（×1.5，仍 <3s），结算完成状态保持原契约
  JUDGE_HIT_PAUSE: 0.12,    // 单段判定瞬间停顿秒数（闪光略延长），标志量由 recordResult 记录
};
/* ============================ 内置默认配方 ============================
 * game-data.ts 尚未编写时的兜底（正式数值以 game-data.ts 的 recipes 为准，价格与之对齐）：
 * fishCost = [{id, n}]（消耗的冰柜鱼），basePrice 基准价，difficulty 影响指针速度。
 * 鱼种 id 取自 ASSETS.md 的鱼清单，保证 demo 阶段真实可合成。
 */
export const DEFAULT_RECIPES: NormRecipe[] = [
  { id: 'nigiri',  name: '握寿司',   basePrice: 800,  difficulty: 1.0, fishCost: [{ id: 'sardine', n: 1 }], tiltDeg: 20, spinDeg: -4 },
  { id: 'sashimi', name: '刺身',     basePrice: 1400, difficulty: 1.2, fishCost: [{ id: 'mackerel', n: 1 }], tiltDeg: 18, spinDeg: -4 },
  { id: 'maki',    name: '海苔卷',   basePrice: 2400, difficulty: 1.4, fishCost: [{ id: 'clownfish', n: 1 }, { id: 'sardine', n: 1 }], tiltDeg: 22, spinDeg: -4 },
  { id: 'deluxe',  name: '豪华拼盘', basePrice: 6000, difficulty: 1.6, fishCost: [{ id: 'yellowtail', n: 1 }, { id: 'lobster', n: 1 }], tiltDeg: 16, spinDeg: -3 }
];
export const CUSTOMER_IDS = ['customer_a', 'customer_b', 'customer_c']; // Actors 注册表里的人物 id（drawCustomers 按 variant 取模轮换）
export const SCENE_KEY_NIGHT = 'scene:restaurant_veranda';
// 正交相机只改变脚线、气泡和餐具的投影位置。人物高度和按钮命中区仍用屏幕尺寸。
export const CAM_ELEV_RAD = RESTAURANT_CAMERA.viewElevDeg * Math.PI / 180;
export const CAM_COS = Math.cos(CAM_ELEV_RAD);
export const CAM_SIN = Math.sin(CAM_ELEV_RAD);
export const CAM_CENTER_UP = RESTAURANT_CAMERA.viewCenterUp;
export const PX_PER_UNIT = CONFIG.VIEW_H / 5.4; // 画布 720 高对应世界 5.4 单位，与固定相机半高 2.7 同口径
/** 世界点 (y,z) 在俯视相机下的屏幕像素行（横坐标不变，正交俯拍只改竖轴）。 */
export function tiltPixelY(worldY: number, z: number): number {
  return Math.round(CONFIG.VIEW_H / 2 - (worldY * CAM_COS - z * CAM_SIN - CAM_CENTER_UP) * PX_PER_UNIT);
}
/** 旧正面布局像素行 → 世界 y → 按深度车道 z 换算到俯视屏幕行。
 *  供原先按正面写死的脚线/气泡行复用：逻辑行不变，显示行随车道远近移动。 */
export function lanePixelY(logicalY: number, z: number): number {
  const worldY = CONFIG.VIEW_H / 2 / PX_PER_UNIT - logicalY / PX_PER_UNIT;
  return tiltPixelY(worldY, z);
}
export const LANE_CHEF_Z = -2.2;        // 厨师车道：料理台（z=-1.15、后缘约 -1.5）之后、墙面搁架（z=-2.35）之前——人站在切菜台后，脚线因此抬高，露出的头肩胸口与旧正面版相当
export const LANE_CUSTOMER_Z = SEAT_Z;
export const LANE_COUNTERTOP_Z = PLATE_Z;
export const CHEF_FEET_Y = lanePixelY(512, LANE_CHEF_Z);
export const SERVE_FEET_Y = lanePixelY(517, LANE_CHEF_Z);
export const CUSTOMER_FEET_Y = lanePixelY(589, LANE_CUSTOMER_Z);
export const BUBBLE_Y = CUSTOMER_FEET_Y - 229;     // 订单气泡顶行（与 tryServeTea/Beer 命中同源）
export const COUNTER_FRONT_TOP_Y = tiltPixelY(-0.195, -0.125); // 吧台台面前缘（台面顶 y=-0.195、台面前探边）
export const COUNTER_TOP_BACK_Y = tiltPixelY(-0.195, -1.275);  // 吧台台面后缘（厨师侧，刀光与切菜区落点）
export const COUNTER_PLATE_Y = tiltPixelY(-0.195, LANE_COUNTERTOP_Z); // 台面盘位行：脏盘/茶杯/清桌特效同住这条线
export const COUNTER_PANEL_BOTTOM_Y = tiltPixelY(-.95, -.42); // 台身底前缘（前面板下沿，遮厨师腿的下界）
export const ANGRY_CHAIR_Y = CUSTOMER_FEET_Y + 7;
/* ============================ 程序化动画状态 ============================
 * 以下状态只服务于 render/update 的视觉层：顾客真实状态仍是
 * walkin/waiting/pickup/eating/leaving/angry，金额、耐心、判定和座位释放
 * 一律沿用原有函数，不在这里改写。 */

/* walkT 是 chefWalk 姿态的秒级步态时钟：只在戴夫真正平移时累进，停下
 * 放盘（drop）或冻结在最后一帧时不推进，这样步频与位移严格成比例，
 * 不会站着原地迈步。walkPhase 保留原名只为兼容旧调试读取点。
 * 速率标定：chefWalk 是独立周期，8/24 秒走完一轮；88x120 绘制尺寸下
 * 每轮行进 64 像素，所以每像素位移推进 (8/24)/64 秒的步态时钟，即
 * 本速率（单位：秒/像素）。它只由步态周期与轮距决定，与 SERVE_SPEED
 * 解耦：改 SERVE_SPEED 只改旅行快慢，不改步频与位移的比例。 */
export var SERVE_WALK_T_RATE = (8 / 24) / 64; // 秒每像素：chefWalk 一轮 8/24 秒 ÷ 每轮 64 像素行程
export const SKIP_HOLD_SECONDS = 2;
