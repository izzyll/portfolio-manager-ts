# Portfolio Manager: módulo de rebalanceo (TypeScript)

Módulo de una app de inversiones personales. Un **Portfolio** tiene una colección de **Stocks**, y cada
una expone `currentPrice()`, que devuelve su último precio disponible. El portafolio también tiene una
**asignación objetivo** (por ejemplo, 40% META y 60% AAPL). `Portfolio.rebalance()` indica qué acciones
**vender** y cuáles **comprar** para volver a esa asignación.

El análisis completo (reglas de negocio, casos borde y arquitectura) está en [`PLAN.md`](PLAN.md).

## Cómo correrlo

```bash
npm install
npm test            # Jest + cobertura (falla si baja del umbral)
npm run typecheck   # tsc --noEmit, modo strict
npm run build       # compila src/ a dist/
```

## Uso

```ts
import { Portfolio, Stock } from './src';

const meta = new Stock('META', () => 500);               // función síncrona...
const aapl = new Stock('AAPL', async () => 200);         // ...asíncrona, o un objeto { getPrice(symbol) }

const portfolio = new Portfolio({
  holdings: [
    { stock: meta, shares: 10 },                         // $5.000
    { stock: aapl, shares: 50 },                         // $10.000  -> total $15.000
  ],
  allocation: [
    { stock: meta, weight: '0.40' },
    { stock: aapl, weight: '0.60' },
  ],
});

const plan = await portfolio.rebalance();                // opcional: { minTradeValue: 10 }
for (const o of plan.orders) console.log(o.action, o.shares.toString(), o.symbol, o.value.toFixed(2));
// SELL 5 AAPL 1000.00
// BUY 2 META 1000.00
```

Para datos guardados: `rebalancePortfolio(repository, portfolioId)` con cualquier `PortfolioRepository`
(incluye `InMemoryPortfolioRepository`).

## Cómo funciona

1. **Foto de precios:** llamo a `currentPrice()` una vez por símbolo, en paralelo, así todo el cálculo
   usa los mismos precios.
2. **Valor total:** `Σ acciones × precio`.
3. Para cada símbolo en (tenencias ∪ asignación): `delta = total × peso − valorActual`. Si la acción no
   está asignada, el peso es 0 y se vende todo.
4. Si `delta > 0`, se compran `delta / precio` acciones; si `delta < 0`, se venden.
5. Como los pesos suman 1, el plan es **neutro en caja** (Σ compras = Σ ventas). Las ventas van primero
   porque son las que financian las compras.

Ejemplo: el total es $15.000. META tiene que llegar al 40%, o sea $6.000; hoy tiene $5.000, así que se
**compran $1.000 = 2 acciones**. AAPL tiene que llegar al 60%, o sea $9.000; hoy tiene $10.000, así que se
**venden $1.000 = 5 acciones**.

## Decisiones de diseño

| Decisión | Por qué |
|---|---|
| Dominio puro (`src/domain`) separado de la persistencia | La lógica se prueba sin I/O y se puede reusar desde una API, un worker o un CLI |
| `decimal.js` en lugar de `number` | En binario, `0.1 + 0.2 !== 0.3`; el dinero tiene que ser exacto |
| Acciones fraccionarias (6 decimales), dinero en centavos, redondeo bancario | Llega exacto a los pesos objetivo y coincide con lo que permiten los brokers actuales |
| `currentPrice()` asíncrono y foto en paralelo | En Node, un feed real es I/O; pedir cada precio una sola vez mantiene el cálculo consistente |
| Validación en el constructor | No puede existir un `Portfolio` inválido, así que `rebalance()` solo maneja fallas de precio |
| Fuente de precio inyectada en `Stock` | Desacopla el dominio del proveedor de datos y facilita los tests |
| Si falta un precio, se aborta todo el rebalanceo | Un plan parcial con datos malos podría empeorar el desbalance |
| `minTradeValue` | Evita operaciones muy chicas ("dust") que cuestan más en comisiones de lo que corrigen |
| Interfaz `PortfolioRepository` | Cambiar a Postgres o Prisma solo requiere implementar un método |
| Sin microservicios | Es un único cálculo acotado; un salto de red solo agregaría fallas |

## Estructura

```
src/
  domain/        decimal, errors, stock, trade (TradeOrder/RebalancePlan), portfolio
  persistence/   PortfolioRepository (interfaz) + InMemoryPortfolioRepository
  services/      rebalancePortfolio(): registros -> dominio -> plan (solo lectura)
  index.ts       API pública
tests/           stock, portfolio (validación), rebalance, repositorio, servicio
```

