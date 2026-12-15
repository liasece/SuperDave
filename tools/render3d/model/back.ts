/**
 * back.ts — 俯视背面角色（陆地农场戴夫）：复用正面 person 骨架整圈转 π，
 * 朝向从朝相机转为背对相机，与 dailyFront 同源同档案，只差朝向与强制草帽。
 *
 * 为什么不直接复用 person/casual：陆地农场是等距俯视院落，玩家朝向屏幕
 * 深处时观众看到的必须是后脑与后背，正面模型的脸与开襟会整张朝向观众，
 * 读成「转身对着镜头走路」；而侧面 casual 在等距面里又与地块投影错位。
 * 所以背面是独立 kind（back）独立状态（landFarm），动画契约与 person 同名
 * （head/torso/armL/armR/legL/legR），scene.ts 里 style='back' 与 'person'
 * 共用同一套行走分支，walk 段双腿绕 X 前后摆在背向投影里仍是纵深方向的迈步，
 * 读法不变。
 *
 * 背面可读面只有三样：草帽帽冠与帽带、短发后脑壳、衬衫后背（无开襟无领口 V）。
 * 草帽用 straw 帽型（buildHeadGroup 的 straw 分支）并压低发壳，让后脑读作
 * 「帽子后沿 + 后颈」；背包不加：person.ts 里 pack 是 duff 专属（后侧 -Z 的
 * 小背包），戴夫背面不再套用别人的附件，转 π 后背面的识别全靠草帽檐与发壳。
 */
import { buildPerson } from './person.ts';

export function buildBack(p: any = {}, opts: any = {}) {
  const effOpts: any = { ...opts };
  /* 帽型强制 straw：背面唯一需要读出的头部附件；调用方误传 cap/chefLow
   * 时以背面语义为准，不让厨房帽在田里出现。 */
  effOpts.hat = 'straw';
  /* 转身后观众看到的是躯干背面：openShirt 的前襟三角贴件在背面不可见且
   * 会在转身后的轮廓上露边，所以背面统一走 plain top（同色实背）。
   * 清单条目已按此口径登记 outfit:'top'，这里再兜一层防误传。 */
  if (effOpts.outfit === 'openShirt') effOpts.outfit = 'top';
  const g = buildPerson(p, effOpts);
  g.rotation.y = Math.PI;
  if (opts.farmhand) {
    // 工人朝各自的苗床侧身，只有肩膀与前臂前探。腿组以髋为原点，整条旋转会把脚抬离田埂。
    g.rotation.y += opts.farmhand*.822;
    for(const side of ['L','R']){
      const arm=g.getObjectByName('arm'+side);
      if(arm)arm.rotation.x-=side==='L'?.62:.38;
    }
    const head=g.getObjectByName('head');
    if(head)head.rotation.x=.229;
  }
  return g;
}
