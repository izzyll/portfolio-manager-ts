import Decimal from 'decimal.js';
import {
  DuplicateSymbolError,
  InvalidAllocationError,
  InvalidHoldingError,
  PortfolioError,
  PriceUnavailableError,
  Stock,
} from '../src';
import { bad, fixed, makeStock } from './helpers';

describe('Stock', () => {
  it('normalizes the symbol (trim + upper case)', () => {
    expect(makeStock('  meta ', 1).symbol).toBe('META');
  });

  it('has a readable string form for logs', () => {
    expect(String(makeStock('meta', 1))).toBe('Stock(META)');
  });

  it.each(['', '   ', null, undefined, 42])('rejects invalid symbol %p', (symbol) => {
    expect(() => new Stock(bad(symbol), fixed(1))).toThrow(TypeError);
  });

  it('returns the current price from a function as a Decimal', async () => {
    const price = await makeStock('META', '512.34').currentPrice();
    expect(price).toBeInstanceOf(Decimal);
    expect(price.toString()).toBe('512.34');
  });

  it('supports async price sources', async () => {
    const stock = new Stock('META', async () => 500);
    expect((await stock.currentPrice()).toString()).toBe('500');
  });

  it('supports provider objects and passes them the normalized symbol', async () => {
    const asked: string[] = [];
    const provider = {
      getPrice: async (symbol: string) => {
        asked.push(symbol);
        return '100';
      },
    };
    const stock = new Stock('aapl', provider);
    expect((await stock.currentPrice()).toString()).toBe('100');
    expect(asked).toEqual(['AAPL']);
  });

  it('does not leak binary floating point noise', async () => {
    expect((await makeStock('X', 0.1).currentPrice()).toString()).toBe('0.1');
  });

  it('reads the latest value from the source on every call', async () => {
    const prices = ['10', '11'];
    const stock = new Stock('X', () => prices.shift()!);
    expect((await stock.currentPrice()).toString()).toBe('10');
    expect((await stock.currentPrice()).toString()).toBe('11');
  });

  it.each([0, -1, '-0.01', null, undefined, 'abc', NaN, Infinity, true, {}])(
    'rejects invalid price %p with PriceUnavailableError',
    async (price) => {
      await expect(makeStock('X', price).currentPrice()).rejects.toThrow(PriceUnavailableError);
    },
  );

  it('wraps a throwing source and keeps the cause', async () => {
    const cause = new Error('feed down');
    const stock = new Stock('X', () => {
      throw cause;
    });
    const error = await stock.currentPrice().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PriceUnavailableError);
    expect((error as Error).message).toContain('X');
    expect((error as Error).cause).toBe(cause);
  });

  it('wraps a rejected async source', async () => {
    const stock = new Stock('X', () => Promise.reject(new Error('timeout')));
    await expect(stock.currentPrice()).rejects.toThrow(PriceUnavailableError);
  });
});

describe('error hierarchy', () => {
  it.each([PriceUnavailableError, InvalidAllocationError, InvalidHoldingError, DuplicateSymbolError])(
    '%p extends PortfolioError and keeps its own name',
    (ErrorClass) => {
      const error = new ErrorClass('boom');
      expect(error).toBeInstanceOf(PortfolioError);
      expect(error).toBeInstanceOf(Error);
      expect(error.name).toBe(ErrorClass.name);
    },
  );
});
