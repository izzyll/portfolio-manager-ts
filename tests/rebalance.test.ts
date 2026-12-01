import { Portfolio, PriceUnavailableError, RebalancePlan, Stock, TradeAction, TradeOrder } from '../src';
import { fixed, makeStock, plain } from './helpers';

const { BUY, SELL } = TradeAction;

describe('Portfolio.rebalance', () => {
  const meta = makeStock('META', 500);
  const aapl = makeStock('AAPL', 200);
  const allocation = [
    { stock: meta, weight: '0.40' },
    { stock: aapl, weight: '0.60' },
  ];

  const orderFor = (plan: RebalancePlan, symbol: string): TradeOrder => {
    const matches = plan.orders.filter((o) => o.symbol === symbol);
    expect(matches).toHaveLength(1);
    return matches[0]!;
  };

  it('solves the challenge example (40% META / 60% AAPL)', async () => {
    const portfolio = new Portfolio({
      holdings: [
        { stock: meta, shares: 10 },
        { stock: aapl, shares: 50 },
      ],
      allocation,
    });

    expect((await portfolio.totalValue()).toString()).toBe('15000');
    const plan = await portfolio.rebalance();

    expect(plan.totalValue.toFixed(2)).toBe('15000.00');
    expect(plan.isBalanced).toBe(false);
    expect(plan.orders.map(plain)).toEqual([
      { symbol: 'AAPL', action: SELL, shares: '5', price: '200', value: '1000.00' },
      { symbol: 'META', action: BUY, shares: '2', price: '500', value: '1000.00' },
    ]);
    expect(plan.sells.map((o) => o.symbol)).toEqual(['AAPL']);
    expect(plan.buys.map((o) => o.symbol)).toEqual(['META']);
  });

  it('is cash neutral (sum of buys equals sum of sells)', async () => {
    const plan = await new Portfolio({
      holdings: [
        { stock: meta, shares: 10 },
        { stock: aapl, shares: 50 },
      ],
      allocation,
    }).rebalance();
    const sum = (orders: readonly TradeOrder[]) =>
      orders.reduce((acc, o) => acc.plus(o.value), plan.totalValue.minus(plan.totalValue));
    expect(sum(plan.buys).equals(sum(plan.sells))).toBe(true);
  });

  it('returns an empty plan when already balanced', async () => {
    const plan = await new Portfolio({
      holdings: [
        { stock: meta, shares: 12 },
        { stock: aapl, shares: 45 },
      ],
      allocation,
    }).rebalance();
    expect(plan.isBalanced).toBe(true);
    expect(plan.orders).toEqual([]);
  });

  it('sells all of a held stock that is not in the allocation', async () => {
    const tsla = makeStock('TSLA', 250);
    const plan = await new Portfolio({
      holdings: [
        { stock: meta, shares: 10 },
        { stock: aapl, shares: 50 },
        { stock: tsla, shares: 4 },
      ],
      allocation,
    }).rebalance();

    expect(plain(orderFor(plan, 'TSLA'))).toEqual({
      symbol: 'TSLA', action: SELL, shares: '4', price: '250', value: '1000.00',
    });
    expect(plain(orderFor(plan, 'META'))).toMatchObject({ action: BUY, shares: '2.8' });
    expect(plain(orderFor(plan, 'AAPL'))).toMatchObject({ action: SELL, shares: '2' });
  });

  it('buys an allocated stock that is not held yet', async () => {
    const plan = await new Portfolio({ holdings: [{ stock: aapl, shares: 50 }], allocation }).rebalance();
    expect(plan.orders.map(plain)).toEqual([
      { symbol: 'AAPL', action: SELL, shares: '20', price: '200', value: '4000.00' },
      { symbol: 'META', action: BUY, shares: '8', price: '500', value: '4000.00' },
    ]);
  });

  it('quantizes fractional shares to 6 decimals', async () => {
    const pricyMeta = makeStock('META', 300);
    const cheapAapl = makeStock('AAPL', 100);
    const plan = await new Portfolio({
      holdings: [{ stock: cheapAapl, shares: 10 }],
      allocation: [{ stock: pricyMeta, weight: 1 }],
    }).rebalance();
    expect(plain(orderFor(plan, 'META'))).toMatchObject({ shares: '3.333333', value: '1000.00' });
  });

  it('handles a three-way allocation with rounded weights', async () => {
    const [a, b, c] = ['A', 'B', 'C'].map((s) => makeStock(s, 10)) as [Stock, Stock, Stock];
    const plan = await new Portfolio({
      holdings: [{ stock: a, shares: 100 }],
      allocation: [
        { stock: a, weight: '0.3333' },
        { stock: b, weight: '0.3333' },
        { stock: c, weight: '0.3334' },
      ],
    }).rebalance();
    expect(plan.orders.map(plain)).toEqual([
      { symbol: 'A', action: SELL, shares: '66.67', price: '10', value: '666.70' },
      { symbol: 'B', action: BUY, shares: '33.33', price: '10', value: '333.30' },
      { symbol: 'C', action: BUY, shares: '33.34', price: '10', value: '333.40' },
    ]);
  });

  it('produces exact results from JavaScript number inputs', async () => {
    const x = makeStock('X', 0.1);
    const y = makeStock('Y', 0.2);
    const plan = await new Portfolio({
      holdings: [{ stock: x, shares: 30 }],
      allocation: [
        { stock: x, weight: 0.5 },
        { stock: y, weight: 0.5 },
      ],
    }).rebalance();
    expect(plain(orderFor(plan, 'X'))).toMatchObject({ shares: '15', value: '1.50' });
    expect(plain(orderFor(plan, 'Y'))).toMatchObject({ shares: '7.5', value: '1.50' });
  });

  it('lists sells before buys, each sorted by symbol', async () => {
    const stocks = ['D', 'C', 'B', 'A'].map((s) => makeStock(s, 10));
    const shares: Record<string, number> = { A: 40, B: 10, C: 40, D: 10 };
    const plan = await new Portfolio({
      holdings: stocks.map((stock) => ({ stock, shares: shares[stock.symbol]! })),
      allocation: stocks.map((stock) => ({ stock, weight: '0.25' })),
    }).rebalance();
    expect(plan.orders.map((o) => [o.action, o.symbol])).toEqual([
      [SELL, 'A'],
      [SELL, 'C'],
      [BUY, 'B'],
      [BUY, 'D'],
    ]);
  });

  it('skips trades smaller than minTradeValue', async () => {
    const portfolio = new Portfolio({
      holdings: [
        { stock: meta, shares: '10.01' },
        { stock: aapl, shares: 50 },
      ],
      allocation,
    });
    expect((await portfolio.rebalance({ minTradeValue: 996 })).orders).toHaveLength(2);
    expect((await portfolio.rebalance({ minTradeValue: 998 })).orders).toEqual([]);
  });

  it.each([
    ['no holdings', [] as { stock: Stock; shares: number }[]],
    ['zero shares', [{ stock: meta, shares: 0 }, { stock: aapl, shares: 0 }]],
  ])('returns an empty plan for an empty portfolio (%s)', async (_label, holdings) => {
    const plan = await new Portfolio({ holdings, allocation }).rebalance();
    expect(plan.totalValue.isZero()).toBe(true);
    expect(plan.orders).toEqual([]);
    expect(plan.isBalanced).toBe(true);
  });

  it('ignores a zero-share holding that is not allocated', async () => {
    const tsla = makeStock('TSLA', 250);
    const plan = await new Portfolio({
      holdings: [
        { stock: meta, shares: 12 },
        { stock: aapl, shares: 45 },
        { stock: tsla, shares: 0 },
      ],
      allocation,
    }).rebalance();
    expect(plan.orders).toEqual([]);
  });

  it('fetches each price exactly once per rebalance', async () => {
    const calls: Record<string, number> = { META: 0, AAPL: 0 };
    const counting = (symbol: string, price: number) => () => {
      calls[symbol]! += 1;
      return price;
    };
    const m = new Stock('META', counting('META', 500));
    const a = new Stock('AAPL', counting('AAPL', 200));
    await new Portfolio({
      holdings: [
        { stock: m, shares: 10 },
        { stock: a, shares: 50 },
      ],
      allocation: [
        { stock: m, weight: '0.4' },
        { stock: a, weight: '0.6' },
      ],
    }).rebalance();
    expect(calls).toEqual({ META: 1, AAPL: 1 });
  });

  it('aborts the whole rebalance when a price is unavailable', async () => {
    const nvda = new Stock('NVDA', fixed(null));
    const portfolio = new Portfolio({
      holdings: [{ stock: meta, shares: 10 }],
      allocation: [
        { stock: meta, weight: '0.5' },
        { stock: nvda, weight: '0.5' },
      ],
    });
    await expect(portfolio.rebalance()).rejects.toThrow(PriceUnavailableError);
  });

  it('treats the same ticker in holdings and allocation as one position', async () => {
    const plan = await new Portfolio({
      holdings: [{ stock: makeStock('meta', 500), shares: 10 }],
      allocation: [{ stock: makeStock('META', 500), weight: 1 }],
    }).rebalance();
    expect(plan.orders).toEqual([]);
  });
});
