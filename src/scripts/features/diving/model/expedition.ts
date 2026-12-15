type Point={x:number;y:number};
export const SITES=[
  {name:'晨光花园', x:4250, y:432},
  {name:'热泉烟囱', x:5060, y:1580},
  {name:'沉船湾', x:2016, y:2610},
  {name:'鲸落谷', x:5300, y:2680},
];
export const BONUS=4500, AIR=18;

export function visitSite(found:Set<number>,player:Point) {
  const index=SITES.findIndex((p,i)=>!found.has(i) && Math.hypot(p.x-player.x,p.y-player.y)<92);
  if(index<0) return null;
  found.add(index);
  return {name:SITES[index].name,bonus:found.size===SITES.length ? BONUS : 0};
}

export const SAMPLE_RADIUS = 115, SAMPLE_TIME = 1.5;
