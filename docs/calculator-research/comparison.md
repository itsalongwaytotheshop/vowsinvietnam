# Calculator comparison

A review of 105 wedding cost calculators, 87 of them checked live, sat behind this rebuild. The line-by-line sheet was not in the repository. This note records the approved summary and the choices it led to. It does not invent the other sites.

## What was wrong with the old page

The previous `/calculator` mixed a low and a high that often sat about 2.5× apart, because each line already spanned budget through luxury and those spans were added together. It used sliders. It could add a rough flight allowance. The result was a wide band that was hard to act on.

The rebuild keeps one level at a time (Budget, Mid or Premium) and then shows about plus or minus 20% around that point. High divided by low is 1.5. That is the uncertainty left after the couple has picked a level. It is the range the brief asked to show. The 1.3–1.4× research target is why budget and luxury are no longer added into the same result. `RANGE_FRACTION` in `src/lib/calculator.ts` is the single place to tighten the band further (0.16 is about 1.4×).

## What the best calculators did

**Aisle.** The couple’s total is separate from what guests pay. Every line can be edited. Copy and print do not require an email. We kept guest rooms and flights out of the couple’s total, and we kept copy, print and PDF. The email gate is an explicit exception: this site asks for an email before the result, which Aisle does not.

**Your Wedding Abroad.** Sliders are bounded by published ranges, with a source and a date. Lowest / Mid / Lavish presets. Home currency is shown beside the local one. We use Budget / Mid / Premium instead of a slider, fixed dated exchange rates, and a source field on every line. At launch the source is “estimate”, so the badge is “Our estimate”.

**RoamRecs Tuscany.** Skip / Standard / Splurge on each line, plus a box for the couple’s own quote. We did the same: off, three levels, and “I have a quote”, which replaces that line and is not given a ±20% band.

**ExperiencesDR.** Low and high come from published prices, and inputs name their source. We stored low / typical / high and a source URL or the word `estimate` on every line. Nothing at launch had a published URL we were willing to badge as that supplier’s price.

**MyCyprusWedding.** Big choices first, then per-line levels against a target. We put guests, destination, month and a style preset first, then the lines.

**Vows.sg.** Per-supplier toggles, and prices carry a date. Every line here is dated 10 December 2026 and can be switched off.

**Wedding in Bali simulator.** It teaches local extras: event fees, tax and service. Our “++” toggle adds about 15% (5% service and 10% VAT, labelled approximate) to hotel lines that are still estimates, and the copy says so.

## Decisions that are specific to this site

- Flights never appear as a line. One sentence says the couple and their guests book them.
- Guest rooms never appear as a line.
- The planner fee is on by default, including on the intimate preset, and the card says the real fee comes from the planner.
- The email gate is required. Aisle’s no-email result was the comparison point, and it was set aside on purpose.
- Marketing email is a second, unticked checkbox.
- Up to three pinned estimates live in `localStorage` under `vowsinvietnam.calculatorPins.v1`.
- The enquire link passes the range only after the result is visible, so the dollar figures are not sitting in a link on the page before the email is stored. The calculator’s own URL stores inputs, not totals.
