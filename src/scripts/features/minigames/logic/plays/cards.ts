import type { Play, PlayContext, CardsState } from '../../model/plays.ts';
import { W, H } from '../../model/config.ts';

export function createCards({ round, endGame }: PlayContext): Play<'flip'> {
  const state: CardsState = { control: 'flip', cards: [] };

  const icons = [
    'fish:sardine', 'fish:clownfish', 'fish:csv_seahorse', 'fish:pufferfish',
    'fish:crab', 'fish:jellyfish', 'fish:mackerel', 'fish:greatwhite',
  ];
  const deck = icons.concat(icons);
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(round.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  const cols = 4, rows = 4, cw = 140, ch = 120, gx = (W - cols * cw) / (cols + 1), gy = (H - rows * ch) / (rows + 1);
  for (let i = 0; i < deck.length; i++) {
    const c = i % cols, r = Math.floor(i / cols);
    state.cards.push({ icon: deck[i], x: gx + c * (cw + gx), y: gy + r * (ch + gy), w: cw, h: ch, flipped: false, matched: false });
  }

  type Card = CardsState['cards'][number];
  let first: Card | null = null;
  let mismatch: { a: Card; b: Card; remaining: number } | null = null;

  // 翻牌等待使用本局时钟。暂停会冻结倒计时，离场不会留下能改动下一局的定时器。
  function update(dt: number) {
    if (!mismatch) return;
    mismatch.remaining -= dt;
    if (mismatch.remaining > 0) return;
    mismatch.a.flipped = mismatch.b.flipped = false;
    mismatch = null;
  }

  function click(x: number, y: number) {
    if (mismatch) return;
    const hit = state.cards.find(c => !c.flipped && !c.matched &&
      x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h);
    if (!hit) return;
    hit.flipped = true;
    if (!first) {
      first = hit;
      return;
    }
    if (first.icon === hit.icon) {
      first.matched = hit.matched = true;
      round.score += 25;
      if (state.cards.every(c => c.matched)) endGame(true);
    } else mismatch = { a: first, b: hit, remaining: .98 };
    first = null;
  }

  return {
    state, update,
    click,
    debug() { return { cards: state.cards.map(card => ({ ...card })) }; },
  };
}
