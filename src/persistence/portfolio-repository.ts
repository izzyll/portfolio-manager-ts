export interface StockRecord {
  readonly symbol: string;
  readonly lastPrice: string | null;
}

export interface HoldingRecord {
  readonly stock: StockRecord;
  readonly shares: string;
}

export interface AllocationRecord {
  readonly stock: StockRecord;
  readonly weight: string;
}

export interface PortfolioRecord {
  readonly id: string;
  readonly name: string;
  readonly holdings: readonly HoldingRecord[];
  readonly allocations: readonly AllocationRecord[];
}

export interface PortfolioRepository {
  findById(id: string): Promise<PortfolioRecord | null>;
}

export class ConstraintViolationError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = new.target.name;
  }
}

export class RecordNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}
