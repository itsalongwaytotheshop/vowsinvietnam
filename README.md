# Vows in Vietnam

A static site for couples anywhere in the world who want to marry in Vietnam. It introduces them to an English-speaking wedding planner. It does not name planner companies.

Built with [Astro](https://astro.build). Public pages stay prerendered (`output: 'static'`). The `@astrojs/vercel` adapter serves routes that set `export const prerender = false`: the member directory and sign-in pages, `POST /api/calculator-lead`, and the WhatsApp webhook.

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

`/enquire` posts JSON to `/api/enquire-lead`, which validates the fields and saves a row to Supabase `public.public_enquiries` with the service role (migration `20261212070000_public_enquiries.sql`). When `RESEND_API_KEY` and `HANDOFF_EMAIL` are set, it also sends an internal heads-up to `HANDOFF_EMAIL` only (never to a vendor or planner). Submissions whose name contains `[QA TEST]` or whose email is at example.com are saved but not emailed.

## WhatsApp assistant

Linh answers WhatsApp messages from couples planning a wedding in Vietnam. Nothing sends, and the site shows no WhatsApp button, until the environment variables below are set. There is no phone number in the repo.

### 1. Twilio WhatsApp sender

1. In the Twilio console, open **Messaging > WhatsApp** and register a sender. A sandbox is enough until a business number exists. On a trial, the recipient has to join the sandbox first.
2. Set the sender's inbound webhook to `POST https://vowsinvietnam.com/api/whatsapp/webhook`. Use the Vercel preview origin while testing.
3. Leave the method as `POST` and the body as form-encoded. The route checks `X-Twilio-Signature` with `TWILIO_AUTH_TOKEN` and rejects anything that does not match.
4. The handler replies with TwiML `<Message>` when the answer is ready in time. If the model is still running as Twilio's timeout approaches, it returns an empty `<Response>` and sends the same reply with the Twilio REST API (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_FROM`). That fallback only works inside the 24-hour window opened by the inbound message.

### 2. Environment variables

Set these on Vercel for Production and Preview. Copy `.env.example` for local use. Server values must not use the `PUBLIC_` prefix. `PUBLIC_WHATSAPP_NUMBER` is read at build time.

| Variable | Required | Purpose |
| --- | --- | --- |
| `TWILIO_AUTH_TOKEN` | To accept webhooks | Validates `X-Twilio-Signature`. Also used for the REST fallback. |
| `TWILIO_ACCOUNT_SID` | For the REST fallback | Twilio account. |
| `TWILIO_WHATSAPP_FROM` | For the REST fallback | Sender, `whatsapp:+E.164` or `+E.164`. |
| `TWILIO_WEBHOOK_URL` | No | Exact public URL Twilio calls, if the signature check fails behind the proxy. |
| `XAI_API_KEY` | To generate replies | xAI API key. Requests go to `https://api.x.ai/v1/chat/completions`. |
| `XAI_MODEL` | No | Defaults to `grok-4`. |
| `SUPABASE_URL` | To store chats | Already set on Vercel. |
| `SUPABASE_SERVICE_ROLE_KEY` | To store chats | Server only. Never expose it to the browser. |
| `FREE_MESSAGE_LIMIT` | No | Unset means unlimited. A whole number is how many inbound messages Linh answers before pointing people to the enquiry page. |
| `HANDOFF_EMAIL` | To email the team | Inbox for hot leads and "talk to a person". |
| `RESEND_API_KEY` | No | If it is missing, a handoff is logged and no email is sent. |
| `RESEND_FROM` | With Resend | Verified from-address, for example `Vows in Vietnam <hello@vowsinvietnam.com>`. |
| `PUBLIC_WHATSAPP_NUMBER` | To show the button | Country code and number. The button is omitted when this is empty. |

### 3. Database

Run [`supabase/002_whatsapp.sql`](supabase/002_whatsapp.sql) in the Supabase SQL editor when you want to store chats. This change does not apply it. The script creates `whatsapp_contacts` and `whatsapp_messages`, enables row level security, adds no policies, and revokes access from `anon` and `authenticated`. The webhook uses the service role, which bypasses RLS.

`phone` is the raw E.164 number. `phone_hash` is the SHA-256 hex of that same string, including the leading `+`.

### 4. Tests

```bash
npm test
```

Signature checks and prompt building are covered. `npm run build` does not need any of the variables above.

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

`/robots.txt`, `/llms.txt` and `/llms-full.txt` are generated at build time. Do not add a second copy under `public/`. The sitemap is `https://vowsinvietnam.com/sitemap-index.xml`. Private paths (`/directory`, `/login`, `/logout`, `/account`, `/auth/`, `/api/`) are disallowed and left out of the sitemap. `/directory-terms` stays public. New journal posts are included in `/llms-full.txt` on the next build.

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

## Vendor directory

The directory at `/directory` is for invited members. There is no public sign-up. Supabase Auth stores the session in cookies, and Row Level Security applies to reads. The service role key is not used by the website. Member queries select public vendor columns only. `source_urls` and `source_notes` stay in the table for the import script and are never returned to the directory.

Before a password reset email will return to this site, add these redirect URLs in the Supabase project (Authentication → URL configuration):

- `https://vowsinvietnam.com/auth/callback`
- `http://localhost:4321/auth/callback`
- the preview deployment’s `https://…vercel.app/auth/callback`

The current directory terms version is `2026-12-11`. Changing `TERMS_VERSION` in `src/lib/terms.ts` asks every member to accept again.

### Import vendors

`scripts/import-vendors.mjs` reads a JSON or CSV file and upserts rows in `public.vendors` by `slug`. Run it on your machine. It uses `SUPABASE_SERVICE_ROLE_KEY` from the environment. Do not prefix that key with `PUBLIC_`, and do not commit it.

```bash
node --env-file=.env scripts/import-vendors.mjs vendors.json
node --env-file=.env scripts/import-vendors.mjs vendors.csv --dry-run
```

If `slug` is empty, the script builds one from the name and city. Array fields (`services`, `languages`, `source_urls`, `tags`) can be a JSON array or, in CSV, a quoted cell split on `|` when the cell contains a pipe, otherwise on commas. `english_speaking` and `verified` accept `true`/`false`, `yes`/`no`, or `1`/`0`. A blank `country` becomes `Vietnam`. Columns you leave out of a row are left unchanged on update.

```json
[
  {
    "name": "Sample Florist",
    "city": "Hoi An",
    "category": "Florist",
    "region": "Central",
    "description": "Ceremony flowers in the old town.",
    "services": ["Bridal bouquets", "Ceremony flowers"],
    "languages": "Vietnamese|English",
    "english_speaking": true,
    "price_tier": "$$",
    "website": "https://example.com",
    "verified": false
  }
]
```

CSV uses a header row with the same field names.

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
