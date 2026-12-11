# Vows in Vietnam

A static site for couples anywhere in the world who want to marry in Vietnam. It introduces them to an English-speaking wedding planner. It does not name planner companies.

Built with [Astro](https://astro.build). Pages stay prerendered (`output: 'static'`). The Vercel adapter serves on-demand routes, including the WhatsApp webhook (`prerender = false`).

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
