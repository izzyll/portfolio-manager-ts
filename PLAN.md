prompt: 

I have a technical challenge that needs to be solved using TypeScript. Before starting, analyze the problem and create a clear implementation plan. Do not start coding immediately.

First, analyze the requirements, expected behavior, business rules, edge cases, potential failures, and dependencies. Identify the necessary modules, services, and architecture. If microservices are required, define their responsibilities and how they will communicate.

Present a step-by-step implementation plan, including the proposed architecture, files to create or modify, and the reasoning behind your approach. Wait for my approval before implementing anything.

Once approved, follow a Test-Driven Development (TDD) approach. Write unit tests first to cover the expected behavior, edge cases, invalid inputs, and failure scenarios. Run the tests before implementing the solution, then implement the required modules incrementally until the tests pass.

Use TypeScript, follow existing project conventions, keep the code modular and maintainable, and avoid unnecessary complexity. After implementation, run the relevant tests, check for regressions, and report the results, changes made, and any remaining issues.

Do not skip the planning or testing phases, and do not modify tests just to make the implementation pass.


# Módulo de rebalanceo de portafolio: plan (Node + TypeScript + Jest)

## Contexto
Desafío técnico: construir un módulo de gestión de portafolios para una app de inversiones personales.
Un `Portfolio` contiene una colección de `Stock`s. Cada una tiene un método `currentPrice()` que devuelve
el último precio disponible. El portafolio también tiene una **asignación objetivo** (por ejemplo, 40% META
y 60% AAPL). El método `rebalance()` indica qué acciones **vender** y cuáles **comprar** para volver a esa
asignación. El código tiene que estar documentado para que se entienda el razonamiento.

Esta versión reemplaza la implementación anterior en Python/Django (`../portfolio_manager`, que queda sin
cambios como referencia). El diseño del dominio es el mismo; lo que cambia es el stack y la capa de
persistencia.

Decisiones:
- **Stack:** Node 24, TypeScript 5 (`strict`), Jest + ts-jest para las pruebas unitarias.
- **Acciones fraccionarias:** 6 decimales en las cantidades de acciones y 2 en los montos.
- **Aritmética decimal:** con `decimal.js`. Nunca uso `number` para dinero, porque `0.1 + 0.2 !== 0.3`.
- **Precios asíncronos:** `currentPrice()` devuelve una `Promise`, porque en Node un feed de precios real es
  una llamada de red. Los precios se piden en paralelo (`Promise.all`) y una sola vez por símbolo.
- **Persistencia:** en lugar de modelos de Django, hay una interfaz `PortfolioRepository` con una
  implementación en memoria. Una implementación real (Postgres, Prisma, etc.) solo tendría que cumplir esa
  interfaz. No incluyo una capa HTTP.

## Algoritmo
1. Tomo una **foto de precios**: llamo a `currentPrice()` una vez por símbolo, en paralelo.
2. `total = Σ acciones × precio`.
3. Para cada símbolo en (tenencias ∪ asignación):
   `objetivo = total × peso` (el peso es 0 si la acción no está asignada, lo que equivale a vender todo).
   `delta = objetivo − valorActual`. Las acciones a operar son `|delta| / precio`.
4. Si `delta > 0` es **BUY**; si `delta < 0` es **SELL**. Primero van las ventas, porque son las que
   financian las compras, y dentro de cada grupo ordeno por símbolo. El rebalanceo es neutro en caja:
   Σ compras = Σ ventas.

## Reglas de negocio y casos borde
| Caso | Comportamiento |
|---|---|
| Ya está balanceado | plan vacío (`isBalanced = true`) |
| Portafolio vacío o con valor total 0 | plan vacío |
| Asignación vacía | `InvalidAllocationError` |
| Peso ≤ 0, > 1, NaN, no numérico, o suma ≠ 1 (redondeada a 4 decimales) | `InvalidAllocationError` |
| Acciones negativas, NaN o no numéricas | `InvalidHoldingError` |
| Mismo símbolo dos veces en una colección (normalizo: trim + mayúsculas) | `DuplicateSymbolError` |
| Precio ≤ 0, null, NaN, o un feed que lanza o rechaza | `PriceUnavailableError` (guarda la causa) y aborta todo el rebalanceo |
| Inputs de tipo `number` | se convierten a `Decimal` sin ruido binario |
| `minTradeValue` | omite operaciones chicas ("dust"); si es negativo lanza `RangeError` |
| Id de portafolio desconocido (servicio) | `PortfolioNotFoundError` |
| Acción guardada sin precio (servicio) | `PriceUnavailableError` |

Todos los errores de dominio heredan de `PortfolioError`.

## Arquitectura
No uso microservicios. Es un único cálculo acotado y separarlo solo agregaría fallas de red.

```
src/
  domain/
    errors.ts          jerarquía PortfolioError
    decimal.ts         toDecimal(), constantes de precisión
    stock.ts           Stock, PriceSource (función o { getPrice(symbol) })
    trade.ts           TradeAction, TradeOrder, RebalancePlan
    portfolio.ts       Portfolio (validación + rebalance)
  persistence/
    portfolio-repository.ts   interfaz + registros (StockRecord, PortfolioRecord)
    in-memory-portfolio-repository.ts
  services/
    rebalance-portfolio.ts    repositorio -> dominio -> plan (solo lectura)
  index.ts             API pública
tests/
  stock.test.ts, portfolio.test.ts, rebalance.test.ts,
  in-memory-portfolio-repository.test.ts, rebalance-portfolio.test.ts
```

## Pasos de TDD
1. Armar el proyecto: `package.json` (scripts `test`, `typecheck`), `tsconfig.json` y `jest.config.js`.
2. Escribir las pruebas de dominio (Stock, validación de Portfolio, rebalance) y correrlas: tienen que fallar (rojo).
3. Implementar `src/domain/*` hasta que pasen (verde).
4. Escribir las pruebas del repositorio y del servicio y confirmar que fallan (rojo).
5. Implementar la persistencia y el servicio (verde).
6. Agregar documentación (TSDoc y README) y la API pública en `index.ts`.

Nunca modifico las pruebas para que pase la implementación.

## Verificación
- `npm test` (Jest, con cobertura): todo en verde.
- `npm run typecheck` (`tsc --noEmit`, modo strict): sin errores.
- Cobertura mínima de 90% en ramas y 95% en el resto (Jest falla si no se cumple). `index.ts` queda
  excluido porque solo reexporta.
- Prueba manual: `npm run build` y correr el ejemplo 40/60 con `node` sobre `dist/`.
- Reporte final: archivos, resultados rojo → verde y limitaciones (sin efectivo, sin comisiones ni
  impuestos, una sola moneda, solo genera el plan).
