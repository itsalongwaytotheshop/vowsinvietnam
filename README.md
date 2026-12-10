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

A blog post is omitted from the build until its `pubDate` (UTC calendar day). Scheduled posts appear on the next build on or after that date.

Blog `heroImage` is an optional filename in `src/assets/images`. If it is missing, the post uses its destination image, then a category image.

## Calculator

Figures are estimates in US dollars, shown in USD by default and in AUD, GBP, EUR and SGD at fixed approximate rates noted on the page. They are not quotes.

Photographs and licences are listed in `CREDITS.md`.
