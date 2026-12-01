import { Decimal } from './decimal';

export enum TradeAction {
  BUY = 'BUY',
  SELL = 'SELL',
}

export interface TradeOrder {
  readonly symbol: string;
  readonly action: TradeAction;
  readonly shares: Decimal;
  readonly price: Decimal;
  readonly value: Decimal;
}

export class RebalancePlan {
  readonly orders: readonly TradeOrder[];

  constructor(
    readonly totalValue: Decimal,
    orders: readonly TradeOrder[],
  ) {
    this.orders = Object.freeze([...orders]);
  }

  get sells(): readonly TradeOrder[] {
    return this.orders.filter((o) => o.action === TradeAction.SELL);
  }

  get buys(): readonly TradeOrder[] {
    return this.orders.filter((o) => o.action === TradeAction.BUY);
  }

  get isBalanced(): boolean {
    return this.orders.length === 0;
  }
}
