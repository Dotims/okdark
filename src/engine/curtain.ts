import type { State } from './engine.ts';

// stronger than an !important of the page. No cascade layer: taking one away lays out all text again
const COVERED =
  ':is(html,body,body *:not(img,picture,video,canvas,svg,svg *,iframe,embed,object)):not(#okdark#okdark#okdark)';
/**
 * Dark cover for the time before the mirrors are there (docs/RUNTIME.md section 3). A background
 * image is hidden by its size, so the page still loads it.
 */
export const CURTAIN = `:root{color-scheme:dark!important}
${COVERED},${COVERED}::before,${COVERED}::after{background-color:#121212!important;background-size:0 0!important;color:#e8e8e8!important;border-color:#3a3a3a!important}`;

const LIMIT = 1500;

/** What the cover waits for: links and sheets whose rules are not known yet. */
const holders = new Set<unknown>();
let isDown = false;
let end = Infinity;

export const hold = (key: unknown) => holders.add(key);
export const release = (key: unknown) => holders.delete(key);

/** Do computed colours belong to the cover, and not to the page? */
export const isCovering = () => isDown;

export const isPainted = () => performance.getEntriesByName('first-contentful-paint').length > 0;

/** A page that was painted has turned light: it is covered again while something is awaited. */
export function coverAgain() {
  isDown = true;
  end = performance.now() + LIMIT;
}

/** Smart mode has started. If the curtain is still down it waits for sheets, and not for long. */
export function startCountdown(onEnd: () => void) {
  end = performance.now() + LIMIT;
  // by the clock that is asked below a timer can come 0.1 ms too early
  if (isDown) setTimeout(onEnd, LIMIT + 1);
}

/** Is it still there although its time is over? */
export const isOverdue = () => isDown && performance.now() >= end;

/** Should the document be covered now? */
export function needsCurtain(state: State): boolean {
  const isLoading = state === 'smart' && holders.size > 0 && performance.now() < end;
  const wanted = state === 'waiting' || isLoading;
  // once something was painted it does not come back
  isDown = wanted && (isDown || !isPainted());
  return isDown;
}
