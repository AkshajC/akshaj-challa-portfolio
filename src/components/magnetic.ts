/** Buttons lean a few pixels toward the mouse and spring back when it leaves. */
export function magnetic(elements: Iterable<HTMLElement>, reach = 7) {
  if (!matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)').matches) return;
  for (const el of elements) {
    let box: DOMRect | null = null;
    let [x, y, vx, vy, tx, ty, last, frame] = [0, 0, 0, 0, 0, 0, 0, 0];

    const tick = (now: number) => {
      const dt = Math.min(0.032, last ? (now - last) / 1000 : 1 / 60);
      last = now;
      vx += ((tx - x) * 260 - vx * 24) * dt;
      vy += ((ty - y) * 260 - vy * 24) * dt;
      x += vx * dt;
      y += vy * dt;
      const resting = Math.abs(tx - x) + Math.abs(ty - y) < 0.05 && Math.abs(vx) + Math.abs(vy) < 0.5;
      // `translate` stays separate from the press `scale`, so both can run at once.
      el.style.translate = resting && !tx && !ty ? '' : `${x.toFixed(2)}px ${y.toFixed(2)}px`;
      frame = resting ? 0 : requestAnimationFrame(tick);
      if (resting) last = 0;
    };
    const run = () => (frame ||= requestAnimationFrame(tick));

    el.addEventListener('pointerenter', () => {
      const now = el.getBoundingClientRect();
      box = new DOMRect(now.x - x, now.y - y, now.width, now.height); // resting position
    });
    el.addEventListener('pointermove', (e) => {
      if (!box) return;
      tx = ((e.clientX - box.x) / box.width - 0.5) * 2 * reach;
      ty = ((e.clientY - box.y) / box.height - 0.5) * 2 * reach * 0.7;
      run();
    });
    el.addEventListener('pointerleave', () => {
      box = null;
      tx = ty = 0;
      run();
    });
  }
}
