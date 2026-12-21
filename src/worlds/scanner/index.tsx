import { useEffect, useRef } from 'react';
import { Vector2, Raycaster, Plane, Vector3 } from 'three';
import poses from '../../gallery/poses.json';
import { get, motion, tileX } from '../../gallery/state';
import { Controls, TradeCard } from './Controls';
import { field } from './Pins';
import { scanner } from './store';

const ORDER = ['day', 'cuts', 'flag'] as const;
const ground = new Plane(new Vector3(0, 1, 0), -(poses.floor + 0.15));

const ray = new Raycaster();

/** Where a point on the screen lands on the field. */
function toField(px: number, py: number) {
  if (!motion.camera) return null;
  ray.setFromCamera(new Vector2((px / innerWidth) * 2 - 1, 1 - (py / innerHeight) * 2), motion.camera);
  const hit = ray.ray.intersectPlane(ground, new Vector3());
  return hit && hit.z > 1.5 ? { x: hit.x - tileX(0), z: hit.z } : null;
}

export default function ScannerWorld() {
  const area = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scanner.reset();
    const el = area.current!;
    let from = 0;
    let wheel = 0;
    let quietUntil = 0;

    const move = (e: PointerEvent) => {
      if (field.drag) {
        field.turn += (e.clientX - from) * 0.007;
        from = e.clientX;
        return;
      }
      if (scanner.get().byButton) scanner.set({ byButton: false });
      [field.px, field.py] = [e.clientX, e.clientY];
      const hit = toField(e.clientX, e.clientY);
      field.hand.inside = !!hit;
      if (hit) [field.hand.x, field.hand.z] = [hit.x, hit.z];
    };
    // A finger lifting ends the push but keeps the card it opened.
    const leave = (e?: PointerEvent) => {
      field.hand.inside = false;
      if (e?.pointerType !== 'touch') field.px = -1;
    };
    const down = (e: PointerEvent) => {
      if (scanner.get().step !== 'cuts') return;
      [field.drag, from] = [1, e.clientX];
      el.setPointerCapture(e.pointerId);
    };
    const up = () => (field.drag = 0);
    const click = (e: MouseEvent) => {
      if (scanner.get().step === 'cuts') return;
      if (scanner.get().byButton) scanner.set({ byButton: false });
      [field.px, field.py] = [e.clientX, e.clientY];
      const hit = toField(e.clientX, e.clientY);
      if (hit && !motion.still) field.ripples = [...field.ripples.slice(-2), { ...hit, age: 0 }];
    };
    // Scrolling over the scene moves one part at a time.
    const onWheel = (e: WheelEvent) => {
      const now = performance.now();
      if (now < quietUntil) return void (quietUntil = Math.max(quietUntil, now + 160));
      wheel += e.deltaY;
      if (Math.abs(wheel) < 60) return;
      const i = ORDER.indexOf(scanner.get().step) + Math.sign(wheel);
      wheel = 0;
      if (i < 0 || i > 2) return;
      scanner.show(ORDER[i]);
      quietUntil = now + 700;
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerleave', leave);
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('click', click);
    el.addEventListener('wheel', onWheel, { passive: true });
    return () => {
      leave();
      up();
      if (get().open !== 'scanner') scanner.reset();
      for (const [n, f] of Object.entries({ pointermove: move, pointerleave: leave, pointerdown: down, pointerup: up, pointercancel: up, click, wheel: onWheel }))
        el.removeEventListener(n, f as EventListener);
    };
  }, []);

  return (
    <>
      <div ref={area} className="area" />
      <Controls />
      <TradeCard />
    </>
  );
}
