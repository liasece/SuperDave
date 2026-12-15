import type { Acceptance, CompletedEntry } from './quests.ts';

export function acceptanceNotice({ status, name }: Acceptance): [message: string, type: string] {
  switch (status) {
    case 'done': return ['这个委托已经完成了', 'info'];
    case 'missing': return ['任务数据缺失，暂时接不了这个委托', 'bad'];
    case 'active': return ['「' + name + '」正在进行中', 'info'];
    case 'accepted': return ['接下委托：' + name, 'good'];
  }
}

export function completionText(entry: CompletedEntry) {
  const { reward } = entry;
  const parts: string[] = [];
  if (reward.cash) parts.push('+' + reward.cash.toLocaleString() + ' 円');
  if (reward.trust) parts.push('+' + reward.trust + ' 信任');
  if (reward.unlock) parts.push('解锁 ' + [reward.unlock].flat().join('/'));
  return '任务完成：' + entry.name + (parts.length ? '（' + parts.join(' · ') + '）' : '');
}
