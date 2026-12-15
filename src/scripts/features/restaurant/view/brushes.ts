import type { DrawingPorts, SceneView } from '../../../support/ports.ts';
import type { NormRecipe } from '../contracts.ts';
import type { RestaurantQueries } from '../model/queries.ts';
import type { RestaurantSession } from '../model/session.ts';

export function createRestaurantBrushes(
  shop: SceneView<RestaurantSession>,
  deps: Pick<DrawingPorts, 'actors'>,
  queries: RestaurantQueries,
) {
  const { sushiIconKey } = queries;

  /* ============================ 位图绘制（委托 Actors） ============================
   * 本文件不再自建 Image 缓存、也不再画带色矩形占位：全部位图走 deps.actors
   * 的统一管道（模型帧 → SVG → 统一占位），drawSprite 只是保留旧签名的一层
   * 转发，调用点与坐标口径都不变。Actors 本身没加载时 drawSprite 返回 false，
   * 由少数纯程序化底色（如背景渐变）兜底，绝不抛错。 */

  /* 旧签名转发层：(ctx, key, x, y, w, h, alpha, frameTime, flip)，坐标仍是
   * 左上角 + 宽高，内部换算成 Actors 的 topleft 锚点。返回 false 只发生在
   * Actors 未加载时；真图缺失由 Actors 内部画统一占位并返回 false，调用方
   * 不应再据此叠自己的色块回退。frameTime 为空时取营业时钟 R.anim。
   * pixel 默认随 Actors：实心绘制程关平滑、缺图降级 SVG 时由其内部处理。 */
  function drawSprite(ctx: CanvasRenderingContext2D, key: string, x: number, y: number, w: number, h: number, alpha?: number, frameTime?: number, flip?: boolean) {
    var A = deps.actors || null;
    if (!A || typeof A.draw !== 'function') return false;
    try {
      return !!A.draw(ctx, key, {
        x: x, y: y, w: w, h: h,
        anchor: 'topleft',
        alpha: alpha,
        flip: !!flip,
        tSec: frameTime == null ? (shop.night ? shop.night.anim : 0) : frameTime,
      });
    } catch (e) { return false; }
  }

  function starPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
    ctx.beginPath();
    for (var i = 0; i < 10; i++) {
      var ang = -Math.PI / 2 + i * Math.PI / 5;
      var rr = (i % 2 === 0) ? r : r * 0.45;
      var px = cx + Math.cos(ang) * rr;
      var py = cy + Math.sin(ang) * rr;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function setFont(ctx: CanvasRenderingContext2D, size: number, bold?: boolean) {
    // 系统字体栈：契约禁止外部字体，中文走系统默认
    ctx.font = (bold ? 'bold ' : '') + size + 'px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
  }

  /* 寿司图标只走 drawSprite → Actors：缺图时 Actors 已画统一占位并返回
   * false，这里不再叠加旧的每菜一色圆圈占位，免得真占位上再盖一层圆。
   * 坐标口径与旧的 (x, y, size, size) 不变；连续缩放尺寸由 Actors 内部
   * 取整像素步进，动画本身仍是缩放效果，只是步进更粗。
   *
   * 倾斜（配置表 recipes[].tiltDeg/spinDeg，本场景唯一展示倾斜入口）：
   * 模型本身已在规格里带 26° 展示俯视（viewElevDeg），这里的前倾只是
   * 小幅叠加，单独靠 2D 挤压救不了 3D 侧壁（挤压只能压扁已渲染的像素）。
   * tiltDeg 是前倾角，只压纵向（squashY = cos(tiltDeg)），横向宽度不变，
   * 这样盘面像在桌面上朝观众俯视倾斜；spinDeg 是平面微旋，负值右端
   * 下沉，只给餐盘微微朝向观众的摆放感。两角都按配方逐条取，缺省正向。
   * 倾斜绕图标中心转：调用方仍按未倾斜时的 (x,y,size) 左上角给几何，
   * 本函数把左上角换成中心锚再叠加 rot/squashY，于是五处展示面
   * （订单气泡、制作按钮、戴夫托盘、取餐、进食）的位置口径全都不变，
   * 改配置表任意一道菜的角度，五处一起变。各处传入的命中区（气泡、
   * 按钮）仍按未倾斜几何判读，因为倾斜只挪绘制像素、不改交互几何。 */
  function drawSushiIcon(ctx: CanvasRenderingContext2D, recipe: Pick<NormRecipe, 'id' | 'tiltDeg' | 'spinDeg'> | undefined, x: number, y: number, size: number) {
    if (!recipe || !recipe.id) return;
    var tiltDeg = typeof recipe.tiltDeg === 'number' && Number.isFinite(recipe.tiltDeg) ? recipe.tiltDeg : 0;
    var spinDeg = typeof recipe.spinDeg === 'number' && Number.isFinite(recipe.spinDeg) ? recipe.spinDeg : 0;
    var A = deps.actors || null;
    if (!tiltDeg && !spinDeg) {
      drawSprite(ctx, sushiIconKey(recipe.id), x, y, size, size);
      return;
    }
    if (!A || typeof A.draw !== 'function') return;
    try {
      A.draw(ctx, sushiIconKey(recipe.id), {
        x: x + size / 2, y: y + size / 2, w: size, h: size,
        anchor: 'center',
        rot: spinDeg * Math.PI / 180,
        squashY: Math.cos(tiltDeg * Math.PI / 180),
        tSec: shop.night ? shop.night.anim : 0,
      });
    } catch (e) { /* Actors 异常时本帧跳过餐品图标，不影响结算与命中 */
    }
  }

  return { drawSprite, setFont, drawSushiIcon, starPath };
}

export type RestaurantBrushes = ReturnType<typeof createRestaurantBrushes>;
