/** Errors caught in the engine. After too many of them it takes everything back and stays away. */
export const errors = { count: 0, last: '', gaveUp: false };

const LIMIT = 3;
let giveUp = () => {};
export const onGiveUp = (listener: () => void) => (giveUp = listener);

export function fail(error: unknown) {
  errors.last = String(error);
  if (++errors.count !== LIMIT) return;
  errors.gaveUp = true;
  giveUp();
}

/** An entry point of the engine: no error of ours gets out into the page. */
export const guard =
  <A extends unknown[]>(run: (...args: A) => void) =>
  (...args: A) => {
    try {
      run(...args);
    } catch (error) {
      fail(error);
    }
  };
