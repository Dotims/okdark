type DmRole = 'bg' | 'fg' | 'bd';

type DmStats = Record<'rules' | 'lost' | 'unscoped' | 'unclosed' | 'asked', number>;

type DmApplied = {
  roots: number;
  sheets: number;
  stats: DmStats;
  blocked: (string | null)[];
  errors: string[];
};

/** What an engine script puts on the page. inject.ts and the reference engine share these names. */
interface Window {
  /** Read once, before the engine is evaluated. */
  __dmParamOverride?: Partial<import('../../src/core/color/roles.ts').Params>;
  __dmApply(extra?: { href: string; css: string }[]): DmApplied;
  __dmWalk(sheet: CSSStyleSheet, base?: string, text?: string): string;
  __dmStats: DmStats;
  __dmMirrorTexts: string[];
  __dmErrors: string[];
  __dmBlocked: (string | null)[];
  __dmLiteral(text: string, role: DmRole): string | null;
  __dmRCS: Record<DmRole, (expression: string, sheer?: boolean) => string>;
  __dmLegacy(value: string): string | null;
  /** First cascade layer of a sheet with this text. */
  __dmLayer(css: string): string | undefined;
  __dmParse(text: string): readonly [L: number, C: number, h: number, alpha: number] | null;
  __dmGate: {
    closed(text: string, strict?: boolean): boolean;
    sure(text: string): boolean;
    fits(head: string, text: string): boolean;
    whole(declaration: string): boolean;
  };
  /** inject-live.ts: random edits of a sheet, the kept mirror against a fresh walk. */
  __dmLive(
    seed: number,
    sheets: number,
    steps: number,
    isBroken?: boolean,
  ): { steps: number; rewritten: number; walked: number; rules: number; wrong: string[] };
  /**
   * inject-recover.ts: a walk that gets the source text only after its first round (`first`,
   * `after`), and a new walk that has it from the start (`whole`). The lists: the count of each.
   * `again`: so many rules were walked a second time.
   */
  __dmRecover(css: string): {
    first: string;
    after: string;
    whole: string;
    lost: number[];
    rules: number[];
    again: number;
  };
  /** inject-patch.ts */
  __dmPatch: typeof import('../../src/engine/patch.ts').patch;
  /** patch.spec.ts: one sheet made equal to another. `fresh`: the rules that were put in for it. */
  patched(from: string, to: string): { works: boolean; isEqual: boolean; fresh: string[] };
}
