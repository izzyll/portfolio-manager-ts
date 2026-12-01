import {
  ConstraintViolationError,
  InMemoryPortfolioRepository,
  RecordNotFoundError,
} from '../src';

describe('InMemoryPortfolioRepository', () => {
  let repo: InMemoryPortfolioRepository;
  let portfolioId: string;

  beforeEach(() => {
    repo = new InMemoryPortfolioRepository();
    repo.upsertStock('META', '500');
    portfolioId = repo.createPortfolio('Retirement');
  });

  describe('stocks', () => {
    it('normalizes symbols, so "meta" updates META', async () => {
      repo.upsertStock('  meta ', '510');
      repo.addHolding(portfolioId, 'META', '1');
      repo.addAllocation(portfolioId, 'META', '1');
      const record = await repo.findById(portfolioId);
      expect(record!.holdings[0]!.stock).toEqual({ symbol: 'META', lastPrice: '510' });
    });

    it('allows an unknown price (null) but not a non-positive one', () => {
      expect(() => repo.upsertStock('NEW', null)).not.toThrow();
      expect(() => repo.upsertStock('BAD', '0')).toThrow(ConstraintViolationError);
      expect(() => repo.upsertStock('BAD', '-1')).toThrow(ConstraintViolationError);
      expect(() => repo.upsertStock('BAD', 'abc')).toThrow(ConstraintViolationError);
    });

    it('rejects a blank symbol', () => {
      expect(() => repo.upsertStock('  ', '1')).toThrow(ConstraintViolationError);
    });

    it('refuses to delete a stock that is still in use', () => {
      repo.addHolding(portfolioId, 'META', '1');
      expect(() => repo.deleteStock('META')).toThrow(ConstraintViolationError);
    });

    it('refuses to delete a stock used only in an allocation', () => {
      repo.addAllocation(portfolioId, 'META', '1');
      expect(() => repo.deleteStock('meta')).toThrow(ConstraintViolationError);
    });

    it('deletes an unused stock', () => {
      repo.deleteStock('META');
      expect(() => repo.addHolding(portfolioId, 'META', '1')).toThrow(RecordNotFoundError);
    });
  });

  describe('holdings', () => {
    it('rejects negative or invalid shares', () => {
      expect(() => repo.addHolding(portfolioId, 'META', '-1')).toThrow(ConstraintViolationError);
      expect(() => repo.addHolding(portfolioId, 'META', 'abc')).toThrow(ConstraintViolationError);
    });

    it('allows one holding per stock per portfolio', () => {
      repo.addHolding(portfolioId, 'META', '1');
      expect(() => repo.addHolding(portfolioId, 'meta', '2')).toThrow(ConstraintViolationError);
    });

    it('requires existing portfolio and stock', () => {
      expect(() => repo.addHolding('nope', 'META', '1')).toThrow(RecordNotFoundError);
      expect(() => repo.addHolding(portfolioId, 'NOPE', '1')).toThrow(RecordNotFoundError);
    });
  });

  describe('allocations', () => {
    it.each(['0', '-0.1', '1.0001', 'abc'])('rejects weight %s', (weight) => {
      expect(() => repo.addAllocation(portfolioId, 'META', weight)).toThrow(ConstraintViolationError);
    });

    it('allows one allocation per stock per portfolio', () => {
      repo.addAllocation(portfolioId, 'META', '0.5');
      expect(() => repo.addAllocation(portfolioId, 'META', '0.5')).toThrow(ConstraintViolationError);
    });

    it('requires existing portfolio and stock', () => {
      expect(() => repo.addAllocation('nope', 'META', '1')).toThrow(RecordNotFoundError);
      expect(() => repo.addAllocation(portfolioId, 'NOPE', '1')).toThrow(RecordNotFoundError);
    });
  });

  describe('portfolios', () => {
    it('returns null for an unknown id', async () => {
      await expect(repo.findById('does-not-exist')).resolves.toBeNull();
    });

    it('returns a full record with stocks joined in', async () => {
      repo.upsertStock('AAPL', '200');
      repo.addHolding(portfolioId, 'META', '10');
      repo.addAllocation(portfolioId, 'META', '0.4');
      repo.addAllocation(portfolioId, 'AAPL', '0.6');

      expect(await repo.findById(portfolioId)).toEqual({
        id: portfolioId,
        name: 'Retirement',
        holdings: [{ stock: { symbol: 'META', lastPrice: '500' }, shares: '10' }],
        allocations: [
          { stock: { symbol: 'META', lastPrice: '500' }, weight: '0.4' },
          { stock: { symbol: 'AAPL', lastPrice: '200' }, weight: '0.6' },
        ],
      });
    });

    it('returns copies, so callers cannot mutate stored state', async () => {
      repo.addHolding(portfolioId, 'META', '10');
      const record = await repo.findById(portfolioId);
      (record!.holdings as unknown as unknown[]).length = 0;
      expect((await repo.findById(portfolioId))!.holdings).toHaveLength(1);
    });

    it('gives each portfolio a distinct id', () => {
      expect(repo.createPortfolio('Other')).not.toBe(portfolioId);
    });

    it('deleting a portfolio removes its positions and frees the stock', async () => {
      repo.addHolding(portfolioId, 'META', '1');
      repo.addAllocation(portfolioId, 'META', '1');
      repo.deletePortfolio(portfolioId);
      await expect(repo.findById(portfolioId)).resolves.toBeNull();
      expect(() => repo.deleteStock('META')).not.toThrow();
    });

    it('rejects deleting an unknown portfolio', () => {
      expect(() => repo.deletePortfolio('nope')).toThrow(RecordNotFoundError);
    });
  });
});
