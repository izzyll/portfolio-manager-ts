import Decimal from 'decimal.js';

export type Numeric = Decimal.Value;

export const MONEY_DECIMALS = 2;
export const SHARE_DECIMALS = 6;
export const WEIGHT_DECIMALS = 4;
export const ROUNDING = Decimal.ROUND_HALF_EVEN;

export const ZERO = new Decimal(0);
export const ONE = new Decimal(1);

const describe = (value: unknown): string =>
  typeof value === 'string' ? JSON.stringify(value) : String(value);

export function toDecimal(value: unknown): Decimal {
  if (typeof value !== 'number' && typeof value !== 'string' && !Decimal.isDecimal(value)) {
    throw new TypeError(`${describe(value)} is not a number`);
  }
  let result: Decimal;
  try {
    result = new Decimal(value as Numeric);
  } catch (cause) {
    throw new RangeError(`${describe(value)} is not a number`, { cause });
  }
  if (!result.isFinite()) {
    throw new RangeError(`${describe(value)} is not a finite number`);
  }
  return result;
}

export { Decimal };
