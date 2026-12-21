import { TradeField, type Trade } from './TradeField';

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumSignificantDigits: 3 });

function describe(t: Trade) {
  const at = new Date(2000, 0, 1, 9, 30 + Math.floor(t.minutes));
  const time = at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const gap = Math.round(t.strikeGap * 100);
  const ratio = t.volumeRatio >= 10 ? Math.round(t.volumeRatio) : t.volumeRatio.toFixed(1);
  return {
    title: `${money.format(t.dollars)} trade at ${time}`,
    detail: `Strike ${Math.abs(gap)}% ${gap < 0 ? 'below' : 'above'} the share price, ${t.days} ${t.days === 1 ? 'day' : 'days'} to expiry. Volume is ${ratio}x open interest.`,
    rank: `Simulated. Ranked ${t.rank} of 2,000 for how unusual it is.`,
  };
}

/** Connects the field to the page around it. Throws if WebGL2 is missing. */
export function mount(root: HTMLElement) {
  const canvas = root.querySelector('canvas')!;
  const card = root.querySelector<HTMLElement>('[data-card]')!;
  const live = root.querySelector<HTMLElement>('[data-live]')!;
  const [title, detail, rank] = card.querySelectorAll('p');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let shown = 0;

  const field = new TradeField(canvas, {
    flagged: Number(root.dataset.flagged),
    still,
    onInspect(trade, x, y, ring, byKeyboard) {
      if (!trade) {
        shown = 0;
        card.dataset.open = 'false';
        root.style.cursor = '';
        return;
      }
      if (trade.rank !== shown) {
        const text = describe(trade);
        [title.textContent, detail.textContent, rank.textContent] = [text.title, text.detail, text.rank];
        if (byKeyboard) live.textContent = `${text.title}. ${text.detail} ${text.rank}`;
        // Moving between trades swaps instantly. Only the first one fades in.
        card.toggleAttribute('data-instant', shown > 0 || byKeyboard);
        shown = trade.rank;
        card.dataset.open = 'true';
        root.style.cursor = 'pointer';
      }
      if (canvas.clientWidth < 640) {
        // Narrow screens: dock below the red heads so the card never covers its own trade.
        card.style.translate = `${(canvas.clientWidth - card.offsetWidth) / 2}px ${canvas.offsetTop + canvas.clientHeight - card.offsetHeight}px`;
        card.style.transformOrigin = 'center top';
        return;
      }
      const gap = ring + 10;
      const left = x > canvas.clientWidth - card.offsetWidth - gap - 12;
      const cx = left ? Math.max(12, x - card.offsetWidth - gap) : x + gap;
      const cy = Math.min(Math.max(8, y - 24), canvas.clientHeight - card.offsetHeight - 8);
      card.style.translate = `${cx}px ${cy + canvas.offsetTop}px`;
      card.style.transformOrigin = left ? 'right 24px' : 'left 24px';
    },
  });

  const at = (e: PointerEvent) => {
    const box = canvas.getBoundingClientRect();
    return [e.clientX - box.left, e.clientY - box.top] as const;
  };
  root.addEventListener('pointermove', (e) => e.pointerType === 'mouse' && field.move(...at(e)), { passive: true });
  root.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && field.leave());
  // A click, not pointerdown, so scrolling with a thumb never sets it off.
  root.addEventListener('click', (e) => {
    if ((e.target as Element).closest('a, button')) return;
    const p = e as PointerEvent;
    field.press(...at(p), p.pointerType !== 'mouse');
  });
  root.addEventListener('keydown', (e) => e.key === 'Escape' && field.close());

  root.querySelector('[data-next]')!.addEventListener('click', () => field.next());
  const pause = root.querySelector<HTMLButtonElement>('[data-pause]')!;
  if (still) pause.remove();
  let paused = false;
  pause.addEventListener('click', () => {
    paused = !paused;
    field.setPaused(paused);
    pause.textContent = paused ? 'Play motion' : 'Pause motion';
  });
  root.querySelector('[data-controls]')!.toggleAttribute('data-ready', true);
}
