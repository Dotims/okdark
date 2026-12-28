/** Runs jobs one after another. A job that fails does not stop the ones behind it. */
export function serial() {
  let last: Promise<unknown> = Promise.resolve();
  return <T>(job: () => Promise<T>): Promise<T> => {
    const result = last.then(job);
    last = result.catch(() => {});
    return result;
  };
}
