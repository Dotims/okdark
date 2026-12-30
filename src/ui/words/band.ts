import { LAST, NAMES } from '../scale.ts';

/** Names the band has room for, each in the middle of its third. */
const AT = { soft: 1 / 6, default: 1 / 2, oled: 5 / 6 } as const;
export type BandName = keyof typeof AT;

const markNamed = (name: BandName) => NAMES.find(({ value }) => value === name)!.mark;

export const BAND_NAMES = (Object.keys(AT) as BandName[]).map((value) => ({
  value,
  place: AT[value],
  mark: markNamed(value),
}));

/** Between the names the scale is even. Behind the last one everything is black. */
const STOPS = [{ mark: 0, place: 0 }, ...BAND_NAMES];

/** Where a mark of the scale stands, from 0 to 1. */
export function placeOf(mark: number): number {
  const i = Math.max(
    1,
    STOPS.findIndex((stop) => stop.mark >= mark),
  );
  const [from, to] = [STOPS[i - 1]!, STOPS[i]!];
  return from.place + ((mark - from.mark) / (to.mark - from.mark)) * (to.place - from.place);
}

/** The mark that is nearest to a place. */
export function markAt(place: number): number {
  const i = STOPS.findIndex((stop) => stop.place >= place);
  if (i < 0) return LAST;
  if (i === 0) return 0;
  const [from, to] = [STOPS[i - 1]!, STOPS[i]!];
  const share = (place - from.place) / (to.place - from.place);
  return Math.round(from.mark + share * (to.mark - from.mark));
}

/** The name whose third a place is in. */
export const nameAt = (place: number): BandName =>
  BAND_NAMES[Math.min(2, Math.max(0, Math.floor(place * 3)))]!.value;

/** A mark right beside a name is taken for the name: a hand cannot meet it exactly. */
export const caught = (mark: number): number =>
  BAND_NAMES.find((name) => Math.abs(name.mark - mark) <= 1)?.mark ?? mark;
