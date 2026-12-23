import { CanvasTexture, SRGBColorSpace } from 'three';
import { LISTINGS } from './deal';

/**
 * The listing cards, all forty printed on one picture: a photo of the couch in someone's room, its price, what it is and
 * how far away. Drawn here rather than shipped as images, so the page loads nothing extra for them.
 */

export const GRID = { cols: 8, rows: 5 };
/** A card's shape, width over height. */
export const ASPECT = 0.8;

/** Eight rooms the couches were photographed in: wall, floor, and the couch's own colour and shape. */
const LOOKS = [
  { wall: ['#cfc6b6', '#b8ae9c'], floor: '#6d5440', couch: '#1d1e21', shape: 'sofa' },
  { wall: ['#9aa3a6', '#7f888c'], floor: '#8a8478', couch: '#26272a', shape: 'sleeper' },
  { wall: ['#d9d2c4', '#c3baa8'], floor: '#9c7b58', couch: '#18191b', shape: 'mid' },
  { wall: ['#bfb6a6', '#a69d8c'], floor: '#5b4536', couch: '#2a2b2e', shape: 'sectional' },
  { wall: ['#c8c2b4', '#aea797'], floor: '#7a6047', couch: '#1f2023', shape: 'love' },
  { wall: ['#a9b0ad', '#8e9592'], floor: '#6a6660', couch: '#232427', shape: 'futon' },
  { wall: ['#d3c7b3', '#bcae97'], floor: '#4e3b2e', couch: '#1a1a1d', shape: 'tufted' },
  { wall: ['#b9ad9a', '#9f927e'], floor: '#5f4838', couch: '#2b211c', shape: 'leather' },
] as const;

/** One couch, drawn into a box: x, y its bottom-left on the floor line, w its width. */
function couch(c: CanvasRenderingContext2D, look: (typeof LOOKS)[number], x: number, y: number, w: number) {
  const s = w / 100;
  const body = look.couch;
  const lit = shade(body, 1.55);
  const dark = shade(body, 0.6);
  const round = (px: number, py: number, pw: number, ph: number, r: number, fill: string | CanvasGradient) => {
    c.fillStyle = fill;
    c.beginPath();
    c.roundRect(x + px * s, y - (py + ph) * s, pw * s, ph * s, r * s);
    c.fill();
  };
  const fade = (top: number, bottom: number) => {
    const g = c.createLinearGradient(0, y - top * s, 0, y - bottom * s);
    g.addColorStop(0, lit);
    g.addColorStop(1, body);
    return g;
  };
  // A soft shadow on the floor under it.
  c.fillStyle = 'rgba(0,0,0,0.28)';
  c.beginPath();
  c.ellipse(x + 50 * s, y - 1 * s, 52 * s, 4 * s, 0, 0, Math.PI * 2);
  c.fill();

  const legs = (h: number, splay: number, colour: string) => {
    c.strokeStyle = colour;
    c.lineWidth = 2.4 * s;
    c.lineCap = 'round';
    for (const lx of [8, 92]) {
      c.beginPath();
      c.moveTo(x + lx * s, y - h * s);
      c.lineTo(x + (lx + (lx < 50 ? -splay : splay)) * s, y - 0.5 * s);
      c.stroke();
    }
  };

  switch (look.shape) {
    case 'mid':
      legs(9, 3, '#8a6a48');
      round(4, 8, 92, 13, 3, fade(21, 8));
      round(6, 20, 88, 22, 5, fade(42, 20));
      for (const k of [0, 1, 2]) round(8 + k * 28.3, 20, 27, 8, 3, lit);
      break;
    case 'sectional':
      legs(4, 0, '#111');
      round(0, 3, 100, 16, 4, fade(19, 3));
      round(0, 18, 100, 24, 6, fade(42, 18));
      round(62, 3, 38, 22, 5, lit);
      round(0, 3, 8, 30, 4, dark);
      break;
    case 'love':
      legs(4, 0, '#111');
      round(14, 3, 72, 17, 5, fade(20, 3));
      round(16, 19, 68, 24, 8, fade(43, 19));
      round(8, 3, 12, 28, 6, dark);
      round(80, 3, 12, 28, 6, dark);
      break;
    case 'futon':
      legs(6, 0, '#7b5c3e');
      c.fillStyle = '#7b5c3e';
      c.fillRect(x + 2 * s, y - 9 * s, 96 * s, 3 * s);
      round(4, 8, 92, 10, 3, fade(18, 8));
      round(4, 17, 92, 20, 4, fade(37, 17));
      break;
    case 'tufted':
    case 'leather':
      legs(4, 1, look.shape === 'leather' ? '#2a1c14' : '#111');
      round(6, 4, 88, 16, 4, fade(20, 4));
      round(8, 19, 84, 26, 6, fade(45, 19));
      round(0, 4, 13, 31, 7, dark);
      round(87, 4, 13, 31, 7, dark);
      // Buttons, or the shine on leather.
      c.fillStyle = look.shape === 'leather' ? 'rgba(255,240,220,0.14)' : 'rgba(255,255,255,0.12)';
      if (look.shape === 'leather') c.fillRect(x + 14 * s, y - 42 * s, 70 * s, 2.2 * s);
      else for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) c.fillRect(x + (20 + i * 12) * s, y - (37 - j * 9) * s, 1.6 * s, 1.6 * s);
      break;
    default: {
      // A plain three-seat sofa, or a sleeper with a deeper seat.
      const deep = look.shape === 'sleeper' ? 3 : 0;
      legs(5, 1, '#111');
      round(6, 5, 88, 15 + deep, 3, fade(20 + deep, 5));
      round(8, 19 + deep, 84, 22, 4, fade(41 + deep, 19 + deep));
      round(0, 5, 11, 26 + deep, 4, dark);
      round(89, 5, 11, 26 + deep, 4, dark);
      c.strokeStyle = 'rgba(0,0,0,0.35)';
      c.lineWidth = 0.9 * s;
      for (const k of [1, 2]) {
        c.beginPath();
        c.moveTo(x + (11 + k * 26) * s, y - (20 + deep) * s);
        c.lineTo(x + (11 + k * 26) * s, y - 6 * s);
        c.stroke();
      }
    }
  }
}

/** A colour, lighter or darker. */
function shade(hex: string, by: number) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v * by + (by > 1 ? 10 * (by - 1) : 0))));
  return `rgb(${ch(n >> 16)},${ch((n >> 8) & 255)},${ch(n & 255)})`;
}

/** Prints every card. `width` is one card's width in pixels. */
export function cards(width: number) {
  const [w, h] = [width, Math.round(width / ASPECT)];
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [w * GRID.cols, h * GRID.rows];
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  const draw = () => {
    const c = canvas.getContext('2d')!;
    const u = w / 256;
    LISTINGS.forEach((l, i) => {
      const [x0, y0] = [(i % GRID.cols) * w, Math.floor(i / GRID.cols) * h];
      const look = LOOKS[l.look];
      c.save();
      c.translate(x0, y0);
      // The card: printed paper.
      c.fillStyle = '#ece6da';
      c.fillRect(0, 0, w, h);
      // The photo, a little inset, of the couch against its wall.
      const [px, py, pw, ph] = [10 * u, 10 * u, w - 20 * u, 178 * u];
      c.save();
      c.beginPath();
      c.roundRect(px, py, pw, ph, 5 * u);
      c.clip();
      const wall = c.createLinearGradient(0, py, 0, py + ph);
      wall.addColorStop(0, look.wall[0]);
      wall.addColorStop(1, look.wall[1]);
      c.fillStyle = wall;
      c.fillRect(px, py, pw, ph);
      // Window light falling across the wall from one side.
      const sun = c.createRadialGradient(px + pw * (i % 2 ? 0.15 : 0.85), py, 0, px + pw * (i % 2 ? 0.15 : 0.85), py, pw * 0.9);
      sun.addColorStop(0, 'rgba(255,248,232,0.35)');
      sun.addColorStop(1, 'rgba(255,248,232,0)');
      c.fillStyle = sun;
      c.fillRect(px, py, pw, ph);
      const floorY = py + ph * 0.78;
      c.fillStyle = look.floor;
      c.fillRect(px, floorY, pw, ph - (floorY - py));
      c.fillStyle = 'rgba(0,0,0,0.18)';
      c.fillRect(px, floorY, pw, 2 * u);
      // Phone photos are never square on: each couch sits a little off centre, at its own size.
      const cw = pw * (0.7 + ((i * 17) % 9) * 0.02);
      couch(c, look, px + (pw - cw) / 2 + (((i * 29) % 7) - 3) * u * 2, floorY + 6 * u, cw);
      // A gentle vignette, as a phone's lens leaves.
      const v = c.createRadialGradient(px + pw / 2, py + ph / 2, ph * 0.3, px + pw / 2, py + ph / 2, pw * 0.8);
      v.addColorStop(0, 'rgba(0,0,0,0)');
      v.addColorStop(1, 'rgba(0,0,0,0.3)');
      c.fillStyle = v;
      c.fillRect(px, py, pw, ph);
      c.restore();

      // Price, then what it is and how far.
      c.fillStyle = '#141518';
      c.textBaseline = 'alphabetic';
      c.font = `700 ${54 * u}px "Archivo Variable", Arial, sans-serif`;
      c.fillText(`$${l.price}`, 14 * u, 250 * u);
      c.fillStyle = '#3d3c38';
      c.font = `500 ${24 * u}px "Archivo Variable", Arial, sans-serif`;
      c.fillText(l.title, 14 * u, 282 * u, w - 28 * u);
      c.fillStyle = '#76736b';
      c.font = `500 ${20 * u}px "Archivo Variable", Arial, sans-serif`;
      c.fillText(`${l.miles} mi away`, 14 * u, 308 * u);
      c.restore();
    });
    texture.needsUpdate = true;
  };
  draw();
  void document.fonts.load('700 54px "Archivo Variable"').then(draw, () => {});
  return texture;
}
