// What has a mass in the popup: the dial, the lever and the strip of the display. They share one
// frame loop, and it ends as soon as all of them rest.
import { isCalm } from './calm.ts';
import { LAST, NAMES } from './scale.ts';

const STEP = 1 / 480;
/** How far a hand can pull the dial past its ends, in marks. */
const GIVE = 1.1;
const NAMED = [...new Set(NAMES.map(({ mark }) => mark))];

const clamp = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x));

/** Near a notch the hand feels nothing move, between two of them it goes at once. */
function notch(x: number, power: number) {
  const n = Math.round(x);
  return n + Math.sign(x - n) * 0.5 * Math.abs(2 * (x - n)) ** power;
}

class Body {
  x: number;
  v = 0;
  aim: number;
  constructor(x: number) {
    this.x = this.aim = x;
  }
  push(acceleration: number) {
    this.v += acceleration * STEP;
    this.x += this.v * STEP;
  }
  /** An end that throws it back with a part of its speed. */
  wall(min: number, max: number, back: number) {
    if (this.x >= min && this.x <= max) return;
    this.x = clamp(this.x, min, max);
    this.v *= -back;
  }
  settle(x: number, near = 0.002, slow = 0.03) {
    if (Math.abs(this.x - x) > near || Math.abs(this.v) > slow) return false;
    this.x = x;
    this.v = 0;
    return true;
  }
}

/** x counts marks of the scale. */
class Dial extends Body {
  mode: 'to' | 'held' | 'free' = 'to';
  get mark() {
    return clamp(Math.round(this.x), 0, LAST);
  }
  /** Where a hand has it: it catches on the marks, and past the ends it gives only a little. */
  private get grip() {
    if (this.aim < 0) return -GIVE * (1 - Math.exp(this.aim / 3));
    if (this.aim > LAST) return LAST + GIVE * (1 - Math.exp((LAST - this.aim) / 3));
    const name = NAMED.find((mark) => Math.abs(this.aim - mark) < 0.85);
    if (name === undefined) return notch(this.aim, 1.9);
    const off = this.aim - name;
    return name + Math.sign(off) * 0.85 * Math.abs(off / 0.85) ** 3;
  }
  step() {
    if (this.mode === 'held') {
      this.push(1300 * (this.grip - this.x) - 50 * this.v);
      this.wall(-GIVE, LAST + GIVE, 0);
    } else if (this.mode === 'to') {
      this.push(330 * (this.aim - this.x) - 26 * this.v);
      this.wall(0, LAST, 0.35);
    } else {
      // it rolls over the marks until one of them is stronger than what is left of the swing
      const off = this.x - this.mark;
      const pull = NAMED.includes(this.mark) ? 2800 : 1000;
      const well = Math.sin(2 * Math.PI * clamp(off, -0.47, 0.47)) / (2 * Math.PI);
      const past = Math.abs(off) > 0.5 ? 900 * off : 0;
      const drag = 4 + Math.max(0, 12 - Math.abs(this.v)) * 1.9;
      this.push(-drag * this.v - pull * well - past);
      this.wall(-0.4, LAST + 0.4, 0.3);
    }
  }
  rest() {
    if (this.mode === 'held') return this.settle(this.grip);
    return this.settle(this.mode === 'to' ? this.aim : this.mark, 0.004, 0.06);
  }
  jump() {
    this.x = this.mode === 'free' ? this.mark : clamp(Math.round(this.aim), 0, LAST);
    this.v = 0;
  }
}

/** 0 is up, 2 is down. */
class Lever extends Body {
  held = false;
  private get grip() {
    return this.held ? notch(clamp(this.aim, 0, 2), 2.8) : this.aim;
  }
  step() {
    this.push(1500 * (this.grip - this.x) - 44 * this.v);
    this.wall(0, 2, 0.3);
  }
  rest() {
    return this.settle(this.grip);
  }
  jump() {
    this.x = Math.round(this.grip);
    this.v = 0;
  }
}

/** The strip of the display. It does not swing: the next of its 4 faces would flash at the edge. */
class Drum extends Body {
  step() {
    this.push(900 * (this.aim - this.x) - 56 * this.v);
    this.wall(0, 3, 0);
  }
  rest() {
    return this.settle(this.aim, 0.001, 0.02);
  }
  jump() {
    this.x = this.aim;
    this.v = 0;
  }
}

/** Where the settings want everything to be. */
export type Places = { mark: number; lever: number; face: number };
export type Machine = ReturnType<typeof createMachine>;

const browser = {
  calm: isCalm,
  nextFrame: (run: (time: number) => void) => void requestAnimationFrame(run),
};

export function createMachine(first: Places, { calm, nextFrame } = browser) {
  const dial = new Dial(first.mark);
  const lever = new Lever(first.lever);
  const drum = new Drum(first.face);
  const bodies = [dial, lever, drum];
  const watchers = new Set<() => void>();
  let { mark: known, face } = first;
  let onHandMark: ((mark: number) => void) | null = null;
  let running = false;
  let last: number | null = null;
  let rest = 0;

  function show() {
    if (dial.mode !== 'to' && dial.mark !== known) {
      known = dial.mark;
      onHandMark?.(known);
    }
    for (const watcher of watchers) watcher();
  }

  function frame(time: number) {
    rest += last === null ? 1 / 120 : clamp((time - last) / 1000, 0, 0.05);
    last = time;
    for (; rest >= STEP; rest -= STEP) {
      drum.aim = lever.held ? lever.x + 1 : face;
      for (const body of bodies) body.step();
    }
    running = bodies.filter((body) => !body.rest()).length > 0;
    show();
    if (running) nextFrame(frame);
  }

  function wake() {
    if (calm()) {
      lever.jump();
      dial.jump();
      drum.aim = lever.held ? lever.x + 1 : face;
      drum.jump();
      show();
    } else if (!running) {
      running = true;
      last = null;
      nextFrame(frame);
    }
  }

  return {
    dial: dial as Readonly<Pick<Dial, 'x' | 'mode' | 'mark'>>,
    lever: lever as Readonly<Pick<Lever, 'x' | 'held'>>,
    drum: drum as Readonly<Pick<Drum, 'x'>>,
    mark: () => dial.mark,
    /** Calls back now and whenever something has moved. */
    watch(watcher: () => void) {
      watchers.add(watcher);
      watcher();
      return () => void watchers.delete(watcher);
    },
    /** Sends everything to where the settings want it. What a hand holds stays in the hand. */
    follow(next: Places) {
      if (next.mark !== known) {
        known = dial.aim = next.mark;
        dial.mode = 'to';
      }
      if (!lever.held) lever.aim = next.lever;
      face = next.face;
      wake();
    },
    /** The current comes on: the dial shakes, but does not leave its mark. */
    kick() {
      if (calm() || dial.mode === 'held') return;
      dial.aim = known;
      dial.mode = 'to';
      dial.v = 13;
      wake();
    },
    /** Takes the dial in the hand. Every mark it passes from now on is told. */
    holdDial(tell: (mark: number) => void) {
      onHandMark = tell;
      dial.aim = dial.x;
      dial.mode = 'held';
      wake();
      return dial.x;
    },
    turnDial(x: number) {
      dial.aim = x;
      dial.mode = 'held';
      wake();
    },
    /** Lets go. With some speed left it rolls on over the marks. */
    dropDial(speed: number) {
      dial.v = clamp(speed, -95, 95);
      dial.mode = 'free';
      wake();
    },
    moveLever(x: number) {
      lever.held = true;
      lever.aim = x;
      wake();
    },
    dropLever(x: number) {
      lever.held = false;
      lever.aim = x;
      wake();
    },
  };
}
