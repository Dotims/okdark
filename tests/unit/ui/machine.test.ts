import { describe, expect, it } from 'vitest';
import { createMachine } from '../../../src/ui/dimmer/machine.ts';
import { LAST } from '../../../src/ui/dimmer/scale.ts';

const HOME = { mark: 16, lever: 0, face: 1 };

/** A machine with a clock of its own. run() gives the number of frames it asked for. */
function bench(calm = false) {
  let waiting: ((time: number) => void)[] = [];
  let now = 0;
  const machine = createMachine(HOME, {
    calm: () => calm,
    nextFrame: (run) => void waiting.push(run),
  });
  function run(ms = 5000) {
    let frames = 0;
    for (const end = now + ms; waiting.length > 0 && now < end; frames++) {
      now += 1000 / 60;
      const due = waiting;
      waiting = [];
      for (const frame of due) frame(now);
    }
    return frames;
  }
  const places = () => [machine.dial.x, machine.lever.x, machine.drum.x];
  return { machine, run, places, asks: () => waiting.length };
}

describe('the dial, the lever and the display', () => {
  it('ask for no frame before anything happens', () => {
    const { machine, asks } = bench();
    machine.watch(() => {});
    expect(asks()).toBe(0);
  });

  it('show no edge of the next face when the display turns, and nothing past its ends', () => {
    const { machine, run } = bench();
    const seen: number[] = [];
    machine.watch(() => seen.push(machine.drum.x));
    machine.follow({ ...HOME, face: 2 });
    run();
    // a face is 174 px high: this is a quarter of a pixel
    expect(Math.max(...seen)).toBeLessThan(2 + 0.25 / 174);
    for (const face of [3, 0]) {
      machine.follow({ ...HOME, face });
      run();
    }
    expect([Math.min(...seen), Math.max(...seen)]).toEqual([0, 3]);
  });

  it('go where the settings want them, exactly, and rest there', () => {
    const { machine, run, places, asks } = bench();
    machine.follow({ mark: LAST, lever: 2, face: 3 });
    const frames = run();
    expect(places()).toEqual([LAST, 2, 3]);
    expect(asks()).toBe(0);
    expect(frames).toBeGreaterThan(10);
    expect(frames).toBeLessThan(90);
  });

  it('can be sent back on the way', () => {
    const { machine, run, places } = bench();
    machine.follow({ mark: LAST, lever: 2, face: 3 });
    run(80);
    const [dial, lever] = places();
    expect(dial).toBeGreaterThan(HOME.mark);
    expect(lever).toBeGreaterThan(0);
    machine.follow(HOME);
    run();
    expect(places()).toEqual([HOME.mark, HOME.lever, HOME.face]);
  });

  it('stay inside their ends', () => {
    const { machine, run } = bench();
    const seen: number[] = [];
    machine.watch(() => seen.push(machine.dial.x));
    machine.holdDial(() => {});
    machine.turnDial(-3);
    run();
    machine.dropDial(-95);
    run();
    machine.follow({ ...HOME, mark: 1 });
    run();
    machine.holdDial(() => {});
    machine.dropDial(95);
    run();
    expect(Math.min(...seen)).toBeGreaterThanOrEqual(-1.1);
    expect(Math.max(...seen)).toBeLessThanOrEqual(LAST + 1.1);
  });

  it('rest also while something is held and does not move', () => {
    const { machine, run, asks } = bench();
    machine.holdDial(() => {});
    machine.turnDial(20.4);
    run();
    expect(asks()).toBe(0);
    expect(machine.dial.mode).toBe('held');
    machine.moveLever(1.4);
    run();
    expect(asks()).toBe(0);
  });

  it('shake when the current comes on, and tell nobody', () => {
    const { machine, run, places } = bench();
    const told: number[] = [];
    machine.holdDial((mark) => told.push(mark));
    machine.dropDial(0);
    run();
    let far = 0;
    machine.watch(() => (far = Math.max(far, Math.abs(machine.dial.x - HOME.mark))));
    machine.kick();
    run();
    expect(far).toBeGreaterThan(0.2);
    expect(places()[0]).toBe(HOME.mark);
    expect(told).toEqual([]);
  });

  it('are in place at once, without a frame, for a person who asked for less motion', () => {
    const { machine, places, asks } = bench(true);
    machine.follow({ mark: 3, lever: 2, face: 3 });
    expect(places()).toEqual([3, 2, 3]);
    machine.kick();
    machine.holdDial(() => {});
    machine.turnDial(7.2);
    machine.dropDial(60);
    expect(places()[0]).toBe(7);
    expect(asks()).toBe(0);
  });
});

describe('the dial in a hand', () => {
  it('tells every mark it passes once', () => {
    const { machine, run } = bench();
    const told: number[] = [];
    machine.holdDial((mark) => told.push(mark));
    for (let x = 16; x <= 20; x += 0.1) {
      machine.turnDial(x);
      run(16);
    }
    run();
    machine.dropDial(0);
    run();
    expect(told).toEqual([17, 18, 19, 20]);
  });

  it('rolls on after a swing until it lies on a mark', () => {
    const { machine, run } = bench();
    const told: number[] = [];
    machine.holdDial((mark) => told.push(mark));
    machine.dropDial(40);
    run();
    const { x } = machine.dial;
    expect(x).toBeGreaterThan(18);
    expect(Number.isInteger(x)).toBe(true);
    expect(told.at(-1)).toBe(x);
  });

  it('stays there when the settings say what it has told them', () => {
    const { machine, run } = bench();
    machine.holdDial((mark) => machine.follow({ ...HOME, mark }));
    machine.turnDial(12.3);
    run();
    expect(machine.dial.mode).toBe('held');
    // but a change from elsewhere takes it away
    machine.follow({ ...HOME, mark: 30 });
    run();
    expect(machine.dial.x).toBe(30);
  });
});

describe('the lever in a hand', () => {
  it('turns the display along, and settles where it is let go', () => {
    const { machine, run, places } = bench();
    machine.moveLever(1);
    run();
    expect(places().slice(1)).toEqual([1, 2]);
    machine.dropLever(2);
    machine.follow({ ...HOME, lever: 2, face: 3 });
    run();
    expect(places().slice(1)).toEqual([2, 3]);
  });
});
