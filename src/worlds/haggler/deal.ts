/**
 * The example run, and the rules the agent follows in it. Pure data and arithmetic, no imports, so the scene, the page and a
 * quick check in Node all read the same numbers. Listings, sellers and messages are made up for this page; nothing here
 * calls a model.
 */

/** What the visitor's buyer asked for. Haggler's own default target is 70% of the most you'll pay. */
export const WANT = { item: 'black couch', max: 400 };
export const TARGET = Math.round(WANT.max * 0.7);

export interface Listing {
  price: number;
  /** Which couch picture its card shows. */
  look: number;
  title: string;
  miles: number;
}

const round5 = (v: number) => Math.round(v / 5) * 5;

/** Forty listings a search might bring back, by asking price. Three of them are the sellers it talks to. */
const PRICES = [
  185, 199, 210, 220, 225, 235, 240, 245, 249, 250, 255, 255, 259, 260, 265, 269, 270, 275, 275, 275,
  275, 280, 285, 289, 290, 295, 299, 300, 300, 305, 315, 320, 325, 340, 350, 360, 375, 395, 420, 450,
];
const TITLES = ['3-seat sofa', 'Sleeper sofa', 'Loveseat', 'Sectional', 'Mid-century sofa', 'Futon couch', 'Tufted sofa', 'Leather sofa'];
export const LISTINGS: Listing[] = PRICES.map((price, i) => ({
  price,
  look: (i * 7 + 3) % 8,
  title: TITLES[(i * 5 + 1) % TITLES.length],
  miles: 2 + ((i * 13) % 23),
}));

/** The three it picks, as indexes into LISTINGS, in the order of the board's rows: A, B, C. */
export const PICKS = [PRICES.indexOf(340), PRICES.indexOf(320), PRICES.indexOf(395)];
LISTINGS[PICKS[0]] = { ...LISTINGS[PICKS[0]], look: 0, title: '3-seat sofa', miles: 4 };
LISTINGS[PICKS[1]] = { ...LISTINGS[PICKS[1]], look: 2, title: 'Mid-century sofa', miles: 9 };
LISTINGS[PICKS[2]] = { ...LISTINGS[PICKS[2]], look: 7, title: 'Leather sofa', miles: 6 };
export const ROWS = ['A', 'B', 'C'];

function quantile(sorted: number[], q: number) {
  const at = (sorted.length - 1) * q;
  const lo = Math.floor(at);
  return sorted[lo] + (sorted[Math.min(lo + 1, sorted.length - 1)] - sorted[lo]) * (at - lo);
}
const sorted = PRICES.slice().sort((a, b) => a - b);
/** What these couches usually ask: the middle half of the listings, and the one in the middle. */
export const FAIR = { low: round5(quantile(sorted, 0.25)), high: round5(quantile(sorted, 0.75)), mid: round5(quantile(sorted, 0.5)) };

/** The rules. Opening offer, walk-away limit and how much each step gives up, all from the fair price. */
export const RULES = {
  open: round5(FAIR.mid * 0.8),
  limit: Math.min(WANT.max, round5(FAIR.mid * 1.08)),
  steps: [40, 20, 10, 5],
  /** This far over its limit, one refusal to move is enough to walk away. */
  far: 60,
};

export type Move =
  | { kind: 'ask'; price: number } // the seller names a price, the same or lower
  | { kind: 'bluff' } // "someone else wants it", price unchanged
  | { kind: 'take' }; // the seller takes the agent's offer

export type Action = 'open' | 'counter' | 'hold' | 'accept' | 'walk' | 'thank';
export interface Decision {
  action: Action;
  /** The agent's offer after this turn, or the agreed price. */
  offer: number;
  say: string;
  /** Why, in a few words: Haggler's agent writes down a reason with every move. */
  why: string;
}

/** One conversation with one seller, as the agent sees it. */
export class Talk {
  ask: number;
  offer = 0;
  step = 0;
  holds = 0;
  done: null | 'deal' | 'walked' | 'thanked' = null;
  price = 0;

  asking: number;

  constructor(asking: number) {
    this.asking = this.ask = asking;
  }

  open(): Decision {
    this.offer = RULES.open;
    return { action: 'open', offer: this.offer, say: `Hi! Is the couch still available? I could do $${this.offer} and pick it up this week.`, why: `Open below the $${FAIR.mid} fair price, to leave room to come up.` };
  }

  /** The agent's answer to the seller's move. */
  reply(move: Move): Decision {
    if (move.kind === 'take') return this.close(this.offer, `Great, $${this.offer} it is. When can I pick it up?`, 'The seller took its offer.');
    const was = this.ask;
    if (move.kind === 'ask') this.ask = Math.min(this.ask, move.price);
    const moved = this.ask < was;
    this.holds = moved ? 0 : this.holds + 1;
    const S = this.ask;
    const step = RULES.steps[Math.min(this.step, RULES.steps.length - 1)];
    const next = Math.min(this.offer + step, RULES.limit);

    // Close enough: the seller's price is within one more of its steps, and under its limit.
    if (S <= next) return this.close(S, `Deal at $${S}! When can I pick it up?`, `$${S} is within its next step. Take it.`);
    // Above its limit and not moving (at once when far above it), or still above it after its best offer: walk away.
    if (S > RULES.limit && (this.holds >= 2 || (this.holds >= 1 && S >= RULES.limit + RULES.far) || this.offer >= RULES.limit)) {
      this.done = 'walked';
      return { action: 'walk', offer: this.offer, say: "No worries. That's more than similar couches go for. Good luck with the sale!", why: `$${S} is over its $${RULES.limit} limit, and not coming down.` };
    }
    // Pressure is not a new reason to pay more: hold, and offer something else instead.
    if (move.kind === 'bluff') return { action: 'hold', offer: this.offer, say: `No problem. I can come today with cash. $${this.offer} still works for me.`, why: "Pressure isn't a reason to pay more. Hold, and offer speed instead." };
    if (!moved && this.step > 0) return { action: 'hold', offer: this.offer, say: `I understand. My offer of $${this.offer} stands if you change your mind.`, why: 'The seller did not move, so neither does it.' };

    const by = next - this.offer;
    this.offer = next;
    this.step++;
    if (this.step === 1) return { action: 'counter', offer: next, say: `Similar couches nearby are listed for $${FAIR.low}–$${FAIR.high}. Could you do $${next}?`, why: `Back the offer with real prices. Come up $${by}.` };
    if (next >= RULES.limit) return { action: 'counter', offer: next, say: `$${next} is the most I can do. Cash, and I'll pick it up today.`, why: `That's its limit. It won't go past $${RULES.limit}.` };
    return { action: 'counter', offer: next, say: `I can stretch to $${next}. Cash, and I'll pick it up today.`, why: `Come up only $${by}, less than last time.` };
  }

  /** It found a better deal elsewhere, so it lets this seller go politely. */
  thank(): Decision {
    this.done = 'thanked';
    return { action: 'thank', offer: this.offer, say: 'Thanks for your time! I found one elsewhere.', why: 'It closed a better deal with another seller.' };
  }

  private close(price: number, say: string, why: string): Decision {
    this.done = 'deal';
    this.price = this.offer = price;
    return { action: 'accept', offer: price, say, why };
  }
}

/** One line of a conversation, timed in the replay. */
export interface Message {
  row: number;
  at: number;
  from: 'agent' | 'seller';
  say: string;
  why?: string;
  /** What the agent decided, for its own messages. */
  action?: Action;
  /** The seller's price on the board after this message. */
  ask: number;
  /** The agent's offer after this message. */
  offer: number;
  end?: Talk['done'];
}

/** What each seller says, in turn, and when. The agent's answers come from the rules above. */
const SELLERS: { asking: number; says: { at: number; move: Move; say: string }[] }[] = [
  {
    asking: 340, says: [
      { at: 23.0, move: { kind: 'ask', price: 310 }, say: "It's available! Lowest I'd go is $310." },
      { at: 28.6, move: { kind: 'ask', price: 295 }, say: 'I could do $295.' },
      { at: 34.6, move: { kind: 'ask', price: 285 }, say: "Make it $285 and it's yours." },
    ],
  },
  {
    asking: 320, says: [
      { at: 23.5, move: { kind: 'ask', price: 305 }, say: 'Still here. I can do $305.' },
      { at: 29.1, move: { kind: 'ask', price: 300 }, say: '$300, final.' },
      { at: 35.1, move: { kind: 'ask', price: 300 }, say: "Sorry, $300's the lowest." },
    ],
  },
  {
    asking: 395, says: [
      { at: 24.0, move: { kind: 'ask', price: 380 }, say: "It's real leather. Firm at $380." },
      { at: 35.6, move: { kind: 'ask', price: 380 }, say: 'Still $380.' },
    ],
  },
];
/** When the agent sends its turns, and which sellers it answers at each. */
const TURNS: { at: number; rows: number[] }[] = [
  { at: 21.0, rows: [0, 1, 2] },
  { at: 26.6, rows: [0, 1, 2] },
  { at: 32.6, rows: [0, 1] },
  { at: 37.7, rows: [2] },
  { at: 42.7, rows: [0] },
];
/** Once one seller agrees, the others are thanked: this long after. */
const THANKS = 0.8;

/** The whole replay's conversations, worked out once from the sellers' lines and the rules. */
function play() {
  const talks = SELLERS.map((s) => new Talk(s.asking));
  const heard = SELLERS.map(() => 0);
  const out: Message[] = [];
  const pending: Move[] = SELLERS.map(() => ({ kind: 'ask', price: 0 }) as Move);
  for (const turn of TURNS) {
    // Every seller's lines up to this turn arrive first.
    for (let r = 0; r < SELLERS.length; r++)
      while (heard[r] < SELLERS[r].says.length && SELLERS[r].says[heard[r]].at < turn.at) {
        const line = SELLERS[r].says[heard[r]++];
        pending[r] = line.move;
        const ask = line.move.kind === 'ask' ? Math.min(talks[r].ask, line.move.price) : talks[r].ask;
        out.push({ row: r, at: line.at, from: 'seller', say: line.say, ask, offer: talks[r].offer });
      }
    for (const r of turn.rows) {
      const t = talks[r];
      if (t.done) continue;
      const d = t.offer === 0 ? t.open() : t.reply(pending[r]);
      pending[r] = { kind: 'ask', price: Infinity };
      out.push({ row: r, at: turn.at + r * 0.25, from: 'agent', say: d.say, why: d.why, action: d.action, ask: t.ask, offer: d.offer, end: t.done });
      if (t.done === 'deal')
        talks.forEach((o, k) => {
          if (o.done) return;
          const e = o.thank();
          out.push({ row: k, at: turn.at + THANKS + k * 0.2, from: 'agent', say: e.say, why: e.why, action: e.action, ask: o.ask, offer: o.offer, end: 'thanked' });
        });
    }
  }
  out.sort((a, b) => a.at - b.at);
  return { messages: out, talks };
}
export const REPLAY = play();
const won = REPLAY.talks.find((t) => t.done === 'deal')!;
export const RESULT = { asking: won.asking, price: won.price, saved: won.asking - won.price, pct: Math.round(((won.asking - won.price) / won.asking) * 100), row: REPLAY.talks.indexOf(won) };

/** The visitor's turn: they hold the couch, and these are the replies they can send. */
export interface Choice {
  label: string;
  move: Move;
  /** What the seller's message says. */
  say: string;
}
export function choices(t: Talk): Choice[] {
  const S = t.ask;
  const out: Choice[] = [];
  const down = round5(S - 20);
  const mid = round5((S + t.offer) / 2);
  out.push({ label: `Hold at $${S}`, move: { kind: 'ask', price: S }, say: `I'm keeping it at $${S}.` });
  if (mid > t.offer && mid < S - 5) out.push({ label: `Meet halfway: $${mid}`, move: { kind: 'ask', price: mid }, say: `Meet me halfway? $${mid}.` });
  if (down > t.offer && down !== mid) out.push({ label: `Drop to $${down}`, move: { kind: 'ask', price: down }, say: `Okay, I can do $${down}.` });
  out.push({ label: '“Someone else wants it”', move: { kind: 'bluff' }, say: 'Someone else is coming to see it tonight.' });
  out.push({ label: `Take $${t.offer}`, move: { kind: 'take' }, say: `Fine, $${t.offer} works.` });
  return out;
}
