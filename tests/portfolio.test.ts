import {
  DuplicateSymbolError,
  InvalidAllocationError,
  InvalidHoldingError,
  Numeric,
  Portfolio,
} from '../src';
import { bad, makeStock } from './helpers';

describe('Portfolio validation', () => {
  const meta = makeStock('META', 500);
  const aapl = makeStock('AAPL', 200);

  it('rejects an empty allocation', () => {
    expect(() => new Portfolio({ holdings: [{ stock: meta, shares: 1 }], allocation: [] })).toThrow(
      InvalidAllocationError,
    );
  });

  it.each([
    ['0.5', '0.4'],
    ['0.5', '0.6'],
  ])('rejects weights %s + %s that do not sum to 1', (w1, w2) => {
    expect(
      () =>
        new Portfolio({
          holdings: [],
          allocation: [
            { stock: meta, weight: w1 },
            { stock: aapl, weight: w2 },
          ],
        }),
    ).toThrow(InvalidAllocationError);
  });

  it.each([0, -0.4, '1.0001', 'abc', NaN, null, undefined, true])('rejects weight %p', (weight) => {
    expect(
      () =>
        new Portfolio({
          holdings: [],
          allocation: [
            { stock: meta, weight: bad<Numeric>(weight) },
            { stock: aapl, weight: 1 },
          ],
        }),
    ).toThrow(InvalidAllocationError);
  });

  it('accepts weights rounded to 4 decimals and float thirds', () => {
    const [a, b, c] = ['A', 'B', 'C'].map((s) => makeStock(s, 1)) as [any, any, any];
    expect(
      () =>
        new Portfolio({
          holdings: [],
          allocation: [
            { stock: a, weight: '0.3333' },
            { stock: b, weight: '0.3333' },
            { stock: c, weight: '0.3334' },
          ],
        }),
    ).not.toThrow();
    expect(
      () =>
        new Portfolio({
          holdings: [],
          allocation: [a, b, c].map((stock) => ({ stock, weight: 1 / 3 })),
        }),
    ).not.toThrow();
  });

  it.each([-1, '-0.000001', 'abc', NaN, null, undefined])('rejects share quantity %p', (shares) => {
    expect(
      () =>
        new Portfolio({
          holdings: [{ stock: meta, shares: bad<Numeric>(shares) }],
          allocation: [{ stock: meta, weight: 1 }],
        }),
    ).toThrow(InvalidHoldingError);
  });

  it('rejects the same symbol twice in holdings', () => {
    expect(
      () =>
        new Portfolio({
          holdings: [
            { stock: makeStock('meta', 500), shares: 1 },
            { stock: makeStock('META', 500), shares: 2 },
          ],
          allocation: [{ stock: meta, weight: 1 }],
        }),
    ).toThrow(DuplicateSymbolError);
  });

  it('rejects the same symbol twice in the allocation', () => {
    expect(
      () =>
        new Portfolio({
          holdings: [],
          allocation: [
            { stock: makeStock('aapl', 1), weight: '0.5' },
            { stock: makeStock(' AAPL', 1), weight: '0.5' },
          ],
        }),
    ).toThrow(DuplicateSymbolError);
  });

  it('rejects entries whose stock is not a Stock instance', () => {
    expect(
      () =>
        new Portfolio({
          holdings: [{ stock: bad({ symbol: 'META' }), shares: 1 }],
          allocation: [{ stock: meta, weight: 1 }],
        }),
    ).toThrow(TypeError);
  });

  it('rejects a negative or invalid minTradeValue', async () => {
    const portfolio = new Portfolio({
      holdings: [{ stock: meta, shares: 1 }],
      allocation: [{ stock: meta, weight: 1 }],
    });
    await expect(portfolio.rebalance({ minTradeValue: -1 })).rejects.toThrow(RangeError);
    await expect(portfolio.rebalance({ minTradeValue: 'abc' })).rejects.toThrow(RangeError);
  });

  it('exposes every stock it holds or targets', () => {
    const portfolio = new Portfolio({
      holdings: [{ stock: meta, shares: 10 }],
      allocation: [
        { stock: meta, weight: '0.4' },
        { stock: aapl, weight: '0.6' },
      ],
    });
    expect(portfolio.stocks.map((s) => s.symbol).sort()).toEqual(['AAPL', 'META']);
  });
});
