import { PortfolioError } from '../domain/errors';
import { Portfolio, RebalanceOptions } from '../domain/portfolio';
import { Stock } from '../domain/stock';
import { RebalancePlan } from '../domain/trade';
import { PortfolioRepository, StockRecord } from '../persistence/portfolio-repository';

export class PortfolioNotFoundError extends PortfolioError {}

export async function rebalancePortfolio(
  repository: PortfolioRepository,
  portfolioId: string,
  options: RebalanceOptions = {},
): Promise<RebalancePlan> {
  const record = await repository.findById(portfolioId);
  if (!record) throw new PortfolioNotFoundError(`Portfolio ${portfolioId} not found`);

  const stocks = new Map<string, Stock>();
  const stockFor = ({ symbol, lastPrice }: StockRecord): Stock => {
    let stock = stocks.get(symbol);
    if (!stock) {
      stock = new Stock(symbol, () => lastPrice);
      stocks.set(symbol, stock);
    }
    return stock;
  };

  const portfolio = new Portfolio({
    holdings: record.holdings.map((h) => ({ stock: stockFor(h.stock), shares: h.shares })),
    allocation: record.allocations.map((a) => ({ stock: stockFor(a.stock), weight: a.weight })),
  });
  return portfolio.rebalance(options);
}
