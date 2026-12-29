/** Errors caught in the engine. After too many of them it takes everything back and stays away. */
export const errors = { count: 0, last: '', gaveUp: false };

const LIMIT = 3;
let giveUp = () => {};
export const onGiveUp = (listener: () => void) => (giveUp = listener);

/** `isFatal`: without what has failed there is nothing to go on with. */
export function fail(error: unknown, isFatal = false) {
  errors.last = String(error);
  if (__PROBE__) console.error('okdark', error);
  errors.count++;
  if (errors.gaveUp || (errors.count < LIMIT && !isFatal)) return;
  errors.gaveUp = true;
  giveUp();
}

/** Time spent in the engine, in test builds: all of it, in walks, and in writing mirrors. */
export const spent = { ms: 0, walk: 0, draw: 0 };
let depth = 0;

/** An entry point of the engine: no error of ours gets out into the page. */
export const guard =
  <A extends unknown[]>(run: (...args: A) => void) =>
  (...args: A) => {
    const start = __PROBE__ && !depth++ ? performance.now() : 0;
    try {
      run(...args);
    } catch (error) {
      fail(error);
    }
    if (__PROBE__ && !--depth) spent.ms += performance.now() - start;
  };
