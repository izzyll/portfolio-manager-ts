import { Decimal, Numeric, toDecimal } from './decimal';
import { PriceUnavailableError } from './errors';

export type PriceResult = Numeric | null | undefined;

export type PriceFunction = () => PriceResult | Promise<PriceResult>;

export interface PriceProvider {
  getPrice(symbol: string): PriceResult | Promise<PriceResult>;
}

export type PriceSource = PriceFunction | PriceProvider;

export class Stock {
  readonly symbol: string;

  constructor(
    symbol: string,
    private readonly priceSource: PriceSource,
  ) {
    if (typeof symbol !== 'string' || symbol.trim() === '') {
      throw new TypeError('Stock symbol must be a non-empty string');
    }
    this.symbol = symbol.trim().toUpperCase();
  }

  async currentPrice(): Promise<Decimal> {
    let raw: unknown;
    try {
      raw =
        typeof this.priceSource === 'function'
          ? await this.priceSource()
          : await this.priceSource.getPrice(this.symbol);
    } catch (cause) {
      throw new PriceUnavailableError(`Could not fetch price for ${this.symbol}`, { cause });
    }

    let price: Decimal;
    try {
      price = toDecimal(raw);
    } catch (cause) {
      throw new PriceUnavailableError(`Invalid price for ${this.symbol}: ${String(raw)}`, { cause });
    }
    if (price.lte(0)) {
      throw new PriceUnavailableError(`Price for ${this.symbol} must be positive, got ${price.toString()}`);
    }
    return price;
  }

  toString(): string {
    return `Stock(${this.symbol})`;
  }
}
