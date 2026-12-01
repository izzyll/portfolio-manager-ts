import { Numeric, Stock, TradeOrder } from '../src';

export const fixed = (price: unknown) => (): Numeric => price as Numeric;

export const makeStock = (symbol: string, price: unknown): Stock => new Stock(symbol, fixed(price));

export const plain = (o: TradeOrder) => ({
  symbol: o.symbol,
  action: o.action,
  shares: o.shares.toString(),
  price: o.price.toString(),
  value: o.value.toFixed(2),
});

export const bad = <T>(value: unknown): T => value as T;
