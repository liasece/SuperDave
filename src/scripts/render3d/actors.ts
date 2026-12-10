/**
 * 统一角色/图标绘制入口 — 由旧 src/js/actors.js 迁入，绘制管道与回退顺序逐段对齐。
 *
 * 本模块是全部场景中所有角色与图标位图的唯一绘制入口：场景只能经 ActorsApi
 * 的 draw / drawCharacter / drawIcon 落笔，不得再各自手抄一份 drawSprite，
 * 也不得再用 fillRect 色块手画人物。之所以收敛成这一条管道，是因为此前
 * 每个场景各抄一份「模型帧 → 色块占位」的回退链，同一角色在不同
 * 场景里的姿态键、镜像、像素粒度与占位样式互不一致，改一处要改六处；戴夫
 * 在村落/据点甚至绕开位图管道手画，模型更新后两边形象会悄悄分叉。
 *
 * 与旧版的差异只有依赖入口：旧版在调用时懒解析 window 上的 Game 与
 * Model3D（加载时 main.js 尚未把这些全局挂出，所以一切都推迟到调用时），
 * 模块顶层还把自己挂到 window.Actors。现在改为组合根注入的工厂：model
 * （模型帧通道与像素粒度通道）与可选的 model3d 直取口都从 deps 进来，本模块不读
 * 任何裸全局、不在顶层写任何 window 赋值（A9 兼容面由组合根统一挂出）；工厂
 * 创建本身不碰 DOM，与旧版「加载期零依赖、缺图静默降级」的约束等价。
 * 组合根应只创建一个 Actors 实例并全程复用。
 */
import type { ActorsApi, DrawOpts, ModelFramePort } from '../support/ports';

/** geom() 产出的精灵几何：ax/ay 是锚点在画布中的落点，dx/dy 是精灵左上角相对锚点在局部坐标中的偏移。 */
interface Geom {
  w: number;
  h: number;
  ax: number;
  ay: number;
  dx: number;
  dy: number;
}

/** 交叉淡化快照的上一姿态：tSec0 是快照时刻的渲染用 tSec（stand 已含相位错开量，避免外推时重复叠加），
 *  rate 是切换前实测的相位速率（tSec 秒/真实秒），外推上一姿态位置时冻结速率只推 tSec，不随新姿态改变。 */
interface PrevPoseSnapshot {
  pose: string | null;
  anim?: string;
  flip: boolean;
  tSec0: number;
  rate: number;
}

/** 单个绘制键（transKey 或 charId）的姿态-交叉淡化状态：sig 是上次实际渲染的当前目标
 *  姿态签名（pose+anim+flip），tSec/lastTime 是该姿态最近一次渲染的渲染用相位与
 *  performance.now 时间戳（无数字相位或无时间戳时为 NaN），rate 是同姿态调用间实测并
 *  平滑后的相位速率。prev/blendStart 是进行中的混合快照与开始时间，混合结束即清理。 */
interface TransitionState {
  sig: string;
  pose: string | null;
  anim?: string;
  flip: boolean;
  tSec: number;
  lastTime: number;
  rate: number;
  blendStart: number | null;
  prev: PrevPoseSnapshot | null;
}

export function createActors(deps: {
  model: ModelFramePort;
  model3d?: {
    frameAtSec?: (key: string, tSec: number, w: number, h: number, anim?: string) => HTMLCanvasElement | null;
    has?: (key: string) => boolean;
  } | null;
}): ActorsApi {
  /* ---------- 规范角色注册表：同一人物 = 同一模型家族，姿态是其服装/动画状态 ----------
   * 场景只认人物 id + 姿态名，不再直写 'chars:...' 键：模型拆分或改名时只改这里。
   * 全部姿态键均已在模型清单（tools/render3d/render.ts 的 chars 条目）中建模；
   * bancho/duff 为 2026-12-11 按原作新增的在场角色（主厨/武器商）。 */
  /* 状态决模型、姿态只决同模型上的动画段：同一服装（潜泳 diving / 装备行走 gear /
   * 日常 daily / 帮厨 chef）只有一个状态模型文件，walk 与 stand 是该模型上的两段
   * 动画（见 model3d.animSpecsFor），在注册表里指向同一个键、用 DrawOpts.anim 区分；
   * 正面立绘（*_front）是没有侧面行走几何的朝向状态，头像与正面立绘走它。 */
  const KEYS: Record<string, Record<string, string>> = {
    dave: {
      swim: 'chars:dave_diving',
      walk: 'chars:dave_daily',
      stand: 'chars:dave_daily',
      walkSea: 'chars:dave_gear',
      standSea: 'chars:dave_gear',
      chef: 'chars:dave_chef_front',
      chefWalk: 'chars:dave_chef',
      portrait: 'chars:dave_daily_front',
    },
    ella: { portrait: 'chars:ella_daily', stand: 'chars:ella_daily' },
    collector: { portrait: 'chars:collector_daily', stand: 'chars:collector_daily' },
    kobura: { portrait: 'chars:kobura_daily', stand: 'chars:kobura_daily' },
    smith: { portrait: 'chars:smith_daily', stand: 'chars:smith_daily' },
    elder: { portrait: 'chars:elder_daily', stand: 'chars:elder_daily' },
    customer_a: { portrait: 'chars:customer_a_daily', stand: 'chars:customer_a_daily' },
    customer_b: { portrait: 'chars:customer_b_daily', stand: 'chars:customer_b_daily' },
    customer_c: { portrait: 'chars:customer_c_daily', stand: 'chars:customer_c_daily' },
    bancho: { portrait: 'chars:bancho_daily', stand: 'chars:bancho_daily' },
    duff: { portrait: 'chars:duff_daily', stand: 'chars:duff_daily' },
  };

  /* ---------- 模型帧：只做通道选择，不缓存（Model3D 内部已有帧缓存） ----------
   * 顺序与旧版 frame() 一致：先 deps.model.modelFrame（旧 Game 通道），抛错或
   * 返回假值时再落到 deps.model3d 直取（旧 Model3D.frameAtSec）；两级都拿不到
   * 返回 null 由 draw 静默落占位——KEYS 里个别姿态键尚在补进模型清单，缺
   * 一帧绝不能让场景抛错。 */
  function frame(key: string, w: number, h: number, tSec?: number, anim?: string): HTMLCanvasElement | null {
    if (!key) return null;
    const W = Number(w) > 0 ? Math.round(Number(w)) : 64;
    const H = Number(h) > 0 ? Math.round(Number(h)) : 64;
    const t = tSec == null ? 0 : tSec;
    const MP = deps.model;
    if (MP && typeof MP.modelFrame === 'function') {
      try {
        const cv = MP.modelFrame(key, W, H, t, anim);
        if (cv) return cv;
      } catch { /* model 通道异常时落到 model3d 直取，不让绘制链断裂 */ }
    }
    const M = deps.model3d || null;
    if (M && typeof M.frameAtSec === 'function') {
      try { return M.frameAtSec(key, t, W, H, anim) || null; } catch { return null; }
    }
    return null;
  }

  /* ---------- 几何：锚点即 (x, y) 本身，三种锚只是原点在精灵内的位置不同 ----------
   * topleft：(x,y) 是左上角；center：(x,y) 是精灵中心；feet：(x,y) 是地面点，
   * 精灵底边中心贴在地面上（角色站位用它，脚不漂也不陷）。 */
  function geom(o?: DrawOpts): Geom {
    o = o || {};
    const w = Number(o.w) > 0 ? Number(o.w) : 64;
    const h = Number(o.h) > 0 ? Number(o.h) : 64;
    const x = Number(o.x) || 0;
    const y = Number(o.y) || 0;
    let dx = 0, dy = 0;
    if (o.anchor === 'feet') { dx = -w / 2; dy = -h; }
    else if (o.anchor === 'topleft') { dx = 0; dy = 0; }
    else { dx = -w / 2; dy = -h / 2; } // center 及其它未识别锚一律按中心，防调用方拼错锚名时精灵飞出画面
    return { w, h, ax: x, ay: y, dx, dy };
  }
  /* 精灵中心在画布中的落点（含镜像与旋转换算）：占位矩形和影子都要用它对齐，
   * 保证真图缺失时占位仍站在原地，不因翻面/旋转发生位置跳变。 */
  function spriteCenter(g: Geom, o?: DrawOpts) {
    let cx = g.dx + g.w / 2;
    let cy = g.dy + g.h / 2;
    if (o && o.flip) cx = -cx;
    const rot = o ? (Number(o.rot) || 0) : 0;
    if (rot) {
      const c = Math.cos(rot), s = Math.sin(rot);
      const rx = cx * c - cy * s;
      const ry = cx * s + cy * c;
      cx = rx; cy = ry;
    }
    return { x: g.ax + cx, y: g.ay + cy };
  }
  /* 脚下软影：画在未变换的画布空间（地面方向以屏幕为准，不随精灵旋转/镜像翻转），
   * 两层椭圆叠出柔边；锚点不同影子落点不同——feet 的 (x,y) 本就是地面点，
   * center/topleft 则取精灵底边中心，省得调用方为影子另算一份坐标。 */
  function drawShadow(ctx: CanvasRenderingContext2D, g: Geom, o: DrawOpts) {
    let gx = g.ax, gy = g.ay;
    if (o.anchor === 'center') gy = g.ay + g.h / 2;
    else if (o.anchor === 'topleft') { gx = g.ax + g.w / 2; gy = g.ay + g.h; }
    const rx = Math.max(4, g.w * 0.35);
    const ry = Math.max(2, rx * 0.32);
    ctx.save();
    try {
      if (typeof ctx.ellipse === 'function') {
        ctx.fillStyle = 'rgba(8,18,28,0.12)';
        ctx.beginPath(); ctx.ellipse(gx, gy, rx * 1.3, ry * 1.3, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(8,18,28,0.20)';
        ctx.beginPath(); ctx.ellipse(gx, gy, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
      } else if (typeof ctx.arc === 'function') {
        ctx.save();
        ctx.translate(gx, gy); ctx.scale(1, ry / rx);
        ctx.fillStyle = 'rgba(8,18,28,0.12)';
        ctx.beginPath(); ctx.arc(0, 0, rx * 1.3, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(8,18,28,0.20)';
        ctx.beginPath(); ctx.arc(0, 0, rx, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
    } catch { /* 影子只是装饰，画不成也不能影响本体绘制 */ }
    ctx.restore();
  }

  /* ---------- 统一占位：全游戏唯一的「缺图长相」 ----------
   * 资源还没进模型清单、或 WebGL 不可用时各场景都画到同一种斜切角块并标出
   * 资源短名（如 dave_walk），验收时一眼能看出缺的是哪张、缺图不再是每场景
   * 一套语义配色色块的混战。块体不必旋转：占位时保住标签可读比对齐朝向重要。
   * 轮廓改斜切角（全局管线域 #117/#323）：与玩家面板同一轮廓语言，失败画面本身
   * 不再是圆角异类；缺失类型用 kind 前缀分文案：miss=键不在模型规格里、
   * fail=键在规格里但取帧失败，验收时按文案定位缺口。 */
  type PlaceholderKind = 'miss' | 'fail';
  function cutRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, cut: number) {
    const c = Math.max(0, Math.min(cut, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + c, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w, y + h - c);
    ctx.lineTo(x + w - c, y + h);
    ctx.lineTo(x, y + h);
    ctx.lineTo(x, y + c);
    ctx.closePath();
  }
  function placeholderKindLabel(kind: PlaceholderKind | undefined, key: string): { tag: string; text: string } {
    const short = shortLabel(key);
    if (kind === 'fail') return { tag: '!', text: short ? `取帧失败 ${short}` : '取帧失败' };
    return { tag: '?', text: short };
  }
  function shortLabel(label?: string | null): string {
    if (label == null) return '';
    const parts = String(label).split(/[:/]/);
    return parts[parts.length - 1] || '';
  }
  function drawPlaceholder(
    ctx: CanvasRenderingContext2D, cx: number, cy: number, w: number, h: number,
    label?: string | null, kind?: PlaceholderKind,
  ) {
    if (!ctx) return;
    const W = Number(w) > 0 ? Number(w) : 64;
    const H = Number(h) > 0 ? Number(h) : 64;
    const X = (Number(cx) || 0) - W / 2;
    const Y = (Number(cy) || 0) - H / 2;
    ctx.save();
    try {
      const cut = Math.max(2, Math.min(10, Math.min(W, H) * 0.18));
      cutRectPath(ctx, X, Y, W, H, cut);
      /* 两态配色分文案（#323）：miss 蓝灰=?、fail 暗红边=!，
       * 同一形状两种色让验收截图无需读字也能分出缺口性质。 */
      if (kind === 'fail') {
        ctx.fillStyle = 'rgba(125,55,55,0.55)';
        ctx.strokeStyle = 'rgba(255,170,160,0.95)';
      } else {
        ctx.fillStyle = 'rgba(80,115,140,0.55)';
        ctx.strokeStyle = 'rgba(170,200,225,0.9)';
      }
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.stroke();
      const named = placeholderKindLabel(kind, label || '');
      let text = named.text;
      if (text) {
        ctx.font = '10px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(235,244,252,0.95)';
        /* 块太窄时标签会溢到块外且互相重叠：先量宽再逐字截断加省略号，
         * measureText 不可用（极简宿主）时就原样直写，缺图提示优先于截断。 */
        try {
          if (typeof ctx.measureText === 'function' && W > 16) {
            while (text.length > 2 && ctx.measureText(text).width > W - 8) {
              text = text.slice(0, -1);
            }
            if (text !== named.text) text += '…';
          }
        } catch { /* 量宽失败保持原标签 */ }
        ctx.fillText(text, Math.round((Number(cx) || 0)), Math.round((Number(cy) || 0)) + 0.5);
      }
    } catch { /* 占位是最后兜底，它自己再失败只能放弃本帧，不抛错打断场景 */ }
    ctx.restore();
  }

  /* ---------- 真图落笔：变换、镜像、旋转、透明度、像素粒度全收在这里 ----------
   * 锚点先平移到原点，旋转绕锚点转、镜像绕锚点竖轴翻，然后在局部坐标画图，
   * 于是任意锚点/朝向的组合都不用调用方再推公式。save/restore 包住整段且在
   * finally 里恢复平滑开关，保证任何一条失败路径都不漏出变换或透明度污染
   * 后续绘制——此前各场景手抄实现正是常在早退路径上漏 restore 的来源。 */
  function paint(
    ctx: CanvasRenderingContext2D,
    im: any,
    g: Geom,
    o: DrawOpts,
  ): boolean {
    let prevSmoothing = false;
    let hasPrevSmoothing = false;
    try {
      if (typeof ctx.imageSmoothingEnabled !== 'undefined') {
        prevSmoothing = ctx.imageSmoothingEnabled;
        hasPrevSmoothing = true;
      }
    } catch { /* 读不到就只靠 save/restore，本来也应够 */ }
    let saved = false;
    try {
      ctx.save(); saved = true;
      if (o.alpha != null) {
        const a = Number(o.alpha);
        ctx.globalAlpha = isNaN(a) ? 1 : Math.max(0, Math.min(1, a));
      }
      /* 像素观感默认开：关平滑防缩放糊边；调用方显式 pixel:false（高清帧/
       * 需要平滑缩放的图标）才开平滑。 */
      ctx.imageSmoothingEnabled = o.pixel === false;
      ctx.translate(Math.round(g.ax), Math.round(g.ay));
      if (o.rot) ctx.rotate(Number(o.rot) || 0);
      /* 前倾挤压只压纵向：餐厅餐品图标向观众俯视倾斜时盘面保持宽度、
       * 纵深缩短（挤压率 = cos(前倾角)）。与 rot 叠加时先转后压，挤压轴
       * 随平面朝向一起转，餐盘像在桌面上斜放一样成立。 */
      if (o.squashY != null) {
        const sy = Number(o.squashY);
        if (!Number.isNaN(sy) && sy > 0 && sy < 1) ctx.scale(1, sy);
      }
      if (o.flip) ctx.scale(-1, 1);
      const dx = Math.round(g.dx), dy = Math.round(g.dy);
      const dw = Math.max(1, Math.round(g.w)), dh = Math.max(1, Math.round(g.h));
      const sw = im.naturalWidth || im.width || dw;
      const sh = im.naturalHeight || im.height || dh;
      let drewPx = false;
      if (o.pixel !== false) {
        /* 像素粒度通道（旧 Game.drawPixelated）：返回 true 表示已由该通道落笔。 */
        const MP = deps.model;
        if (MP && typeof MP.drawPixelated === 'function') {
          try {
            drewPx = !!MP.drawPixelated(ctx, im, 0, 0, sw, sh, dx, dy, dw, dh);
          } catch { drewPx = false; }
        }
      }
      if (!drewPx) ctx.drawImage(im, dx, dy, dw, dh);
      return true;
    } catch {
      return false;
    } finally {
      if (saved) ctx.restore();
      if (hasPrevSmoothing) {
        try { ctx.imageSmoothingEnabled = prevSmoothing; } catch { /* 宿主不给写就靠 restore 兜底 */ }
      }
    }
  }

  function draw(ctx: CanvasRenderingContext2D, key: string, o?: DrawOpts): boolean {
    if (!ctx || !key) return false;
    o = o || {};
    const g = geom(o);
    if (o.shadow) drawShadow(ctx, g, o);
    /* 只走模型帧：取不到帧（无 WebGL、无规格或渲染失败）直接落占位，不再回退位图源。 */
    const modelCv = frame(key, g.w, g.h, o.tSec, typeof o.anim === 'string' ? o.anim : undefined);
    if (modelCv && paint(ctx, modelCv, g, o)) return true;
    /* 占位类型分诊（#323）：键已在规格里但取帧败记 fail；键不在规格里记 miss。 */
    let hasSpec = false;
    try { hasSpec = !!(deps.model3d && typeof deps.model3d.has === 'function' && deps.model3d.has(key)); } catch { hasSpec = false; }
    const kind: PlaceholderKind = hasSpec ? 'fail' : 'miss';
    const c = spriteCenter(g, o);
    drawPlaceholder(ctx, c.x, c.y, g.w, g.h, key, kind);
    return false;
  }

  /* ---------- 角色入口：人物 id + 姿态 → 注册表键 → 统一管道 ----------
   * 姿态缺失或该键暂无模型时依次退到 stand、portrait，退无可退才由 draw
   * 落占位；未知人物不存在于注册表，直接以人物 id 为标签画占位，让新加的
   * 人物在接进注册表之前也能在画面上被定位（而不是调用方拿到静默空白）。 */
  function renderCharPose(ctx: CanvasRenderingContext2D, charId: string, pose: string | null, o: DrawOpts): boolean {
    const entry = KEYS[charId];
    if (!entry) {
      const g = geom(o);
      const c = spriteCenter(g, o);
      drawPlaceholder(ctx, c.x, c.y, g.w, g.h, String(charId ?? ''), 'miss');
      return false;
    }
    /* 状态选模型（查注册表键）、姿态只在本模型上选动画段：姿态名里的 walk/stand
     * 词直接映射到该状态模型声明的同名动画（见 render 清单 anims 与 animSpecsFor），
     * 没声明该段的模型在取帧层自动回落首段，所以新加姿态不会串到别的模型。 */
    const animOf = (pname: string | null): string | undefined => {
      if (typeof o.anim === 'string' && o.anim) return o.anim;
      if (!pname) return undefined;
      if (/stand/i.test(pname)) return 'stand';
      if (/walk/i.test(pname)) return 'walk';
      return undefined;
    };
    let key: string | null = null;
    if (pose != null && entry[pose]) key = entry[pose];
    if (!key && entry.stand) key = entry.stand;
    if (!key && entry.portrait) key = entry.portrait;
    if (!key) {
      const g2 = geom(o);
      const c2 = spriteCenter(g2, o);
      drawPlaceholder(ctx, c2.x, c2.y, g2.w, g2.h, charId, 'miss');
      return false;
    }
    return draw(ctx, key, { ...o, anim: animOf(pose) });
  }

  /* ---------- 姿态切换交叉淡化 + stand 相位错开 ----------
   * walk 与 stand 是同一模型的两种静态几何，直接互换会在停步瞬间跳变；
   * 调用方传 transition:true 时，本包装层对比本次姿态签名与上次渲染
   * 签名，变化时在 150ms 内先画上一姿态（透明度递减、相位按切换前
   * 实测速率外推）再画新姿态（透明度递增），把跳变摊成一次快速沉降。
   * stand 相位按 charId 确定性错开一轮呼吸周期内的偏移量，使同画面
   * 多个 NPC 不再齐步呼吸；walk 相位由场景按位移给，保持不动。 */
  const transStates = new Map<string, TransitionState>();
  function standPhaseOffset(charId: string): number {
    let h = 0;
    for (let i = 0; i < charId.length; i++) h = (h * 31 + charId.charCodeAt(i)) >>> 0;
    return (h % 2800) / 1000; // [0, 2.8) 秒，与待机呼吸周期等宽
  }
  function drawCharacter(ctx: CanvasRenderingContext2D, charId: string, pose: string | null, o?: DrawOpts): boolean {
    if (!ctx) return false;
    o = o || {};
    const anim: string | undefined = (typeof o.anim === 'string' && o.anim) ? o.anim
      : (/stand/i.test(pose || '') ? 'stand' : (/walk/i.test(pose || '') ? 'walk' : undefined));
    const flip = !!o.flip;
    let tSecEff = typeof o.tSec === 'number' ? o.tSec : undefined;
    if (anim === 'stand' && tSecEff != null) tSecEff = tSecEff + standPhaseOffset(charId);
    const effOpts: DrawOpts = { ...o, tSec: tSecEff, anim };
    const tkey = (typeof o.transKey === 'string' && o.transKey) ? o.transKey : charId;
    const now = typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : NaN;
    const sig = `${pose || ''}|${anim || ''}|${flip ? 1 : 0}`;
    let st = transStates.get(tkey);
    /* 同姿态连续调用时实测相位速率（tSec 秒/真实秒），供切换后外推上一姿态；
     * 姿态已变化的这一帧不参与更新，保留切换前的速率给快照使用。 */
    if (st && st.sig === sig && tSecEff != null && isFinite(st.tSec) && isFinite(now) && isFinite(st.lastTime)) {
      const dtR = (now - st.lastTime) / 1000;
      if (dtR > 0.03) {
        const r = (tSecEff - st.tSec) / dtR;
        if (r >= 0 && r <= 3) st.rate = st.rate * 0.5 + r * 0.5;
      }
    }
    if (o.transition && st && st.sig !== sig && isFinite(now) && isFinite(st.lastTime) && now - st.lastTime < 1000) {
      st.prev = {
        pose: st.pose, anim: st.anim, flip: st.flip,
        tSec0: isFinite(st.tSec) ? st.tSec : 0, rate: st.rate,
      };
      st.blendStart = now;
    }
    let result: boolean;
    const baseAlpha = typeof o.alpha === 'number' ? o.alpha : 1;
    if (o.transition && st && st.prev && st.blendStart != null && isFinite(now)) {
      const k = Math.min(1, (now - st.blendStart) / 150);
      if (k < 1) {
        try {
          renderCharPose(ctx, charId, st.prev.pose, {
            ...effOpts, anim: st.prev.anim, flip: st.prev.flip,
            alpha: baseAlpha * (1 - k), shadow: false,
            tSec: st.prev.tSec0 + st.prev.rate * ((now - st.blendStart) / 1000),
          });
        } catch { /* 混合层失败不影响当前姿态落笔 */ }
        result = renderCharPose(ctx, charId, pose, { ...effOpts, alpha: baseAlpha * k });
      } else {
        st.prev = null; st.blendStart = null;
        result = renderCharPose(ctx, charId, pose, effOpts);
      }
    } else {
      result = renderCharPose(ctx, charId, pose, effOpts);
    }
    const rate = st ? st.rate : 1;
    transStates.set(tkey, {
      sig, pose, anim, flip,
      tSec: tSecEff != null ? tSecEff : NaN,
      lastTime: now, rate,
      blendStart: st ? st.blendStart : null,
      prev: st ? st.prev : null,
    });
    while (transStates.size > 64) {
      const first = transStates.keys().next().value as string;
      if (first === tkey) break;
      transStates.delete(first);
    }
    return result;
  }

  function drawIcon(ctx: CanvasRenderingContext2D, key: string, x: number, y: number, size: number, tSec?: number, flip?: boolean): boolean {
    const s = Number(size) > 0 ? Number(size) : 64;
    return draw(ctx, key, { x, y, w: s, h: s, tSec, flip, anchor: 'topleft' });
  }

  /* ---------- 头像名映射：ui.js/ui2.js 各有一份且已不一致，收敛到这一份 ----------
   * 规则顺序即优先级：先匹配具体人名，再匹配称谓——「戴夫船长」应给戴夫而
   * 不是可布拉，所以 dave|戴夫 必须压在 老板|船长 组之前。匹配不到返回 null，
   * 由调用方按「数据图标 / 字母圆」原有兜底处理，绝不臆造一张猜测头像。 */
  const PORTRAIT_RULES: Array<[RegExp, string]> = [
    [/戴夫|dave/i, 'chars:dave_daily_front'],
    [/艾拉|ella/i, 'chars:ella_daily'],
    [/催债/, 'chars:collector_daily'],
    [/班乔|bancho/i, 'chars:bancho_daily'],
    [/达飞|duff/i, 'chars:duff_daily'],
    [/可布拉|柯布拉|kobura|cobra|老板|船长|店长|boss/i, 'chars:kobura_daily'],
    [/铁匠|smith/, 'chars:smith_daily'],
    [/村长|长老|elder/, 'chars:elder_daily'],
  ];
  function portraitKeyForName(name: string | null | undefined): string | null {
    if (typeof name !== 'string' || !name) return null;
    for (let i = 0; i < PORTRAIT_RULES.length; i++) {
      if (PORTRAIT_RULES[i][0].test(name)) return PORTRAIT_RULES[i][1];
    }
    return null;
  }
  /* 注册表里全部键的集合：portraitUrl 判「入参本身是不是规格键」时，
   * 模型清单尚未扩充的键（如 chars:ella_daily）has() 会返回 false，但它仍是键、
   * 不该被当人名拿去做正则匹配。 */
  const registryKeys: Record<string, boolean> = {};
  (function collectKeys() {
    for (const id in KEYS) {
      if (!Object.prototype.hasOwnProperty.call(KEYS, id)) continue;
      const entry = KEYS[id];
      for (const pose in entry) {
        if (Object.prototype.hasOwnProperty.call(entry, pose)) registryKeys[entry[pose]] = true;
      }
    }
  })();

  function portraitUrl(keyOrName: string | null | undefined, size?: number): string | null {
    const S = Number(size) > 0 ? Math.round(Number(size)) : 96;
    let key: string | null | undefined = keyOrName;
    const M = deps.model3d || null;
    let isSpecKey = false;
    if (typeof key === 'string' && key) {
      /* 带命名空间冒号的串按规格键对待（如 ui:sushi_nigiri），哪怕模型还没
       * 进清单；注册表键同理。剩下的人名/称谓才走名字映射。 */
      if (key.indexOf(':') >= 0 || registryKeys[key]) isSpecKey = true;
      else if (M && typeof M.has === 'function') {
        try { isSpecKey = !!M.has(key); } catch { isSpecKey = false; }
      }
    }
    if (!isSpecKey) key = portraitKeyForName(keyOrName);
    if (!key) return null;
    /* 头像取相位 0 的静态模型帧：对话框头像不需要动画，静态帧还能命中模型位图
     * 缓存、避免每次开对话都重渲染一张动画帧。 */
    let cv: HTMLCanvasElement | null = null;
    if (M && typeof M.frameAtSec === 'function') {
      try { cv = M.frameAtSec(key, 0, S, S); } catch { cv = null; }
    }
    if (!cv) cv = frame(key, S, S, 0);
    if (cv && typeof cv.toDataURL === 'function') {
      try {
        const url = cv.toDataURL('image/png');
        if (url) return url;
      } catch { /* 画布被污染等异常时返回 null，由调用方走字母兜底 */ }
    }
    return null;
  }

  const api: ActorsApi = {
    KEYS,
    frame,
    draw,
    drawCharacter,
    drawIcon,
    portraitKeyForName,
    portraitUrl,
    drawPlaceholder,
  };
  return api;
}
