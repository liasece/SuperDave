import type { DrawingPorts, SceneView } from '../../../support/ports.ts';
import type { NpcSpot, PlayerState } from '../contracts.ts';
import type { VillageQueries } from '../model/queries.ts';
import type { VillageSession } from '../model/session.ts';
import type { VillageBrushes } from './brushes.ts';

export function createVillagePeople(
  village: SceneView<VillageSession>,
  deps: Pick<DrawingPorts, 'actors'>,
  queries: VillageQueries,
  brushes: VillageBrushes,
) {
  const { depthScale, clamp, npcMark } = queries;
  const { roundRect, text } = brushes;

  function drawNpc(ctx: CanvasRenderingContext2D, npc: NpcSpot, isNear: boolean) {
    const s = depthScale(npc.y);
    /* #77 待机生命感（纯参数）：呼吸缩放 + 低频 bob 合成；每约 14s 有一段
     * 1.0s 伸懒腰（轻微拉高、上浮），相位按 x 错开避免全村同步。
     * 玩家进入 220px 时身体轻微朝向玩家倾斜并抬头（上浮 3px）：
     * 头顶标记与名字不跟随，倾斜只作用于本体精灵——正面精灵镜像会变假侧面，
     * 故不翻转，只做平移倾斜，这是城市场景下的程序化近似。 */
    const phase = npc.x * 0.01;
    const breath = 1 + 0.015 * Math.sin(village.t * 0.9 + phase);
    const stretchCyc = ((village.t * 0.07 + phase * 0.13) % 1 + 1) % 1;
    const stretch = stretchCyc < 0.07 ? Math.sin(stretchCyc / 0.07 * Math.PI) : 0;
    let leanX = 0;
    let headLift = 0;
    if (village.player) {
      const dxp = village.player.x - npc.x;
      const distP = Math.hypot(dxp, (village.player.y - npc.y) * 0.7);
      if (distP < 220) {
        const k = 1 - distP / 220;
        leanX = clamp(dxp / 220, -1, 1) * 4 * k;
        headLift = 3 * k;
      }
    }
    const bob = Math.sin(village.t * 1.1 + phase) * 2 - stretch * 4 - headLift;

    /* 交互高亮：脚下的光圈，靠近才出现，避免场景到处发光 */
    if (isNear) {
      ctx.strokeStyle = 'rgba(255,209,102,0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(npc.x, npc.y + 4, 34 * s, 10 * s, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    /* 尺寸沿用旧 90s x 176s（深度 s 缩放，视觉高约 151-190px）：宽高比贴源图
     * 帧，模型帧与 SVG 回退同高；与戴夫 120s x 160s 同属一个高度家族。锚 feet 直接把底边
     * 贴在 npc.y+4s（旧代码是「中心上移 84s」近似，脚底略高 4s px，改锚后站位
     * 反而更齐）；bob 与 leanX 折进 opts（bob 进 y、leanX 的倾斜意图只做平移，
     * 与旧实现一致不真旋转）。呼吸和伸懒腰只改变脚底锚点上方的显示比例，
     * 保持三维取景尺寸不变，避免呼吸时频繁创建仅差一像素的模型帧。 */
    // NPC 与戴夫（drawPlayer）如今同走 Actors 的统一管道：NPC 站姿、
    // 正面朝向（建模已改正面），不按玩家位置左右镜像，镜像会把正面转成左右
    // 翻转的假侧面——缺图时由 Actors 落到统一占位，不再拼像素配色。t 传场景
    // 时钟 t，站姿模型相位只在呼吸节律上动，不抢 #77 的 breath。
    if (deps.actors && typeof deps.actors.drawCharacter === 'function') {
      /* 人物取 npc.char（数据表声明的人物 id），npc.id 只管面板/小屋逻辑：
       * 两者分开后，将来数据里 id 与 char 不一致时画的仍是数据指定的人物。 */
      deps.actors.drawCharacter(ctx, npc.char || npc.id, 'stand', {
        x: npc.x + leanX,
        y: npc.y + 4 * s + bob,
        w: 90 * s,
        h: 176 * s,
        squashY: breath * (1 + stretch * 0.03),
        anchor: 'feet',
        tSec: village.t,
        flip: false,
      });
    }
    /* Actors 不可用时直接不画本体（只剩名字/标记）也不抛错：走到这里
     * 只说明宿主没注入 Actors，留白比再画一个色块小人更利于发现管线断链。 */
    drawNpcBubble(ctx, npc, s, bob);

    /* 头顶标记：有可接任务或无人机就绪时给一个「!」 */
    const mark = npcMark(npc);
    if (mark) {
      const my = npc.y - 128 * s + bob;
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(npc.x - 3, my - 22, 6, 14);
      ctx.fillRect(npc.x - 3, my - 4, 6, 5);
    }

    roundRect(ctx,npc.x-67,npc.y+7,134,npc.role ? 48 : 28,9);
    ctx.fillStyle=isNear?'#15525bf5':'#0d223ad9';
    ctx.fill();
    text(ctx, npc.name, npc.x, npc.y + 27, 17, '#fff3c6', 'center', 'bold');
    if (npc.role) text(ctx, npc.role, npc.x, npc.y + 46, 14, '#b9f7f2', 'center');
  }

  /* #78 气泡：openPanel 时把首行说明同步到当前 NPC 头顶，按 bornAt 逐字长出；
   * 头像点头近似为气泡轻点（y 随说话节律小幅起伏）。面板打开时场景仍在
   * 背景渲染，所以气泡可见；关面板即清，不会与下一位 NPC 串台。 */
  function drawNpcBubble(ctx: CanvasRenderingContext2D, npc: NpcSpot, s: number, bob: number) {
    if (!village.dialogBubble || village.dialogBubble.npcId !== npc.id) return;
    const age = Math.max(0, village.t - village.dialogBubble.bornAt);
    const shown = village.dialogBubble.text.slice(0, Math.min(village.dialogBubble.text.length, 2 + Math.floor(age * 11)));
    if (!shown) return;
    const nod = Math.sin(age * 4) * 1.5;
    const bx = npc.x + 58 * s;
    const by = npc.y - 150 * s + bob + nod;
    const bw = Math.min(260, 44 + shown.length * 10);
    const bh = 40;
    ctx.save();
    ctx.globalAlpha = 0.96;
    roundRect(ctx, bx - bw / 2, by - bh / 2, bw, bh, 12);
    ctx.fillStyle = 'rgba(10,38,48,0.94)';
    ctx.fill();
    ctx.strokeStyle = '#7fd1c7';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(bx - bw / 2 + 14, by + bh / 2 - 2);
    ctx.lineTo(bx - bw / 2 + 2, by + bh / 2 + 12);
    ctx.lineTo(bx - bw / 2 + 38, by + bh / 2 - 2);
    ctx.closePath();
    ctx.fillStyle = 'rgba(10,38,48,0.94)';
    ctx.fill();
    text(ctx, shown, bx, by + 6, 13, '#eaf7fb', 'center');
    ctx.restore();
  }

  function drawPlayer(ctx: CanvasRenderingContext2D, p: PlayerState) {
    const s = depthScale(p.y);
    /* 与 NPC 同走 Actors 统一管道（模型帧 → SVG → 统一占位），删除了原
     * fillRect 程序化小人：同一模型家族在各场景里同宽高、同朝向，单独画只会和
     * NPC、据点里的戴夫悄悄分叉。姿势按当帧是否前进选：前进时 w 的脚步相位
     * 由 p.walk（update 只按钳位后真实位移以新步态标定累积、停步即冻结）付给 walkSea，
     * 因此停下瞬间相位停在哪张帧就停在哪张，不会在原地 march；站定时换静态
     * standSea 并把场景时钟 t 喂给它呼吸。moving 来自 update 用帧前帧后坐标
     * 差算的实际位移，按键抵墙钳位后位移为零便也停步（见 update）。
     * 尺寸取据点日常戴夫同一的 120s x 160s：宽高比（0.75）与模型/SVG 源图一致，
     * 模型帧按框适配入画时字形高度与 SVG 回退整图绘制才同高；与 NPC 的 90s x
     * 176s 同属 160-176s 高度家族、同乘 depthScale s，村里纵深移动时不忽大忽小。
     * 旧色块图形高约 100s 是矮压缩小，与 NPC 并排会缩一号，故随这次统一一并拉齐。
     * 锚 feet 把底边贴在 p.y+4，与原影子椭圆同落点；原色块人随 bob 上下浮动
     * 用在这里会让脚离地，所以起伏改走模型相位而非整只平移。flip 沿用
     * diving 的极性：模型朝左，前进方向朝右（facing>0）才翻转。 */
    const moving = !!p.moving;
    const pose = moving ? 'walkSea' : 'standSea';
    const tSec = moving ? p.walk : village.t;
    if (deps.actors && typeof deps.actors.drawCharacter === 'function') {
      deps.actors.drawCharacter(ctx, 'dave', pose, {
        x: p.x,
        y: p.y + 4,
        w: 120 * s,
        h: 160 * s,
        anchor: 'feet',
        flip: p.facing > 0,
        tSec: tSec,
        transition: true,
        shadow: true,
      });
    }
    /* Actors 不可用时不画本体、留白即可：走到这里只说明宿主管道断链，
     * 画回色块小人反而掩盖故障。 */
  }

  function drawParticles(ctx: CanvasRenderingContext2D) {
    for (const p of village.particles) {
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  return { drawParticles, drawNpc, drawPlayer };
}

export type VillagePeople = ReturnType<typeof createVillagePeople>;
