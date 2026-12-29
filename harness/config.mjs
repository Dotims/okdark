// What the harness enforces and how it looks at a page. The current milestone lives here and nowhere else.
export const MILESTONE = 'M8';
export const MILESTONES = ['M0', 'M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'M8', 'M9'];

/** Default viewport of a fixture. A fixture that needs another one names it in expect.json. */
export const VIEWPORT = { width: 900, height: 800 };

/**
 * docs/TESTING.md section 5. A number is the highest value that passes, null is reported only.
 * lightShare is judged without letters: on a page that is right they alone are 1 to 3% of the pixels.
 */
export const THRESHOLDS = {
  lightShare: 0.02,
  below3: 0,
  below45: null,
  worse: 0,
  probes: 0,
  domDiff: 0,
  failed: 0,
  lost: 0,
  unscoped: 0,
  unclosed: 0,
  asked: null,
  flashFrames: 0,
  consoleErrors: 0,
};

/**
 * Judged only on a fixture that names it. identity: the page is dark by itself, or must print as it is.
 * walks and engineMs are the work counters `walks` and `ms` of the engine probe. engineMs is time on the
 * processor. Above its limit it fails only on a quiet machine.
 */
export const OPTIONAL_METRICS = ['identity', 'walks', 'engineMs'];

/** docs/PLAN.md section 9: the highest value that passes. Only the owner moves one of them. */
export const BUDGETS = {
  engine: 30 * 1024, // bytes
  hook: 2 * 1024,
  walk: 15, // ms for 1000 style rules
  cached: 2, // times the parse of the page's own style sheets
  recalc: 1.5, // times the page alone
  mirror: 2.5, // times the text of the page's own style sheets
  frame: 50, // ms
  idle: 0, // callbacks
  dom: 0, // nodes and attributes
};

/** How far a metric may move from harness/baseline.json before the run fails. Others: not at all. */
export const TOLERANCE = { lightShare: 0.003, identity: 0.0005, engineMs: Infinity };

/** A pixel or a frame counts as light above these. */
export const LIGHT_L = 0.75;
export const LIGHT_FRAME = 0.2;

/** asked above this share of rules is a warning on a fixture with real framework CSS. */
export const ASKED_WARNING = 0.01;

export const VARIANTS = {
  none: 'original',
  flag: 'Chrome flag',
  okdark: 'okdark',
  reference: 'reference engine',
  darkreader: 'Dark Reader',
};
