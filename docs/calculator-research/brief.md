# Wedding cost calculator brief

This is the working brief for the rebuild of `/calculator`. It was written up from the approved summary of a review of 105 wedding cost calculators (87 checked live). The site-by-site sheet was not in the repository. The comparison notes are in `comparison.md`. How the dollar figures were chosen is in `price-book-notes.md`.

## Hard rules

- Flights are not an input and are not in the total. One plain sentence says guests and the couple book their own flights.
- Guest hotel rooms are not in the total. A short line says room costs are not included. A HTML comment marks where a later “what guests pay for rooms” note can go.
- No figure is presented as a supplier quote. Every line carries one of three badges: “From [venue]'s published price”, “From published vendor prices”, or “Our estimate”. At launch every line is “Our estimate”.
- The planner fee is shown, badged “Our estimate”, with a note that the real fee comes from the planner.
- Photographs must actually show Vietnam. Presets reuse photographs already credited in `CREDITS.md`.

## Page

One page, four short sections.

1. Basics. Guest-count stepper, destination (the existing destination list), month. Season is derived from the month and the destination. It is not a separate control.
2. Seven style presets, each with a Vietnam photograph: local and simple, beach, resort wedding, garden and villa, heritage and city, five-star resort, intimate. Welcome dinner and farewell brunch are optional add-ons, off by default.
3. Line items. Each line can be switched off, set to Budget, Mid or Premium, or replaced with an “I have a quote” total.
4. Result. Hidden until an email is stored.

The result shows a tight range, about plus or minus 20% around the chosen level, and a per-guest figure. It lists the lines, what moves the number most, and a toggle for tax and service (“++”). The toggle explains that Vietnamese hotels usually add about 15% (5% service and 10% VAT) and that this is approximate. It applies only to hotel lines that are still estimates. A typed quote is used as typed.

Visitors can pin up to three estimates in `localStorage` (no account) and compare them. Copy link puts the inputs in the URL. Print and “Save as PDF” use the print stylesheet. PDF is the browser’s print dialog.

## Email gate

The visitor must enter an email to see the result. Name is optional. The privacy notice says what is collected, why (to send the estimate and help with planning), and that it is stored securely and not sold. It links to `/privacy`.

A separate checkbox for marketing email is optional and is not ticked. That is for the Australian Spam Act. Asking to see the estimate is not consent to a mailing list.

The form posts to `POST /api/calculator-lead`, which inserts:

`name`, `email`, `marketing_opt_in`, `estimate` (inputs, totals, currency), `destination`, `guests`, `month` (English month name), `user_agent`, with `created_at` left to the database default.

The production table `public.calculator_leads` already has these columns. The migration only creates the table if it is missing, turns on row level security, and adds no policies. Writes use `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, server-side only. If either variable is missing the endpoint returns 503, the estimate stays hidden, and the visitor’s inputs stay on the page.

The endpoint has a honeypot field, basic validation, and a small in-memory rate limit.

## Server rendering

`@astrojs/vercel` is configured in the usual way: `output: 'static'`, `adapter: vercel()`. Existing pages stay prerendered. Only the API route sets `prerender = false`, so a later protected `/directory` can do the same on its own route.

## Planner handoff

“Talk to an English-speaking planner” opens `/enquire` with destination, guests, month, style, the chosen lines, the budget range and the currency in the query string. The enquiry form reads those parameters.

## Money

Currencies: USD, AUD, GBP, EUR, SGD. `en-AU` defaults to AUD. Rates are fixed in `src/data/exchange-rates.ts`, dated 9 December 2026, and shown on the page.

## Mobile and access

One column on a phone. The total sits in a sticky bottom bar, and until the email is stored that bar does not show a number. Tap targets are at least 44px. Steppers, not sliders. The breakdown is cards, not a wide table. Inputs are 16px. The layout uses `--gutter` and the existing colour and type tokens. No horizontal overflow at 360px.

Inputs are labelled. The total is a live region once it is visible. The page can be used from the keyboard, and focus is visible.
