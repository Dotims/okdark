import type { CSSProperties } from 'react';
import { literalOut } from '../../src/core/color/roles.ts';
import type { Params, Role } from '../../src/core/color/roles.ts';

/** Colours of an ordinary light page and the role each one plays in it. */
const PAINT: Record<string, readonly [color: string, role: Role]> = {
  page: ['#ffffff', 'bg'],
  ink: ['#212529', 'fg'],
  soft: ['#6c757d', 'fg'],
  link: ['#0d6efd', 'fg'],
  card: ['#f3f5f7', 'bg'],
  edge: ['#dee2e6', 'bd'],
  field: ['#ffffff', 'bg'],
  rim: ['#b6bdc4', 'bd'],
  primary: ['#0d6efd', 'bg'],
  success: ['#198754', 'bg'],
  danger: ['#dc3545', 'bg'],
  on: ['#ffffff', 'fg'],
  code: ['#fdf0f5', 'bg'],
  codeink: ['#c2255c', 'fg'],
};

const ROWS = [
  ['1042', 'Anna Nowak', '120.00'],
  ['1043', 'Piotr Lis', '84.50'],
  ['1044', 'Ewa Maj', '310.00'],
] as const;

/** A small light page. With parameters it is painted the way the engine paints a real one. */
export function Sample({ params }: { params: Params | null }) {
  const paint = Object.entries(PAINT).map(([name, [color, role]]) => [
    `--s-${name}`,
    params ? literalOut(color, role, params) : color,
  ]);
  return (
    <div
      className="sample"
      style={
        { ...Object.fromEntries(paint), colorScheme: params ? 'dark' : 'light' } as CSSProperties
      }
    >
      <h2>Orders</h2>
      <p>
        3 orders wait for a decision. Read the <a>delivery guide</a> before you confirm one.
      </p>
      <div className="s-card">
        <div className="s-fields">
          <span>
            Customer
            <input readOnly tabIndex={-1} defaultValue="Anna Nowak" />
          </span>
          <span>
            Quantity
            <input readOnly tabIndex={-1} defaultValue="12" />
          </span>
        </div>
        <span className="s-check">
          <input type="checkbox" readOnly tabIndex={-1} defaultChecked />
          Send a confirmation
        </span>
        <div className="s-buttons">
          <b data-kind="primary">Save</b>
          <b data-kind="success">Confirm</b>
          <b data-kind="danger">Delete</b>
        </div>
      </div>
      <table>
        <thead>
          <tr>
            <th>Order</th>
            <th>Customer</th>
            <th>Total</th>
          </tr>
        </thead>
        <tbody>
          {ROWS.map(([order, customer, total]) => (
            <tr key={order}>
              <td>{order}</td>
              <td>{customer}</td>
              <td>{total}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <code>GET /orders/1042?expand=items</code>
    </div>
  );
}
