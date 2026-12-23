import { CanvasTexture, Group, Mesh, type MeshStandardMaterial, PlaneGeometry, SRGBColorSpace } from 'three';

/**
 * The board's split-flap cells. Each character is printed across two cards, top half and bottom half. To change, the top
 * card falls forward on its hinge, showing the next character's top behind it and its bottom on its back, one character
 * at a time through the drum, as a real one does.
 */

/** The drum, in the order the cards come round. */
export const DRUM = ' $0123456789-';
/** One character's slot in the picture, in pixels: the shape of a cell on the board. */
const [SW, SH] = [164, 256];
const W = 2176;
/** The cards' size on the board, in its own units (from scripts/blender/objects.py): width, half height, gap at the hinge. */
export const CELL = { w: 0.262, half: 0.205, gap: 0.004 };
/** Where the hinge gap falls in a slot, as a share of its height from the top. */
const SPLIT = [CELL.half / (2 * (CELL.half + CELL.gap)), (CELL.half + 2 * CELL.gap) / (2 * (CELL.half + CELL.gap))];

/** The printed cards: ivory characters on black, one slot per character. Redrawn once the page's font has loaded. */
export function drum() {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [W, SH];
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  const draw = () => {
    const c = canvas.getContext('2d')!;
    for (let k = 0; k < DRUM.length; k++) {
      const x = k * SW;
      const card = c.createLinearGradient(0, 0, 0, SH);
      card.addColorStop(0, '#17181b');
      card.addColorStop(SPLIT[0], '#0f1012');
      card.addColorStop(SPLIT[1], '#141518');
      card.addColorStop(1, '#0b0c0e');
      c.fillStyle = card;
      c.fillRect(x, 0, SW, SH);
      c.fillStyle = '#e4dccb';
      c.textAlign = 'center';
      c.textBaseline = 'alphabetic';
      c.font = `700 ${DRUM[k] === '$' ? 178 : 196}px "Archivo Variable", Arial, sans-serif`;
      if ('fontStretch' in c) (c as CanvasRenderingContext2D & { fontStretch: string }).fontStretch = 'semi-expanded';
      const m = c.measureText('0');
      const h = m.actualBoundingBoxAscent;
      c.fillText(DRUM[k], x + SW / 2, SH / 2 + h / 2, SW * 0.86);
      // Wear at the hinge: the cards are a touch lighter where they bend.
      c.fillStyle = 'rgba(255,255,255,0.035)';
      c.fillRect(x, SH * SPLIT[0] - 3, SW, 3);
      c.fillRect(x, SH * SPLIT[1], SW, 3);
    }
    texture.needsUpdate = true;
  };
  draw();
  void document.fonts.load('700 196px "Archivo Variable"').then(draw, () => {});
  return texture;
}

/** Points a card at one half of one character in the picture. */
function show(geo: PlaneGeometry, k: number, top: boolean) {
  const [u0, u1] = [(k * SW + 2) / W, ((k + 1) * SW - 2) / W];
  const [v0, v1] = top ? [1 - SPLIT[0], 1] : [0, 1 - SPLIT[1]];
  const uv = geo.getAttribute('uv');
  uv.setXY(0, u0, v1);
  uv.setXY(1, u1, v1);
  uv.setXY(2, u0, v0);
  uv.setXY(3, u1, v0);
  uv.needsUpdate = true;
}

/** Cards a second: fast enough to sweep past several characters in under a second, slow enough to see each fall. */
const RATE = 15;

export class Cell {
  readonly group = new Group();
  private top: Mesh<PlaneGeometry>;
  private bottom: Mesh<PlaneGeometry>;
  private flap = new Group();
  private front: Mesh<PlaneGeometry>;
  private back: Mesh<PlaneGeometry>;
  private at = 0;
  private want = 0;
  /** How far the falling card has turned, 0 to 1, or -1 while nothing turns. */
  private turn = -1;

  constructor(material: MeshStandardMaterial) {
    const { w, half, gap } = CELL;
    const plane = (flip: boolean) => {
      const g = new PlaneGeometry(w, half);
      if (flip) g.rotateX(Math.PI);
      return g;
    };
    const make = (g: PlaneGeometry) => {
      const m = new Mesh(g, material);
      m.castShadow = false;
      m.receiveShadow = true;
      return m;
    };
    this.top = make(plane(false).translate(0, gap + half / 2, 0));
    this.bottom = make(plane(false).translate(0, -gap - half / 2, 0));
    this.front = make(plane(false).translate(0, gap + half / 2, 0));
    this.back = make(plane(true).translate(0, gap + half / 2, 0));
    // The falling card sits a hair in front of the others, so the two never fight over the same pixels.
    this.flap.position.z = 0.0015;
    this.flap.add(this.front, this.back);
    this.group.add(this.top, this.bottom, this.flap);
    this.paint();
  }

  /** The character this cell should come to rest on. */
  set(ch: string) {
    const k = DRUM.indexOf(ch);
    this.want = k < 0 ? 0 : k;
  }

  /** Turns the drum on. `snap` puts it straight on its character, for reduced motion. */
  tick(dt: number, snap: boolean) {
    if (snap) {
      if (this.at !== this.want || this.turn >= 0) [this.at, this.turn] = [this.want, -1];
      return this.paint();
    }
    if (this.turn < 0 && this.at === this.want) return;
    if (this.turn < 0) this.turn = 0;
    this.turn += dt * RATE;
    while (this.turn >= 1) {
      this.at = (this.at + 1) % DRUM.length;
      this.turn = this.at === this.want ? -1 : this.turn - 1;
      if (this.turn < 0) break;
    }
    this.paint();
  }

  private paint() {
    const next = (this.at + 1) % DRUM.length;
    const turning = this.turn >= 0;
    show(this.top.geometry, turning ? next : this.at, true);
    show(this.bottom.geometry, this.at, false);
    show(this.front.geometry, this.at, true);
    show(this.back.geometry, next, false);
    this.flap.visible = turning;
    // A falling card speeds up as it drops, the way gravity takes it.
    const p = turning ? this.turn * this.turn : 0;
    this.flap.rotation.x = Math.PI * p;
    this.front.visible = p < 0.5;
    this.back.visible = p >= 0.5;
  }
}
