# Vows in Vietnam

A static site for couples anywhere in the world who want to marry in Vietnam. It introduces them to an English-speaking wedding planner. It does not name planner companies.

Built with [Astro](https://astro.build). Pages are prerendered (`output: 'static'`). The `@astrojs/vercel` adapter is included so a route can opt into the server with `export const prerender = false`. Static pages stay static. Today the only server route is `POST /api/calculator-lead`.

## Develop

```bash
npm install
npm run dev
```

```bash
npm run build
npm run preview
```

## Enquiry form

The form posts to `PUBLIC_FORM_ENDPOINT` when that environment variable is set. Otherwise it uses the placeholder in `src/config.ts`:

```
https://formspree.io/f/YOUR_FORM_ID
```

**TODO:** replace that with the real Formspree endpoint (project setting or `.env`). Until then, the form explains that it is not connected to a live inbox and asks people to email hello@vowsinvietnam.com. Copy `.env.example` to `.env` for local use.

## Content

- Destinations: `src/content/destinations/*.json`
- Journal: `src/content/blog/*.md`

A blog post is omitted from the build until its `pubDate`, using the calendar day in Australia/Sydney. Scheduled posts appear on the next build on or after that date.

## Blog images

Every photo on the journal must be a picture actually taken in Vietnam. That includes the post hero, the card on the journal index, the card on a destination page, the category fallback, and the Open Graph image. A generic wedding, a stock bouquet, or a landscape that does not read as Vietnam is not acceptable. Mũi Né sand dunes are in Vietnam, but they look like a desert, so do not use them for a post.

Give each post its own photograph, relevant to the subject. Do not reuse one picture across many posts.

Put the file in `src/assets/images/` and name it on the post:

```yaml
heroImage: blog-your-post-slug.jpg
heroAlt: "A shaded alley in the ancient town of Hội An"
```

- `heroImage` is the filename only, not a path. Astro (`astro:assets`) resizes it and serves WebP.
- `heroAlt` says what is in the frame and where in Vietnam it was taken.
- If `heroImage` is missing, the post falls back to its destination photo, then to the category image in `CATEGORY_IMAGES` inside `src/lib/images.ts`. Those fallbacks have to be Vietnam too.
- Use a free commercial licence from Unsplash, Pexels or Wikimedia Commons. Open the source page and confirm the photo was taken in Vietnam before you add it.
- Add a row to `CREDITS.md`: file, what it shows, creator, licence, and the source URL.

## Calculator

The page at `/calculator` builds a tight range (about plus or minus 20% around one Budget, Mid or Premium point). Figures are estimates, not quotes. Each line is badged. Flights are not an input and are not in the total. Guest hotel rooms are not in the total.

The range stays hidden until the visitor submits an email. The browser posts to `/api/calculator-lead`, which inserts a row into Supabase `public.calculator_leads`.

Server-only environment variables, set on Vercel for Production and Preview:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`

Do not prefix either with `PUBLIC_`. If either is missing, the endpoint returns 503 and the page keeps the estimate hidden. The visitor’s choices stay on the page.

The production table already exists. `supabase/migrations/20261210200000_calculator_leads.sql` creates it only if it is missing, with row level security on and no policies. The service role is the writer.

Price book, exchange rates and the research notes are in `src/data/` and `docs/calculator-research/`.

Style presets use photographs already stored for this site. Each one shows a place in Vietnam. Credits are in `CREDITS.md`.
