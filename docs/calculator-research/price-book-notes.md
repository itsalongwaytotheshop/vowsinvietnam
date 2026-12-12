# Price book notes

Dated 10 December 2026. Figures are US dollars in `src/data/price-book.ts`. Exchange rates are in `src/data/exchange-rates.ts`, fixed on 9 December 2026 (European Central Bank reference rates via Frankfurter): 1 USD = 1.5172 AUD, 0.7665 GBP, 0.9191 EUR, 1.2926 SGD.

Every line is badged **Our estimate**. `sourceUrl` is the word `estimate`. This site does not have a venue database of published buyout fees. Destination pages carry planning ranges for a whole wedding, and those ranges are wide on purpose. They were used as a sanity check, not copied onto a line and badged as a hotel’s price.

The journal’s cost guide mentions two Hoi An examples as an editorial cross-check, not as a live citation this rebuild re-checked:

- A per-guest resort package discussed around USD 247–266, tax and service included.
- A ceremony package discussed around USD 6,400 before a service charge and VAT, dinner extra.

Those are not badges. A line would say “From [venue]'s published price” only with a venue name and a URL, and only if the line was that venue’s fee rather than a blended estimate.

## How a total is built

1. Pick low, typical or high for the level (Budget, Mid, Premium).
2. Multiply by guests when the unit says so.
3. For a per-event line with a guest scale, add a small fraction for each guest above the threshold. Food and drink are not scaled twice.
4. Multiply by the destination factor. Hoi An is 1. Islands are higher (Phu Quoc 1.18, Ha Long Bay 1.24, Con Dao 1.28). Quieter towns are lower (Mui Ne 0.88, Hue and Da Lat 0.92). Photography, music, the celebrant, hair, transfers and the planner use a milder factor: halfway-ish toward 1 (`1 + (factor − 1) × 0.45`).
5. Hotel lines in peak season × 1.08. Quieter months × 0.92. Shoulder months × 1. Season comes from the month and the destination, using the same seasons as the destination pages. Photography and the planner do not move with the season.
6. If “Include tax and service (++)” is on, hotel lines that are still estimates × 1.15. That is the approximate 5% service + 10% VAT. A typed quote is not grossed up. The page says so.
7. The displayed range is that point ± 20%. A quoted line has no band. The old calculator’s low-to-high was about 2.5× because it mixed levels. This band is 1.5× (1.2 / 0.8) after the level is chosen.

Flights are not a line. An unknown id such as `flights` is ignored. Accommodation is not a line, for guests or for the couple. Event and vendor costs only.

## Why these baselines

Amounts below are the book, before destination, season, guest scaling and tax. They are a central-coast, shoulder-month price.

| Line | Budget | Mid | Premium | Why |
| --- | ---: | ---: | ---: | --- |
| Venue and ceremony setup | 2,200 | 5,000 | 12,000 | Mid sits under the ceremony package the cost guide discusses (about 6,400 before tax, dinner extra). Budget is a garden or beach club. Premium is exclusive use, not a blank-cheque buyout. Grows 0.5% per guest above 50. |
| Dinner, per guest | 55 | 90 | 155 | Mid is a proper seated dinner. The sample-budget article’s dinner line for 40 guests starts around 3,200 (about 80 a head) and runs much higher because that one cell mixes the whole market. Our mid is just above that floor. Premium is still short of a flagship tasting menu. |
| Drinks, per guest | 18 | 40 | 85 | Local beer and a short package at Budget. Imported wine at Premium, where Vietnamese duty bites. |
| Photography and film | 1,000 | 2,400 | 5,800 | A local half-day through a full day with film. Not a team flown in. |
| Flowers and styling | 550 | 1,800 | 6,000 | Local blooms, then a styled ceremony, then imported flowers. Grows 0.8% per guest above 30. |
| Music | 300 | 1,000 | 3,000 | A playlist or traditional musician, a DJ, a small band. |
| Celebrant | 200 | 450 | 1,000 | English-speaking symbolic ceremony, including a bit of travel at Premium. |
| Hair and makeup | 80 | 220 | 550 | The couple only. A bridal party belongs in the quote box. |
| Welcome dinner, per guest | 20 | 40 | 70 | A simpler meal than the wedding dinner. Off unless the preset or the visitor turns it on. |
| Farewell brunch, per guest | 12 | 24 | 45 | Same idea, the next morning. |
| Guest transfers, per guest | 6 | 15 | 32 | Cars or a coach on the day. Not flights. |
| Planner fee | 1,200 | 2,800 | 6,500 | Shown on every preset, including intimate (at Budget there). The card says the real fee comes from the planner. The sample budgets talk about several thousand dollars for full planning and more for a large weekend. Grows a little above 60 guests. |

## Worked examples (model output, USD, before the visitor’s own quotes)

Resort weekend, 40 guests, Hoi An, March (peak), 3 nights, tax off. This is the page’s starting point.

- Point about 23,800. Shown range about 19,000–28,600 (1.5×). About 475–715 a guest.
- The destination page’s mid-size band for Hoi An is about 18,000–40,000 for 40–70 guests. This sits in the lower half of that band, which is the point of picking Mid rather than “anything from a garden to a flagship”.

Beach gathering, same guests and month, welcome dinner and brunch off: about 16,200–24,400.

Intimate preset, 8 guests, Sapa, May (also peak there), 3 nights: about 6,200–9,200. Fixed costs (photographer, planner, venue) dominate, so the per-guest figure looks high. That is the honest reading of a tiny wedding.

Budget levels, 40 guests, Hue, August (shoulder): about 6,600–9,900. This is a simple local celebration, not a resort weekend. It is deliberately under the sample budget article’s 15,000 floor, because that article’s low case still includes a wider menu, a welcome and a contingency.

Premium everything, 80 guests, Phu Quoc, December (peak), 4 nights, tax on: about 77,000–115,000. Island factor, peak, tax and Premium stacks. A typed quote on any line narrows the band, because that line is no longer ±20%.

## What was left out on purpose

- Flights, for the couple and for guests.
- Guest hotel rooms.
- A contingency line. The ±20% band is the uncertainty, and the page says the figures are estimates.
- Corkage, vendor meals, bank fees and drone permits. The cost guide still mentions them. They are too irregular for a default line. A quote box can hold one if the couple already has it.

## Badge rule for later

If a real published price is added, set `sourceKind` to `venue` or `published-vendor`, set `sourceUrl` to the page, and set `venueName` when the badge should read “From [venue]'s published price”. Leave the date on that line as the day the page was read. Do not badge a blended estimate with a single hotel’s name.

## Update, 12 December 2026

Owner rule: wedding price tiers and totals must exclude flights and accommodation. The couple’s room line and the nights input were removed from the calculator. Every total, the destination-page tier tables, the sample budgets and the assistant’s talking points now come from the same wedding-only model, and each shows the note “Event and vendor costs only. Excludes flights and accommodation.” Worked examples above that mention nights or the couple’s room predate this change; subtract the room line to compare.
