import './toggle.css';

type Props = {
  /** Where it leans: to the left, not at all, to the right. */
  at: -1 | 0 | 1;
  /** Up and down instead of left and right. */
  upright?: boolean;
};

/** A small lever. It moves by transitions alone, because a list can have hundreds of them. */
export const Toggle = ({ at, upright }: Props) => (
  <span className="toggle" data-at={at} data-upright={upright || undefined} aria-hidden="true">
    <i className="cast" />
    <i className="stem" />
    <i className="tip" />
  </span>
);
