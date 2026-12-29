// What a trace of the browser says about the work of the engine. Times are processor time of the thread, in ms.

const CATEGORIES = [
  'devtools.timeline',
  'disabled-by-default-devtools.timeline', // RunTask
  'toplevel', // microtasks
  'v8',
];

/** Records all threads of a page, or of the whole browser with a session of it. Gives the function that ends it. */
export async function record(session) {
  const events = [];
  const add = ({ value }) => events.push(...value);
  session.on('Tracing.dataCollected', add);
  const traceConfig = { recordMode: 'recordAsMuchAsPossible', includedCategories: CATEGORIES };
  await session.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig });
  return async () => {
    const done = new Promise((resolve) => session.once('Tracing.tracingComplete', resolve));
    await session.send('Tracing.end');
    await done;
    session.off('Tracing.dataCollected', add);
    return events;
  };
}

const TASK = 'RunTask';
/** Microtasks after a task. The pages of the bench have none of their own, so they are of the engine. */
const MICROTASKS = 'BlinkScheduler_PerformMicrotaskCheckpoint';
/** Script with an address. FunctionCall is no good for this: it ends before the microtasks of the call. */
const SCRIPT = new Set(['v8.callFunction', 'EvaluateScript']);
const STYLE = new Set(['UpdateLayoutTree', 'Layout']);

/** What the time of an event is spent on: script of us or of the page, or style, which `ours` can have asked for. */
function kindOf({ name, args }, parent, isOurs) {
  if (SCRIPT.has(name)) return isOurs(args?.data?.url ?? '') ? 'ours' : 'page';
  if (name === MICROTASKS && parent === 'other') return 'ours';
  if (STYLE.has(name)) return parent === 'ours' || parent === 'asked' ? 'asked' : 'style';
  return parent;
}

const threadOf = ({ pid, tid }) => `${pid}:${tid}`;
const byStart = (a, b) => a.ts - b.ts || b.dur - a.dur;

/**
 * The tasks of every thread. `start` and `dur` by the clock, the rest on the processor: `ours` is our script, `asked`
 * style and layout inside of it, `style` what the browser did by itself, `page` script of the page, `other` the rest.
 */
export function tasksOf(events, isOurs) {
  const tasks = [];
  const threads = new Map();
  for (const event of events.filter(({ ph }) => ph === 'X').sort(byStart)) {
    const thread = threadOf(event);
    if (!threads.has(thread)) threads.set(thread, []);
    const open = threads.get(thread);
    while (open.length && open.at(-1).end <= event.ts) open.pop();
    const outer = open.at(-1);
    if (!outer && event.name !== TASK) continue;
    const task = outer?.task ?? {
      thread,
      start: event.ts / 1000,
      dur: event.dur / 1000,
      ...{ ours: 0, asked: 0, style: 0, page: 0, other: 0 },
    };
    if (!outer) tasks.push(task);
    const kind = kindOf(event, outer?.kind ?? 'other', isOurs);
    const time = (event.tdur ?? event.dur) / 1000;
    task[kind] += time;
    if (outer) task[outer.kind] -= time;
    open.push({ end: event.ts + event.dur, kind, task });
  }
  return tasks;
}

/**
 * The task that held a thread up for the longest time with work of the engine or with style and layout. Both: what a
 * page has to do because of many new rules comes after our script.
 */
export function longestOf(tasks) {
  let longest = { ms: NaN, script: NaN, style: NaN };
  for (const { ours, asked, style } of tasks) {
    const ms = ours + asked + style;
    if (!(ms <= longest.ms)) longest = { ms, script: ours, style: asked + style };
  }
  return longest;
}

/** Everything that starts script. */
const STARTS = new Set([
  ...['TimerFire', 'FireAnimationFrame', 'FireIdleCallback', 'EventDispatch'],
  ...['RunPostTaskCallback', 'RunYieldContinuation', ...SCRIPT],
]);

/** Each time that script was started, on every thread: when, how, and where it is. */
export function callbacksOf(events) {
  const found = [];
  const ends = new Map();
  for (const event of events
    .filter(({ ph, name }) => ph === 'X' && STARTS.has(name))
    .sort(byStart)) {
    const thread = threadOf(event);
    const url = event.args?.data?.url ?? '';
    const last = ends.get(thread);
    // what is inside of another one belongs to it, and can tell where it is
    if (last && event.ts < last.end) last.callback.url ||= url;
    else {
      const callback = { pid: event.pid, at: event.ts / 1000, name: event.name, url };
      found.push(callback);
      ends.set(thread, { end: event.ts + event.dur, callback });
    }
  }
  return found;
}

/** The process of each page, by the host that the page is from. */
export function processesOf(events) {
  const pages = events.filter(
    ({ name, args }) => name === 'CommitLoad' && args.data.isOutermostMainFrame,
  );
  return new Map(pages.map(({ pid, args }) => [URL.parse(args.data.url)?.host, pid]));
}

/** How long the browser took for each new style of at least `count` elements. */
export const recalcsOf = (events, count) =>
  events
    .filter(({ ph, name }) => ph === 'X' && name === 'UpdateLayoutTree')
    .filter(({ args }) => args.elementCount >= count)
    .map(({ dur, tdur = dur }) => tdur / 1000);
