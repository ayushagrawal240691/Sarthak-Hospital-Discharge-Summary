# Connecting the AI (step 5)

The app sends the photos to a small piece of server code in Supabase (`read-documents`). That code
checks the staff code and today's limit, then asks the AI to read the papers. The AI's key lives
only in Supabase, never on the phones or in GitHub.

## Which AI, and why (checked on the official pages, 12 December 2026)

**Cloudflare Workers AI**, with the **Qwen 3.8 27B** model (`@cf/qwen/qwen3.8-27b`): an open
model from the Qwen family (made by Alibaba) that reads photos. (We first picked Groq, but its
sign-in page didn't work for us.)

| What we need | What Cloudflare's official pages say |
|---|---|
| Free | **10,000 "Neurons" a day** free, no card needed. When they run out, requests simply fail until the next day (00:00 UTC = **5:30 am India time**): no surprise bills on the free plan. |
| Reads photos | The model page lists "Vision: Yes". |
| Exact answer format | The model accepts a `response_format`. Cloudflare says the shape can't be fully guaranteed, so the server also tidies every answer. |
| Doesn't keep or learn from what we send | Cloudflare's data-usage page: it doesn't use what we send to train models. |

**Things to know:**
- **How far the free allowance goes (my estimate, not Cloudflare's):** about 300 Neurons per
  photo, plus about 600 to write each summary: roughly **2 to 3 patients a day** with 10–12
  photos each. Two ways to go further:
  - a cheaper model: set `AI_VISION_MODEL` to `@cf/meta/llama-4-scout-17b-16e-instruct`
    (about 3 times as many photos), if it reads the papers just as well;
  - Cloudflare's paid Workers plan (US$5 a month, then about ₹3–4 per patient beyond the free part).
- Cloudflare's pages don't show an example of sending photos to this model through the address we
  use. It's the standard way, but **the first real test (step 4 below) is what confirms it.**

Sources: [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/),
[Qwen 3.8 27B on Workers AI](https://developers.cloudflare.com/workers-ai/models/qwen3.8-27b/),
[OpenAI-compatible address](https://developers.cloudflare.com/workers-ai/configuration/open-ai-compatibility/),
[JSON mode](https://developers.cloudflare.com/workers-ai/features/json-mode/),
[data usage](https://developers.cloudflare.com/workers-ai/platform/data-usage/),
[limits](https://developers.cloudflare.com/workers-ai/platform/limits/).

## 1. Create a Cloudflare account

1. Go to **https://dash.cloudflare.com/sign-up** and sign up with an email and password. Free: no
   card. Use an email the hospital can take over later (see "Handing over" in `docs/SETUP.md`).
2. Confirm your email from the message Cloudflare sends.
3. You don't need a website or domain: skip any "add a site" screen.

## 2. Get the account ID and an AI key

1. In the Cloudflare dashboard, left menu: **AI** → **Workers AI** (if you don't see it, search
   "Workers AI" in the search box at the top).
2. Click **Use REST API**.
3. **Account ID:** copy it (32 letters and numbers). Keep it for step 3.
4. Click **Create a Workers AI API Token** → check the name (call it `sarthak-discharge` if it
   asks) → **Create API Token**.
5. **Copy the token.** It's shown only once. Keep this tab open for step 3.
   **Never paste it into a chat, email or GitHub.**

(If the token screen asks for permissions, it needs **Workers AI - Read** and **Workers AI - Edit**.)

## 3. Save them in Supabase

1. Supabase → your project → **Edge Functions** (left menu) → **Secrets** (sometimes under
   **Manage secrets**).
2. **Add new secret**: Name `AI_API_KEY`, Value: paste the Cloudflare token. Click **Save**.
3. **Add new secret**: Name `CLOUDFLARE_ACCOUNT_ID`, Value: paste the account ID. Click **Save**.
4. **What you should see:** both names in the list, with their values hidden.

Optional secrets (leave them out to use the defaults):

| Name | Default | What it does |
|---|---|---|
| `DAILY_PHOTO_LIMIT` | `400` | Most photos the whole hospital can send to the AI per day (India time). |
| `DAILY_SUMMARY_LIMIT` | `40` | Most summaries the whole hospital can have the AI write per day. |
| `AI_VISION_MODEL` | `@cf/qwen/qwen3.8-27b` | The model that reads the photos, e.g. `@cf/meta/llama-4-scout-17b-16e-instruct`. |
| `AI_WRITING_MODEL` | `@cf/qwen/qwen3.8-27b` | The model that writes the summary from what was read (text only). |
| `AI_BASE_URL` | Cloudflare's address for your account | A different AI service with the same kind of address. |

## 4. Let GitHub put the server code into Supabase (once)

This is `docs/SETUP.md` part 3: the GitHub secret `SUPABASE_ACCESS_TOKEN`. If you've done it,
skip this. When step 5 is merged into `main`, GitHub sends `read-documents` to Supabase by itself.

**What you should see:** Supabase → **Edge Functions** lists **read-documents**.

## 5. Try it

1. Open the app on your phone, enter your staff code.
2. Photograph 1–3 pages (made-up or real papers are both fine: real ones stay only on the phone,
   Cloudflare and the screen). **Go ahead.**
3. **What you should see:** "Reading photos 1–3", then "Writing the summary", then the
   **Draft discharge summary**: anything the AI isn't sure of in yellow, empty required boxes in
   red, and under each section which photos it came from.
4. Compare it with the papers. Tell me what it got wrong (in words, without patient names), so we
   can improve the AI's instructions.

If the photos were read but the summary couldn't be written, the app shows **What the AI read**
with the reason. Tap **Try writing again** (the photos aren't read again), or **Fill the form by
hand**.

If it shows a message instead:

| Message | What to do |
|---|---|
| "The AI isn't connected yet" | Step 3 or 4 isn't done, the account ID was pasted wrongly, or the deploy hasn't finished. |
| "isn't accepting the app's key" | The token in step 3 is wrong or was deleted in Cloudflare: make a new one and save it again. |
| "Today's free AI allowance is used up" | Cloudflare's 10,000 free Neurons are gone for today. They come back at 5:30 am. |
| "The AI service is busy" | Too many requests at once. Wait a minute. |
| "Today's AI limit for the hospital is used up" | Our own `DAILY_PHOTO_LIMIT` or `DAILY_SUMMARY_LIMIT`. Raise it if needed. |
| "couldn't find anything to use on these photos" | Every photo was blank or unreadable. Retake them flat, in good light. |
| "couldn't read the photos this time" | Look at the Logs (below) and tell me the error line (it has no patient details). |

## Check how much is used

Cloudflare dashboard → **AI** → **Workers AI** shows the Neurons used today. Tell me the number
after a test day (it isn't secret) and I'll tune `DAILY_PHOTO_LIMIT` to match.

## Seeing what happened

Supabase → **Edge Functions** → **read-documents** (reading) or **write-summary** (writing) →
**Logs**. Each AI call logs the model, the time taken and the token counts, but never the photos,
what was read or the summary.
