import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { bySlug, type Exhibit, exhibits } from '../content/exhibits';
import { site } from '../content/site';
import { get, go, isTall, motion, set, TILE, useGallery } from './state';

const Stage = lazy(() => import('./Stage'));
const worlds: Record<string, React.LazyExoticComponent<() => React.ReactNode>> = {
  scanner: lazy(() => import('../worlds/scanner')),
};
/** Where the labels sit, as a share of the window's height, and the least room they keep above the name. */
const [LABEL_TOP, LABEL_GAP] = [0.715, 12];

const plainClick = (e: React.MouseEvent) => !(e.metaKey || e.ctrlKey || e.shiftKey || e.button);

function useWebGL() {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    // After the first paint, so the words and picture never wait for 3D.
    const timer = setTimeout(() => {
      if (document.createElement('canvas').getContext('webgl2')) setOk(true);
      else set({ failed: true });
    }, 60);
    return () => clearTimeout(timer);
  }, []);
  return ok;
}

/** Drag anywhere on the scene to turn the object. */
function Turntable() {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let off = () => {};
    void import('./Exhibits').then(({ spin }) => {
      const node = el.current;
      if (!node) return;
      let last = 0;
      let when = 0;
      const down = (e: PointerEvent) => ((spin.held = true), (last = e.clientX), (when = e.timeStamp), node.setPointerCapture(e.pointerId));
      const move = (e: PointerEvent) => {
        if (!spin.held) return;
        const by = (e.clientX - last) * 0.009;
        spin.angle += by;
        spin.speed = motion.still ? 0 : by / Math.max(0.008, (e.timeStamp - when) / 1000);
        [last, when] = [e.clientX, e.timeStamp];
      };
      const up = () => (spin.held = false);
      node.addEventListener('pointerdown', down);
      node.addEventListener('pointermove', move);
      node.addEventListener('pointerup', up);
      node.addEventListener('pointercancel', up);
      off = () => (up(), node.removeEventListener('pointerdown', down), node.removeEventListener('pointermove', move), node.removeEventListener('pointerup', up), node.removeEventListener('pointercancel', up));
    });
    return () => off();
  }, []);
  return <div ref={el} className="area turn" />;
}

function WriteUp({ exhibit }: { exhibit: Exhibit }) {
  return (
    <article className="writeup">
      <a className="back" href="/" onClick={(e) => plainClick(e) && (e.preventDefault(), go(null))}>Back to the gallery</a>
      <h1 tabIndex={-1} data-title>{exhibit.name}</h1>
      <p className="role">{exhibit.role}<br />{exhibit.dates}</p>
      <p className="summary">{exhibit.summary}</p>
      {exhibit.points.length > 0 && <ul>{exhibit.points.map((p) => <li key={p}>{p}</li>)}</ul>}
      {exhibit.links.map((l) => <p key={l.href}><a className="link" href={l.href}>{l.label}</a></p>)}
    </article>
  );
}

export default function App({ initial = null }: { initial?: string | null }) {
  const store = useGallery((s) => s);
  const [started, start] = useState(false);
  const open = started ? store.open : initial;
  const { focus, live, failed } = store;
  const webgl = useWebGL();
  const rail = useRef<HTMLElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const intro = useRef<HTMLDivElement>(null);
  const returning = useRef<string | null>(null);

  // Addresses: opening the page on a world, and the browser's back button.
  useEffect(() => {
    motion.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (initial) (motion.subject = bySlug(initial)), set({ open: initial, focus: bySlug(initial) });
    start(true);
    const pop = () => {
      const slug = location.pathname.replace(/\//g, '') || null;
      go(bySlug(slug) >= 0 ? slug : null, false);
    };
    addEventListener('popstate', pop);
    return () => removeEventListener('popstate', pop);
  }, [initial]);

  useEffect(() => {
    if (!started) return;
    const i = bySlug(open);
    document.title = i >= 0 ? `${exhibits[i].name}, ${site.name}` : site.title;
    // With reduced motion there is no flight, only a short fade.
    if (motion.still && get().live) document.querySelector('.stage')?.animate({ opacity: [0, 1] }, { duration: 220, easing: 'ease-out' });
    if (open) {
      returning.current = open;
      document.querySelector<HTMLElement>('[data-title]')?.focus({ preventScroll: true });
    } else if (returning.current) {
      rail.current?.querySelector<HTMLElement>(`[href="/${returning.current}"]`)?.focus({ preventScroll: true });
      returning.current = null;
    }
  }, [open, started]);

  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && get().open) return go(null);
      if (get().open || !(e.key === 'ArrowRight' || e.key === 'ArrowLeft')) return;
      e.preventDefault();
      const next = Math.max(0, Math.min(5, get().focus < 0 ? (e.key === 'ArrowRight' ? 0 : 5) : get().focus + (e.key === 'ArrowRight' ? 1 : -1)));
      motion.pointer.active = false;
      set({ quick: true });
      const link = rail.current?.querySelectorAll('a')[next];
      link?.focus({ preventScroll: true });
      if (motion.scrollX !== null) link?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'instant' });
    };
    const pointer = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      motion.pointer.x = (e.clientX / innerWidth) * 2 - 1;
      motion.pointer.y = 1 - (e.clientY / innerHeight) * 2;
      motion.pointer.active = true;
      if (get().quick) set({ quick: false });
    };
    addEventListener('keydown', keys);
    addEventListener('pointermove', pointer, { passive: true });
    return () => (removeEventListener('keydown', keys), removeEventListener('pointermove', pointer));
  }, []);

  // On tall screens a native scroller moves the wall, so swipes feel like the phone's own.
  useEffect(() => {
    const el = rail.current!.parentElement!;
    const read = () => {
      if (!isTall(innerWidth, innerHeight)) return void (motion.scrollX = null);
      const slide = rail.current!.offsetWidth / 6;
      const at = el.scrollLeft / slide;
      motion.scrollX = (at - 2.5) * TILE;
      const near = Math.round(at);
      if (!get().open && near !== get().focus) set({ focus: near, quick: false });
    };
    const fit = () => {
      if (isTall(innerWidth, innerHeight)) {
        rail.current!.style.transform = '';
        const i = Math.max(0, get().focus);
        el.scrollLeft = (rail.current!.offsetWidth / 6) * i;
      }
      read();
    };
    fit();
    el.addEventListener('scroll', read, { passive: true });
    addEventListener('resize', fit);
    return () => (el.removeEventListener('scroll', read), removeEventListener('resize', fit));
  }, []);

  // The labels sit under the shelves, unless a short window would push them into the name: then they rise just enough.
  useEffect(() => {
    const place = () => {
      let label = 0;
      for (const l of rail.current!.querySelectorAll<HTMLElement>('.label')) label = Math.max(label, l.offsetHeight);
      const room = intro.current!.getBoundingClientRect().top - LABEL_GAP - label;
      root.current!.style.setProperty('--label-top', `${Math.round(Math.min(innerHeight * LABEL_TOP, room))}px`);
    };
    const watch = new ResizeObserver(place);
    watch.observe(root.current!);
    watch.observe(intro.current!);
    void document.fonts.ready.then(place);
    return () => watch.disconnect();
  }, []);

  const exhibit = open ? exhibits[bySlug(open)] : null;
  const World = open ? worlds[open] : null;

  return (
    <div ref={root} className="gallery" data-open={open ?? undefined} data-live={live || undefined} data-failed={failed || undefined}>
      <picture className="still" aria-hidden="true">
        <source media="(max-aspect-ratio: 115/100)" srcSet="/gallery-tall.webp" />
        <img src="/gallery-wide.webp" alt="" fetchPriority="high" />
      </picture>
      {webgl && !failed && <Suspense fallback={null}><Stage /></Suspense>}

      <header className="top">
        <a className="name" href="/" onClick={(e) => plainClick(e) && (e.preventDefault(), open && go(null))}>{site.name}</a>
        <nav aria-label="Main">
          <a href="/list">View as a list</a>
          <a href={site.links.github}>GitHub</a>
          <a href={site.links.resume}>Resume</a>
        </nav>
      </header>

      <main>
        <div className="hall" inert={!!open} onPointerLeave={() => !get().open && motion.scrollX === null && set({ focus: -1 })}>
          <nav className="rail" data-rail ref={rail} aria-label="Exhibits">
            {exhibits.map((e, i) => (
              <a
                key={e.slug}
                href={`/${e.slug}`}
                data-lit={focus === i || undefined}
                data-dim={(focus >= 0 && focus !== i) || undefined}
                onPointerEnter={(p) => p.pointerType === 'mouse' && set({ focus: i })}
                onFocus={() => set({ focus: i })}
                onClick={(c) => plainClick(c) && (c.preventDefault(), go(e.slug))}
              >
                <span className="label"><strong>{e.name}</strong><span>{e.line}</span></span>
              </a>
            ))}
          </nav>
        </div>
        <div ref={intro} className="intro" inert={!!open}>
          {!open && <h1>{site.name}</h1>}
          <p>
            {site.line}
            {failed && <> 3D is off in this browser, so <a className="link inline" href="/list">see all six as a list</a>.</>}
          </p>
        </div>

        <div className="world" inert={!open} data-plain={(open && !World) || undefined}>
          <div className="scene">
            {webgl && !live && <p className="wait" role="status">Loading the 3D scene</p>}
            {World ? <Suspense fallback={null}><World /></Suspense> : open && started && <Turntable />}
          </div>
          {exhibit && <WriteUp key={exhibit.slug} exhibit={exhibit} />}
        </div>
      </main>
    </div>
  );
}
