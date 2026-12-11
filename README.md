# Vows in Vietnam

A static site for couples anywhere in the world who want to marry in Vietnam. It introduces them to an English-speaking wedding planner. It does not name planner companies.

Built with [Astro](https://astro.build) (`output: 'static'`), so Vercel can deploy it with no extra adapter.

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

Optional answer-engine fields, all safe to omit:

- `summary` — one paragraph, shown as “Quick answer” and used as the article abstract.
- `keyTakeaways` — short factual sentences, shown as “Key takeaways”.
- `faqs` — `{ question, answer }` pairs, shown on the page and emitted as FAQPage structured data. If you set `faqs`, do not also add a `## FAQ` section in the body. If you leave `faqs` unset, a body section titled `## FAQ` with one bold question per line is still used for FAQPage structured data.
- `targetKeyword` — the phrase the piece answers. It is added to the article keywords in structured data. It does not change the title.

Write only what the piece actually says. Do not invent prices, review scores, or guarantees.

## Search files

`/robots.txt`, `/llms.txt` and `/llms-full.txt` are generated at build time. Do not add a second copy under `public/`. The sitemap is `https://vowsinvietnam.com/sitemap-index.xml`. Private paths (`/directory`, `/login`, `/account`, `/auth/`, `/api/`) are disallowed and left out of the sitemap. New journal posts are included in `/llms-full.txt` on the next build.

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

Figures are estimates in US dollars, shown in USD by default and in AUD, GBP, EUR and SGD at fixed approximate rates noted on the page. They are not quotes.

Photographs and licences are listed in `CREDITS.md`.
