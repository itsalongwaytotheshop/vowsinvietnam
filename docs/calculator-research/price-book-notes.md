# Price book notes

Recalibrated 13 December 2026 (previous book: 10 December 2026). Figures are US dollars in `src/data/price-book.ts`. Exchange rates are in `src/data/exchange-rates.ts`, fixed on 9 December 2026 (European Central Bank reference rates via Frankfurter): 1 USD = 1.5172 AUD, 0.7665 GBP, 0.9191 EUR, 1.2926 SGD.

**Wedding-only rule:** every figure is event and vendor costs only. Flights and accommodation (the couple's and the guests') are never a line. `assertCalculatorData()` in `src/lib/calculator.ts` fails the build if a line id or label mentions flights, airfare, accommodation, hotel, room, stay or lodging, and if any preset switches on the welcome dinner or farewell brunch by default.

## Why the book was recalibrated

The 10 December book was every line an unsourced estimate, and the default "Resort weekend" preset (40 guests, Hoi An, March) came out at about USD 23,800 (A$36k, shown as A$29–43k). Published Vietnam pricing says that is roughly double a typical mid-range resort wedding. The audit (13 December 2026) compared each line with:

- **My Overseas Wedding (MOW)**, a venue marketplace whose venues supply a basic-package price (ceremony, reception, food, alcoholic drinks, no accommodation). 69 priced Vietnam venues. Median at 40 guests USD 8,000 (Hoi An median 7,300). Regression: median fixed fee about USD 3,400 plus a per-guest rate. Quote It pages give per-guest menus (median dinner menu USD 53, cheapest-per-venue median 33), drinks packages (median 38, cheapest 17) and extras (photographer median 866, DJ 443, band 652, bride hair and makeup 244).
- **Bliss Hoi An**: all-inclusive 40-guest beach package about VND 259M, roughly USD 9,850 (marquee, decor, dinner, free-flow drinks, sound, fireworks, coordinator). Their 40-guest article puts transfers at VND 4–8M and a welcome dinner at VND 24–40M.
- **Local vendors**: Hoi An Photographer (3h USD 390, 6h USD 690); Wedding Celebrant Vietnam (from USD 420).

At 40 guests, MOW medians put Vietnam below Fiji (9,150, 8 venues), Thailand (10,100), Bali (10,750) and the Philippines (12,500, 6 venues).

## How a total is built

1. Pick low, typical or high for the level (Budget, Mid, Premium).
2. Multiply by guests when the unit says so.
3. For a per-event line with a guest scale, add a small fraction for each guest above the threshold (venue after 50, flowers after 40, planner after 60, photography after 80).
4. Multiply by the destination factor. Hoi An is 1. Islands are higher (Phu Quoc 1.18, Ha Long Bay 1.24, Con Dao 1.28). Quieter towns are lower (Mui Ne 0.88, Hue and Da Lat 0.92). Photography, music, the celebrant, hair, transfers and the planner use a milder factor (`1 + (factor − 1) × 0.45`).
5. Hotel lines in peak season × 1.08. Quieter months × 0.92. Shoulder months × 1.
6. If “Include tax and service (++)” is on, hotel lines × 1.15. Most published Vietnam packages already include service and VAT, so it is off by default.
7. The displayed range is that point ± 15%. A quoted line has no band.

## The book (USD, Hoi An, shoulder month)

| Line | Unit | Budget | Mid | Premium | Basis |
|---|---|---:|---:|---:|---|
| Venue and ceremony setup | per event | 1,200 | 2,800 | 9,000 | MOW fixed fee median 3.4k (p25 2.7k); Bliss about 2.8k; Victoria garden ceremony about 1.35k |
| Dinner | per guest | 25 | 50 | 100 | MOW menus: cheapest median 33 (p25 23); median 53; p90 104 |
| Drinks (3h package) | per guest | 17 | 38 | 85 | MOW cheapest median 17; median 38; p90 104 |
| Photography (+film at Premium) | per event | 400 | 700 | 2,200 | 3h 390; 5–6h 686–866; 8h 1,386; video about 760 extra |
| Flowers and extra styling | per event | 150 | 500 | 1,500 | Our estimate. Mostly bundled with the venue; bouquet median 44 |
| Music and entertainment | per event | 250 | 450 | 1,500 | Sound 177–383; DJ median 443; band median 652 |
| English-speaking celebrant | per event | 420 | 420 | 800 | Independent from 420 (Premium is our estimate) |
| Hair and makeup | per event | 100 | 245 | 400 | MOW median 244; Hoi An 106–383 |
| Welcome dinner (optional, off) | per guest | 15 | 25 | 45 | Bliss VND 24–40M for 40 guests |
| Farewell brunch (optional, off) | per guest | 10 | 18 | 35 | Our estimate |
| Guest transfers | per guest | 3 | 6 | 15 | Bliss vans VND 4–8M for 40 guests |
| Independent planner | per event | 0 | 1,200 | 3,000 | Our estimate, not yet verified by a planner quote. Resort coordinators are usually included, so Budget is 0 |

## Reference tiers

Destination pages, `llms-full.txt`, the FAQ and the cost-guide posts use three calculator presets: **Local and simple** (all Budget), **Resort wedding** (all Mid) and **Five-star resort** (all Premium), each with the welcome dinner and brunch off, priced for the destination's first shoulder month. `tierTable()` in `src/lib/calculator.ts` builds them, so the tables always match `/calculator`.

Hoi An, shoulder month (USD point, about AUD):

| Guests | Budget / local | Mid / resort | Luxury |
|---:|---|---|---|
| 20 | 3,420 (A$5.2k) | 8,200 (A$12.4k) | 22,400 (A$34.0k) |
| 40 | 4,320 (A$6.6k) | 10,080 (A$15.3k) | 26,400 (A$40.1k) |
| 60 | 5,300 (A$8.0k) | 12,180 (A$18.5k) | 31,090 (A$47.2k) |
| 100 | 7,410 (A$11.2k) | 16,890 (A$25.6k) | 41,980 (A$63.7k) |

40 guests, Mid, plus the optional welcome dinner: 11,080 (A$16.8k). The calculator's default (Resort wedding, 40 guests, Hoi An, March, which is peak) is 10,580 (A$16.1k), shown as A$13.7k–18.5k.

Full audit with sources: `vows-content/research/vietnam-wedding-pricing-audit-2026-12-13.md` on the build box.
