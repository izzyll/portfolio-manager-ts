export class PortfolioError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = new.target.name;
  }
}

export class InvalidAllocationError extends PortfolioError {}

export class InvalidHoldingError extends PortfolioError {}

export class DuplicateSymbolError extends PortfolioError {}

export class PriceUnavailableError extends PortfolioError {}
