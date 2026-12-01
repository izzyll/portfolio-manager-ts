import {
  InMemoryPortfolioRepository,
  InvalidAllocationError,
  PortfolioError,
  PortfolioNotFoundError,
  PortfolioRepository,
  PriceUnavailableError,
  TradeAction,
  rebalancePortfolio,
} from '../src';
import { plain } from './helpers';

const { BUY, SELL } = TradeAction;

describe('rebalancePortfolio', () => {
  let repo: InMemoryPortfolioRepository;
  let id: string;

  beforeEach(() => {
    repo = new InMemoryPortfolioRepository();
    repo.upsertStock('META', '500');
    repo.upsertStock('AAPL', '200');
    id = repo.createPortfolio('Growth');
  });

  const setupChallengeExample = () => {
    repo.addHolding(id, 'META', '10');
    repo.addHolding(id, 'AAPL', '50');
    repo.addAllocation(id, 'META', '0.40');
    repo.addAllocation(id, 'AAPL', '0.60');
  };

  it('solves the challenge example from stored data', async () => {
    setupChallengeExample();
    const plan = await rebalancePortfolio(repo, id);
    expect(plan.totalValue.toFixed(2)).toBe('15000.00');
    expect(plan.orders.map(plain)).toEqual([
      { symbol: 'AAPL', action: SELL, shares: '5', price: '200', value: '1000.00' },
      { symbol: 'META', action: BUY, shares: '2', price: '500', value: '1000.00' },
    ]);
  });

  it('loads the portfolio with a single repository call (no N+1)', async () => {
    setupChallengeExample();
    const spy = jest.spyOn(repo, 'findById');
    await rebalancePortfolio(repo, id);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith(id);
  });

  it('forwards minTradeValue to the domain', async () => {
    setupChallengeExample();
    expect((await rebalancePortfolio(repo, id, { minTradeValue: 5000 })).isBalanced).toBe(true);
  });

  it('buys an allocated stock that is not held yet', async () => {
    repo.addHolding(id, 'AAPL', '50');
    repo.addAllocation(id, 'META', '1');
    const plan = await rebalancePortfolio(repo, id);
    expect(plan.orders.map((o) => [o.action, o.symbol])).toEqual([
      [SELL, 'AAPL'],
      [BUY, 'META'],
    ]);
  });

  it('throws PortfolioNotFoundError for an unknown id', async () => {
    const error = await rebalancePortfolio(repo, 'missing').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PortfolioNotFoundError);
    expect(error).toBeInstanceOf(PortfolioError);
    expect((error as Error).message).toContain('missing');
  });

  it('throws PriceUnavailableError when a stored stock has no price', async () => {
    repo.upsertStock('NVDA', null);
    repo.addHolding(id, 'META', '10');
    repo.addAllocation(id, 'META', '0.5');
    repo.addAllocation(id, 'NVDA', '0.5');
    await expect(rebalancePortfolio(repo, id)).rejects.toThrow(PriceUnavailableError);
  });

  it('rejects a portfolio with no allocation', async () => {
    repo.addHolding(id, 'META', '10');
    await expect(rebalancePortfolio(repo, id)).rejects.toThrow(InvalidAllocationError);
  });

  it('rejects stored weights that do not sum to 1', async () => {
    repo.addAllocation(id, 'META', '0.40');
    repo.addAllocation(id, 'AAPL', '0.50');
    await expect(rebalancePortfolio(repo, id)).rejects.toThrow(InvalidAllocationError);
  });

  it('is read-only: stored holdings are unchanged', async () => {
    setupChallengeExample();
    const before = await repo.findById(id);
    await rebalancePortfolio(repo, id);
    expect(await repo.findById(id)).toEqual(before);
  });

  it('works with any PortfolioRepository implementation', async () => {
    const fake: PortfolioRepository = {
      findById: async () => ({
        id: 'x',
        name: 'Fake',
        holdings: [{ stock: { symbol: 'meta', lastPrice: '100' }, shares: '1' }],
        allocations: [{ stock: { symbol: 'META', lastPrice: '100' }, weight: '1' }],
      }),
    };
    expect((await rebalancePortfolio(fake, 'x')).isBalanced).toBe(true);
  });
});
