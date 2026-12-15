import { WORLD_H, FLOOR_H, CHESTS, PLATFORMS, SHARDS, SCROLL, VENTS } from '../../../data/reef.ts';

const aspect = {
  bloom_0:.59, bloom_1:.56, bloom_2:.74, bloom_3:.57, arch:.8, staghorn:.8, brain:.55, table:.6, fan:1.03, tubesponge:.95, anemone:.58, glowcoral:.9,
  kelp:1.52, seagrass:.71, broadleaf:.98, tubeworms:1.01, glowalgae:.98, conch:.64, scallop:.62,
  starfish:.26, wreck:.683, whale:.3, vent:2.7, anchor:1.18, statue:.6,
};
type Kind=keyof typeof aspect;
interface Plant {kind:Kind; x:number; y:number; w:number}
export interface ReefInstance extends Plant {
  h:number; flip:boolean; phase:number; seed:number; depthShade:number;
}

export const LANDMARKS: Plant[] = [
  {kind:'wreck',x:2016,y:2820,w:410},
  {kind:'anchor',x:5350,y:1800,w:118},
  {kind:'statue',x:2750,y:740,w:182},
  {kind:'whale',x:5300,y:2840,w:448},
  {kind:'arch',x:1120,y:760,w:221},
  ...VENTS.map(v=>({kind:'vent' as const,...v,w:96})),
];

const gardens: Kind[][] = [
  ['bloom_0','bloom_1','bloom_2','table','anemone','seagrass','tubesponge','staghorn'],
  ['kelp','bloom_2','bloom_1','staghorn','table','seagrass','anemone','broadleaf'],
  ['bloom_1','bloom_0','bloom_3','tubeworms','table','seagrass','brain','tubesponge'],
  ['bloom_3','bloom_1','glowcoral','glowalgae','tubeworms','anemone','seagrass','brain'],
];
const small: Kind[]=['conch','scallop','starfish'];

// 每簇从一个主株向两侧降低。位置随机数按台面独立生成，增加一块石台不改变别处的布景或鱼群。
export function buildGardens() {
  const instances: ReefInstance[]=[];
  const reserved=[...LANDMARKS,...[...CHESTS,...SHARDS,SCROLL].map(p=>({...p,w:146}))];
  for (const p of PLATFORMS) {
    let seed=(p.cx*7183+p.ty*3433)>>>0;
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
    const left=p.cx-p.w/2;
    const add=(kind:Kind,x:number,w:number,sink:number,explicit=false)=>{
      if(!explicit && (x<left+12 || x>left+p.w-12 ||
        reserved.some(r=>r.y===p.ty && Math.abs(r.x-x)<(w*.78+r.w)/2))) return;
      // 取景会给模型保留 12% 留白，扣掉下沿留白来定位根部。
      const h=Math.round(w*aspect[kind]);
      instances.push({kind,x,y:p.ty+Math.round(h*.054)+Math.min(sink,7),w,h,flip:rand()>.5,
        phase:rand(),seed,depthShade:Math.min(1,Math.max(0,(p.ty-1580)/2900))});
    };
    for(const m of LANDMARKS) if(m.y===p.ty && Math.abs(m.x-p.cx)<p.w/2) add(m.kind,m.x,m.w,9,true);
    if (p.ty===438) {
      add('bloom_1',3220,221,5); add('bloom_0',3360,155,7);
      add('bloom_2',3406,76,7); add('tubesponge',3318,46,8);
      add('seagrass',3619,47,7); add('bloom_0',3632,49,7);
    }
    const palette=gardens[p.ty>2450?3:p.ty>1420?2:p.cx<2900?1:0];
    const groups=Math.max(2,Math.round(p.w/188));
    for(let n=0;n<groups;n++) {
      const x=left+(n+.21+rand()*.58)*p.w/groups;
      const size=p.kind==='ledge'?80:rand()>.42?125:161;
      const dominant=palette[(n+Math.floor(rand()*2))%3];
      const side=rand()>.5?1:-1;
      add(dominant,x,size,6);
      add(palette[Math.floor(rand()*3)],x-54*side,76,9);
      add(palette[3+Math.floor(rand()*5)],x+46*side,rand()>.5?52:66,9);
      add(palette[Math.floor(rand()*palette.length)],x+16*side,44,12);
      if(rand()>.28) add('seagrass',x-76*side,32,9);
    }
    for(let i=0;i<p.w/56;i++) add(small[Math.floor(rand()*3)],left+rand()*p.w,rand()>.5?24:16,10);
  }
  // 沟底的两束珊瑚夹住石拱入口，给返程留下可辨认的参照。
  for(const [index,x] of [3760,3820,3880,4230,4280,4360,4420].entries()) {
    const kind=index%2?'bloom_3':'glowalgae';
    const w=index%2?126:59;
    instances.push({kind,x,y:WORLD_H-FLOOR_H+5,w,h:Math.round(w*aspect[kind]),
      flip:x>4100,phase:index*.32,seed:x,depthShade:1});
  }
  return instances.sort((a,b)=>b.h-a.h);
}
