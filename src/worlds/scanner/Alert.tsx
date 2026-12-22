import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry, type Group, IcosahedronGeometry, InstancedBufferAttribute,
  InstancedMesh, LineSegments, type Mesh, MeshStandardMaterial, Object3D, ShaderMaterial, SRGBColorSpace, type Texture, Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { ALERT, DAYS, DEPTH, expiryZ, GROUP, GROUPS, heightOf, MONEYNESS, ORIGIN, PREMIUM, rows, strikeX, TIME, VOL_OI } from './layout';
import { phases, smooth, story, subject, VIEWS } from './story';

/** How far each group drifts from the middle of the field, so the four read apart. */
export const PULL = 0.5;
const middle = GROUPS.reduce((m, g) => [m[0] + (g.x * g.n) / 2000, m[1] + (g.z * g.n) / 2000], [0, 0]);
export const pulls = GROUPS.map((g) => [(g.x - middle[0]) * PULL, (g.z - middle[1]) * PULL]);

/**
 * The results, drawn to scale from the two published numbers, per 100 trades that really were unusual: recall 0.87 means
 * 87 caught and 13 missed; precision 0.96 means about 4 false alarms beside those 87. The last tray stands for everything
 * else it rightly let pass, which is most of the day: no number was published for it, so its pins are a crowd, not a count.
 */
export const RESULTS = [
  { label: 'Caught', says: '87 caught', n: 87, glow: 'red' },
  { label: 'False alarms', says: 'About 4 false alarms', n: 4, glow: 'pale' },
  { label: 'Missed', says: '13 missed', n: 13, glow: 'none' },
  { label: 'Rightly passed', says: 'Everything else, rightly passed', n: 400, glow: 'dim' },
] as const;
/** Trays sit in a square: alerted at the back, passed at the front; really unusual on the left, ordinary on the right. */
const cellAt = (k: number) => {
  const { at, cell, gap } = ALERT.matrix;
  const step = (cell + gap) / 2;
  return [at[0] + (k % 2 === 0 ? -step : step), at[1] + (k < 2 ? -step : step)];
};

/** Where the page's quiet labels point: the four groups, then the four trays. */
export const MARKS = 8;

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const clock = (t: number) => {
  const m = Math.round(570 + t * 390);
  const h = Math.floor(m / 60);
  return `${((h + 11) % 12) + 1}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};

/** The alert, drawn once the page's font is ready: the same cream card as the trade card on the page. */
function cardTexture() {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [1200, 640];
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  const r = rows[subject.row];
  const pct = Math.round(r[MONEYNESS] * 100);
  const draw = () => {
    const g = canvas.getContext('2d')!;
    g.fillStyle = '#efe9dd';
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.fillStyle = '#d62c10';
    g.beginPath();
    g.arc(86, 118, 16, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#16181b';
    g.font = '700 64px "Archivo Variable", Arial, sans-serif';
    g.fillText('Unusual options trade', 128, 140);
    g.font = '500 46px "Archivo Variable", Arial, sans-serif';
    g.fillText(`${money.format(10 ** r[PREMIUM])}, strike ${Math.abs(pct)}% ${pct < 0 ? 'below' : 'above'} the price`, 70, 280);
    g.fillText(`${r[DAYS]} days to expiry, volume ${(10 ** r[VOL_OI]).toFixed(1)}x open interest`, 70, 356);
    g.fillStyle = '#4a4945';
    g.font = '500 38px "Archivo Variable", Arial, sans-serif';
    g.fillText(`Flagged at ${clock(r[TIME])}. Simulated trade.`, 70, 520);
    texture.needsUpdate = true;
  };
  draw();
  document.fonts?.load('700 64px "Archivo Variable"').then(draw, () => {});
  return texture;
}

/** One pin, shaft and head, for the results trays. */
const shaftGeometry = () => new CylinderGeometry(1, 1, 1, 6, 1, true).translate(0, 0.5, 0);

export function Alert({ env }: { env: Texture }) {
  const card = useRef<Mesh>(null);
  const set = useRef<Group>(null);
  const trays = useRef<Group>(null);
  const { wall } = ALERT;

  const parts = useMemo(() => {
    // ---- the wall of subscriber lights, and the threads that reach them
    const n = wall.n * wall.n;
    const from = new Vector3(...ALERT.card);
    const spots: Vector3[] = [];
    for (let j = 0; j < wall.n; j++)
      for (let i = 0; i < wall.n; i++)
        spots.push(new Vector3(wall.x[0] + ((wall.x[1] - wall.x[0]) * i) / (wall.n - 1), wall.y[0] + ((wall.y[1] - wall.y[0]) * j) / (wall.n - 1), wall.z));
    const far = Math.max(...spots.map((s) => s.distanceTo(from)));
    const near = Math.min(...spots.map((s) => s.distanceTo(from)));
    // Nearest first, with a little scatter, so the wave reads as people, not a grid.
    const delay = spots.map((s, k) => Math.min(1, Math.max(0, (s.distanceTo(from) - near) / (far - near) * 0.85 + (((k * 0.618034) % 1) - 0.5) * 0.14)));

    const lines = new BufferGeometry();
    const pos = new Float32Array(n * 6);
    const end = new Float32Array(n * 2);
    const late = new Float32Array(n * 2);
    spots.forEach((s, k) => {
      pos.set([s.x, s.y, s.z, s.x, s.y, s.z], k * 6);
      end.set([0, 1], k * 2);
      late.set([delay[k], delay[k]], k * 2);
    });
    lines.setAttribute('position', new BufferAttribute(pos, 3));
    lines.setAttribute('aEnd', new BufferAttribute(end, 1));
    lines.setAttribute('aDelay', new BufferAttribute(late, 1));
    const threadUniforms = { uFan: { value: 0 }, uFade: { value: 0 }, uFrom: { value: from.clone() } };
    const threads = new LineSegments(
      lines,
      new ShaderMaterial({
        uniforms: threadUniforms,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        vertexShader: /* glsl */ `
attribute float aEnd, aDelay;
uniform float uFan;
uniform vec3 uFrom;
varying float vAlong;
void main() {
  float grow = clamp((uFan - aDelay * 0.6) / 0.4, 0.0, 1.0);
  vAlong = aEnd * grow;
  vec3 p = mix(uFrom, position, aEnd * grow);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`,
        fragmentShader: /* glsl */ `
uniform float uFade;
varying float vAlong;
void main() {
  gl_FragColor = vec4(vec3(1.0, 0.84, 0.64) * mix(0.55, 0.16, vAlong) * uFade, 1.0);
}`,
      }),
    );
    threads.frustumCulled = false;

    const lightUniforms = { uFan: { value: 0 }, uOn: { value: 0 } };
    const bead = new MeshStandardMaterial({ color: '#2a2c31', metalness: 0.6, roughness: 0.25, envMap: env, envMapIntensity: 0.8 });
    bead.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, lightUniforms);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aDelay;\nuniform float uFan;\nvarying float vLit;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLit = smoothstep(0.85, 1.0, clamp((uFan - aDelay * 0.6) / 0.4, 0.0, 1.0));');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uOn;\nvarying float vLit;')
        // A lit subscriber glows warm, enough to bloom; one not yet reached is a dark glass bead.
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.0, 0.8, 0.56) * vLit * uOn * 1.5;');
    };
    bead.customProgramCacheKey = () => 'scanner-subscriber';
    const lights = new InstancedMesh(new IcosahedronGeometry(0.03, 1), bead, n);
    const o = new Object3D();
    spots.forEach((s, k) => {
      o.position.copy(s);
      o.updateMatrix();
      lights.setMatrixAt(k, o.matrix);
    });
    lights.geometry.setAttribute('aDelay', new InstancedBufferAttribute(new Float32Array(delay), 1));
    lights.frustumCulled = false;

    const panel = new MeshStandardMaterial({ color: '#15171b', metalness: 1, roughness: 0.42, envMap: env, envMapIntensity: 0.5 });
    const cream = new MeshStandardMaterial({ color: '#efe9dd', roughness: 0.6, metalness: 0 });
    const texture = cardTexture();
    const face = new MeshStandardMaterial({ map: texture, emissiveMap: texture, emissive: new Color('#ffffff'), emissiveIntensity: 0.55, roughness: 0.55, transparent: true });

    // ---- the results: four trays of pins
    const counts = RESULTS.map((r) => r.n);
    const total = counts.reduce((a, b) => a + b, 0);
    const tray = new MeshStandardMaterial({ color: '#22252a', metalness: 1, roughness: 0.38, envMap: env, envMapIntensity: 0.6 });
    const steel = new MeshStandardMaterial({ color: '#b4b8be', metalness: 1, roughness: 0.25, envMap: env, envMapIntensity: 1.6 });
    const headUniforms = { uOn: { value: 0 } };
    const knob = new MeshStandardMaterial({ color: '#ffffff', metalness: 0.9, roughness: 0.16, envMap: env, envMapIntensity: 1.6 });
    knob.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, headUniforms);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aGlow;\nvarying vec3 vGlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uOn;\nvarying vec3 vGlow;')
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
float core = pow(clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 28.0);
totalEmissiveRadiance += vGlow * (1.0 + 14.0 * core * step(0.5, vGlow.r - vGlow.g)) * uOn;`,
        );
    };
    knob.customProgramCacheKey = () => 'scanner-result-heads';
    const shafts = new InstancedMesh(shaftGeometry(), steel, total);
    const heads = new InstancedMesh(new IcosahedronGeometry(1, 1), knob, total);
    const glow = new Float32Array(total * 3);
    const pins: { x: number; z: number; tall: number; r: number; delay: number }[] = [];
    RESULTS.forEach((res, k) => {
      const [cx, cz] = cellAt(k);
      const cols = Math.ceil(Math.sqrt(res.n));
      const small = res.glow === 'dim';
      const space = small ? 0.042 : 0.085;
      for (let m = 0; m < res.n; m++) {
        const [i, j] = [m % cols, Math.floor(m / cols)];
        const rowsOf = Math.ceil(res.n / cols);
        pins.push({
          x: cx + (i - (cols - 1) / 2) * space,
          z: cz + (j - (rowsOf - 1) / 2) * space,
          tall: small ? 0.1 : 0.3 + (((m * 0.618034) % 1) - 0.5) * 0.05,
          r: small ? 0.011 : 0.022,
          delay: Math.min(1, (k * 0.12 + (m / res.n) * 0.5)),
        });
        const c = res.glow === 'red' ? [0.8, 0.028, 0.01] : res.glow === 'none' ? [0.26, 0.02, 0.01] : res.glow === 'pale' ? [0.9, 0.88, 0.82] : [0.42, 0.43, 0.45];
        const g = res.glow === 'red' ? [1.6, 0.05, 0.012] : res.glow === 'pale' ? [0.75, 0.68, 0.55] : [0, 0, 0];
        heads.setColorAt(pins.length - 1, new Color(...c));
        glow.set(g, (pins.length - 1) * 3);
      }
    });
    heads.geometry.setAttribute('aGlow', new InstancedBufferAttribute(glow, 3));
    shafts.frustumCulled = heads.frustumCulled = false;
    const slab = new RoundedBoxGeometry(1.6, 0.853, 0.03, 2, 0.012);
    const base = new RoundedBoxGeometry(ALERT.matrix.cell, 0.06, ALERT.matrix.cell, 2, 0.012);
    return { threads, threadUniforms, lights, lightUniforms, panel, cream, face, texture, tray, shafts, heads, headUniforms, pins, slab, base, rise: -1 };
  }, [env, wall]);
  useEffect(
    () => () => {
      parts.threads.geometry.dispose();
      parts.lights.geometry.dispose();
      parts.shafts.geometry.dispose();
      parts.heads.geometry.dispose();
      parts.texture.dispose();
      parts.slab.dispose();
      parts.base.dispose();
    },
    [parts],
  );

  const work = useMemo(() => ({ o: new Object3D(), head: new Vector3(), to: new Vector3(...ALERT.card), at: new Vector3() }), []);
  // The subject's head, where the alert card starts from.
  const start = useMemo(() => {
    const r = rows[subject.row];
    const [px, pz] = pulls[r[GROUP]];
    return new Vector3(strikeX(r[MONEYNESS]) + px, heightOf(r[PREMIUM]) + 0.5 * Math.min(1.25, 4 / r[DEPTH]) + 0.05, expiryZ(r[DAYS]) + pz);
  }, []);

  useFrame(() => {
    const ph = phases(story.shown);
    const show = ph.alert * (1 - ph.yours);
    if (set.current) set.current.visible = show > 0.001;
    if (trays.current) trays.current.visible = ph.matrix > 0.001 && ph.yours < 0.999;
    if (show <= 0.001) return;

    // The red pin's alert leaves its head and opens into a card.
    const lift = smooth(0, 0.7, ph.alert);
    if (card.current) {
      card.current.position.lerpVectors(start, work.to, lift);
      // It folds away again as the results rise, so the trays read on their own.
      // On a tall screen the scene is seen from further back, so the card is drawn larger to stay readable.
      const big = innerWidth / innerHeight < 1.15 ? 1.6 : 1;
      card.current.scale.setScalar(Math.max(0.001, big * smooth(0.15, 1, ph.alert) * (1 - smooth(0, 0.6, ph.matrix))));
      card.current.rotation.y = VIEWS[4].turn;
      parts.threadUniforms.uFrom.value.copy(card.current.position);
    }
    parts.threadUniforms.uFan.value = ph.fan;
    parts.threadUniforms.uFade.value = show * (1 - 0.6 * ph.matrix);
    parts.lightUniforms.uFan.value = ph.fan;
    parts.lightUniforms.uOn.value = show * (1 - 0.7 * ph.matrix);
    parts.headUniforms.uOn.value = ph.matrix * (1 - ph.yours);

    // The results rise out of their trays, one tray after another.
    if (ph.matrix !== parts.rise) {
      parts.rise = ph.matrix;
      const { o } = work;
      parts.pins.forEach((pin, k) => {
        const up = smooth(pin.delay * 0.5, pin.delay * 0.5 + 0.5, ph.matrix);
        o.position.set(pin.x, 0.06, pin.z);
        o.scale.set(pin.r * 0.32, Math.max(0.001, pin.tall * up), pin.r * 0.32);
        o.updateMatrix();
        parts.shafts.setMatrixAt(k, o.matrix);
        o.position.y = 0.06 + pin.tall * up;
        o.scale.setScalar(Math.max(0.0001, pin.r * up));
        o.updateMatrix();
        parts.heads.setMatrixAt(k, o.matrix);
      });
      parts.shafts.instanceMatrix.needsUpdate = parts.heads.instanceMatrix.needsUpdate = true;
    }
  });

  // After the rig has moved the camera: where each quiet label sits on screen.
  useFrame(({ camera, size }) => {
    const ph = phases(story.shown);
    const show = [...GROUPS.map(() => ph.groups * (1 - ph.alert)), ...RESULTS.map(() => ph.matrix * (1 - ph.yours))];
    for (let k = 0; k < MARKS; k++) {
      const m = (story.marks[k] ??= { x: 0, y: 0, show: 0 });
      m.show = show[k];
      if (m.show < 0.001) continue;
      if (k < 4) {
        const g = GROUPS[k];
        work.at.set(g.x + pulls[k][0] * ph.groups, 0.02, g.z + pulls[k][1] * ph.groups + 0.15);
      } else {
        const [cx, cz] = cellAt(k - 4);
        work.at.set(cx, 0.06, cz + ALERT.matrix.cell / 2 + 0.02);
      }
      work.at.set(work.at.x + ORIGIN[0], work.at.y + ORIGIN[1], work.at.z + ORIGIN[2]).project(camera);
      m.x = ((work.at.x + 1) / 2) * size.width;
      m.y = ((1 - work.at.y) / 2) * size.height;
      if (work.at.z > 1) m.show = 0;
    }
  }, -1);

  return (
    <>
      <group ref={set} visible={false}>
        <mesh ref={card} geometry={parts.slab} material={parts.cream}>
          <mesh position-z={0.0155} material={parts.face}>
            <planeGeometry args={[1.58, 0.843]} />
          </mesh>
        </mesh>
        <primitive object={parts.threads} />
        <primitive object={parts.lights} />
        <mesh position={[(wall.x[0] + wall.x[1]) / 2, (wall.y[0] + wall.y[1]) / 2, wall.z - 0.05]} material={parts.panel} receiveShadow>
          <boxGeometry args={[wall.x[1] - wall.x[0] + 0.3, wall.y[1] - wall.y[0] + 0.3, 0.05]} />
        </mesh>
      </group>
      <group ref={trays} visible={false}>
        {RESULTS.map((_, k) => {
          const [cx, cz] = cellAt(k);
          return (
            <mesh key={k} position={[cx, 0.03, cz]} geometry={parts.base} material={parts.tray} receiveShadow castShadow />
          );
        })}
        <primitive object={parts.shafts} />
        <primitive object={parts.heads} />
      </group>
    </>
  );
}
