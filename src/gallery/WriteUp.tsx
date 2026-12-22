import type { Exhibit } from '../content/exhibits';
import { go } from './state';

export const plainClick = (e: React.MouseEvent) => !(e.metaKey || e.ctrlKey || e.shiftKey || e.button);

/** The way back, shown first in every world's column. */
export function Back() {
  return <a className="back" href="/" onClick={(e) => plainClick(e) && (e.preventDefault(), go(null))}>Back to the gallery</a>;
}

/** What I did and what came of it, beside a world. */
export function WriteUp({ exhibit }: { exhibit: Exhibit }) {
  return (
    <article className="writeup">
      <Back />
      <h1 tabIndex={-1} data-title>{exhibit.name}</h1>
      <p className="role">{exhibit.role}<br />{exhibit.dates}</p>
      <Details exhibit={exhibit} />
    </article>
  );
}

/** The summary, the points and the links. */
export function Details({ exhibit }: { exhibit: Exhibit }) {
  return (
    <>
      <p className="summary">{exhibit.summary}</p>
      {exhibit.points.length > 0 && <ul>{exhibit.points.map((p) => <li key={p}>{p}</li>)}</ul>}
      {exhibit.links.map((l) => <p key={l.href}><a className="link" href={l.href}>{l.label}</a></p>)}
    </>
  );
}
