import { Decimal, MONEY_DECIMALS, Numeric, ONE, ROUNDING, SHARE_DECIMALS, WEIGHT_DECIMALS, ZERO, toDecimal } from './decimal';
import { DuplicateSymbolError, InvalidAllocationError, InvalidHoldingError } from './errors';
import { Stock } from './stock';
import { RebalancePlan, TradeAction, TradeOrder } from './trade';

export interface HoldingInput {
  readonly stock: Stock;
  readonly shares: Numeric;
}

export interface AllocationInput {
  readonly stock: Stock;
  readonly weight: Numeric;
}

export interface PortfolioInput {
  readonly holdings: readonly HoldingInput[];
  readonly allocation: readonly AllocationInput[];
}

export interface RebalanceOptions {
  readonly minTradeValue?: Numeric;
}

export class Portfolio {
  private readonly stocksBySymbol = new Map<string, Stock>();
  private readonly holdings: ReadonlyMap<string, Decimal>;
  private readonly allocation: ReadonlyMap<string, Decimal>;

  constructor(input: PortfolioInput) {
    this.holdings = this.parseHoldings(input.holdings);
    this.allocation = this.parseAllocation(input.allocation);
  }

  get stocks(): readonly Stock[] {
    return [...this.stocksBySymbol.values()];
  }

  async totalValue(): Promise<Decimal> {
    return this.valueOf(await this.priceSnapshot());
  }

  async rebalance(options: RebalanceOptions = {}): Promise<RebalancePlan> {
    const threshold = parseThreshold(options.minTradeValue ?? 0);

    const prices = await this.priceSnapshot();
    const total = this.valueOf(prices);
    if (total.isZero()) {
      return new RebalancePlan(ZERO, []);
    }

    const sells: TradeOrder[] = [];
    const buys: TradeOrder[] = [];
    for (const symbol of [...this.stocksBySymbol.keys()].sort()) {
      const price = prices.get(symbol)!;
      const currentValue = (this.holdings.get(symbol) ?? ZERO).times(price);
      const targetValue = total.times(this.allocation.get(symbol) ?? ZERO);
      const delta = targetValue.minus(currentValue);

      const value = delta.abs().toDecimalPlaces(MONEY_DECIMALS, ROUNDING);
      const shares = delta.abs().dividedBy(price).toDecimalPlaces(SHARE_DECIMALS, ROUNDING);
      if (value.isZero() || shares.isZero() || value.lt(threshold)) continue;

      const action = delta.isPositive() ? TradeAction.BUY : TradeAction.SELL;
      (action === TradeAction.BUY ? buys : sells).push({ symbol, action, shares, price, value });
    }

    return new RebalancePlan(total.toDecimalPlaces(MONEY_DECIMALS, ROUNDING), [...sells, ...buys]);
  }

  private async priceSnapshot(): Promise<Map<string, Decimal>> {
    const entries = await Promise.all(
      [...this.stocksBySymbol].map(async ([symbol, stock]) => [symbol, await stock.currentPrice()] as const),
    );
    return new Map(entries);
  }

  private valueOf(prices: ReadonlyMap<string, Decimal>): Decimal {
    let total = ZERO;
    for (const [symbol, shares] of this.holdings) total = total.plus(shares.times(prices.get(symbol)!));
    return total;
  }

  private register(stock: Stock, seen: Set<string>, collection: string): string {
    if (!(stock instanceof Stock)) {
      throw new TypeError(`${collection} entries must reference a Stock instance`);
    }
    if (seen.has(stock.symbol)) {
      throw new DuplicateSymbolError(`${stock.symbol} appears more than once in ${collection}`);
    }
    seen.add(stock.symbol);
    if (!this.stocksBySymbol.has(stock.symbol)) this.stocksBySymbol.set(stock.symbol, stock);
    return stock.symbol;
  }

  private parseHoldings(holdings: readonly HoldingInput[]): Map<string, Decimal> {
    const parsed = new Map<string, Decimal>();
    const seen = new Set<string>();
    for (const { stock, shares } of holdings) {
      const symbol = this.register(stock, seen, 'holdings');
      let quantity: Decimal;
      try {
        quantity = toDecimal(shares);
      } catch (cause) {
        throw new InvalidHoldingError(`Invalid share quantity for ${symbol}: ${String(shares)}`, { cause });
      }
      if (quantity.isNegative() && !quantity.isZero()) {
        throw new InvalidHoldingError(`Share quantity for ${symbol} cannot be negative`);
      }
      parsed.set(symbol, quantity);
    }
    return parsed;
  }

  private parseAllocation(allocation: readonly AllocationInput[]): Map<string, Decimal> {
    if (allocation.length === 0) {
      throw new InvalidAllocationError('Allocation must contain at least one stock');
    }
    const parsed = new Map<string, Decimal>();
    const seen = new Set<string>();
    for (const { stock, weight } of allocation) {
      const symbol = this.register(stock, seen, 'allocation');
      let value: Decimal;
      try {
        value = toDecimal(weight);
      } catch (cause) {
        throw new InvalidAllocationError(`Invalid weight for ${symbol}: ${String(weight)}`, { cause });
      }
      if (value.lte(0) || value.gt(ONE)) {
        throw new InvalidAllocationError(`Weight for ${symbol} must be in (0, 1], got ${value.toString()}`);
      }
      parsed.set(symbol, value);
    }

    const sum = [...parsed.values()].reduce((acc, w) => acc.plus(w), ZERO);
    if (!sum.toDecimalPlaces(WEIGHT_DECIMALS, ROUNDING).equals(ONE)) {
      throw new InvalidAllocationError(`Allocation weights must sum to 1, got ${sum.toString()}`);
    }
    return parsed;
  }
}

function parseThreshold(value: Numeric): Decimal {
  let threshold: Decimal;
  try {
    threshold = toDecimal(value);
  } catch (cause) {
    throw new RangeError(`minTradeValue must be a number, got ${String(value)}`, { cause });
  }
  if (threshold.isNegative() && !threshold.isZero()) {
    throw new RangeError('minTradeValue cannot be negative');
  }
  return threshold;
}
