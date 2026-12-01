import { randomUUID } from 'node:crypto';

import { Decimal, Numeric, toDecimal } from '../domain/decimal';
import {
  ConstraintViolationError,
  PortfolioRecord,
  PortfolioRepository,
  RecordNotFoundError,
  StockRecord,
} from './portfolio-repository';

interface StoredPortfolio {
  id: string;
  name: string;
  holdings: Map<string, string>;
  allocations: Map<string, string>;
}

export class InMemoryPortfolioRepository implements PortfolioRepository {
  private readonly stocks = new Map<string, StockRecord>();
  private readonly portfolios = new Map<string, StoredPortfolio>();

  async findById(id: string): Promise<PortfolioRecord | null> {
    const stored = this.portfolios.get(id);
    if (!stored) return null;
    return {
      id: stored.id,
      name: stored.name,
      holdings: [...stored.holdings].map(([symbol, shares]) => ({ stock: this.stockCopy(symbol), shares })),
      allocations: [...stored.allocations].map(([symbol, weight]) => ({ stock: this.stockCopy(symbol), weight })),
    };
  }

  upsertStock(symbol: string, lastPrice: Numeric | null): void {
    const key = normalize(symbol);
    let price: string | null = null;
    if (lastPrice !== null) {
      const value = parse(lastPrice, `price of ${key}`);
      if (value.lte(0)) throw new ConstraintViolationError(`Price of ${key} must be positive`);
      price = value.toString();
    }
    this.stocks.set(key, { symbol: key, lastPrice: price });
  }

  deleteStock(symbol: string): void {
    const key = normalize(symbol);
    for (const p of this.portfolios.values()) {
      if (p.holdings.has(key) || p.allocations.has(key)) {
        throw new ConstraintViolationError(`Stock ${key} is still used by portfolio ${p.id}`);
      }
    }
    this.stocks.delete(key);
  }

  createPortfolio(name: string): string {
    const id = randomUUID();
    this.portfolios.set(id, { id, name, holdings: new Map(), allocations: new Map() });
    return id;
  }

  deletePortfolio(id: string): void {
    if (!this.portfolios.delete(id)) throw new RecordNotFoundError(`Portfolio ${id} not found`);
  }

  addHolding(portfolioId: string, symbol: string, shares: Numeric): void {
    const { portfolio, key } = this.resolve(portfolioId, symbol);
    const value = parse(shares, `shares of ${key}`);
    if (value.isNegative() && !value.isZero()) {
      throw new ConstraintViolationError(`Shares of ${key} cannot be negative`);
    }
    if (portfolio.holdings.has(key)) {
      throw new ConstraintViolationError(`Portfolio ${portfolioId} already holds ${key}`);
    }
    portfolio.holdings.set(key, value.toString());
  }

  addAllocation(portfolioId: string, symbol: string, weight: Numeric): void {
    const { portfolio, key } = this.resolve(portfolioId, symbol);
    const value = parse(weight, `weight of ${key}`);
    if (value.lte(0) || value.gt(1)) {
      throw new ConstraintViolationError(`Weight of ${key} must be in (0, 1]`);
    }
    if (portfolio.allocations.has(key)) {
      throw new ConstraintViolationError(`Portfolio ${portfolioId} already allocates ${key}`);
    }
    portfolio.allocations.set(key, value.toString());
  }

  private resolve(portfolioId: string, symbol: string): { portfolio: StoredPortfolio; key: string } {
    const portfolio = this.portfolios.get(portfolioId);
    if (!portfolio) throw new RecordNotFoundError(`Portfolio ${portfolioId} not found`);
    const key = normalize(symbol);
    if (!this.stocks.has(key)) throw new RecordNotFoundError(`Stock ${key} not found`);
    return { portfolio, key };
  }

  private stockCopy(symbol: string): StockRecord {
    return { ...this.stocks.get(symbol)! };
  }
}

function normalize(symbol: string): string {
  const key = symbol.trim().toUpperCase();
  if (key === '') throw new ConstraintViolationError('Stock symbol cannot be blank');
  return key;
}

function parse(value: Numeric, label: string): Decimal {
  try {
    return toDecimal(value);
  } catch (cause) {
    throw new ConstraintViolationError(`Invalid ${label}: ${String(value)}`, { cause });
  }
}
