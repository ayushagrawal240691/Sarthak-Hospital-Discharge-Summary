# Connecting the AI (step 5)

The app sends the photos to a small piece of server code in Supabase (`read-documents`). That code
checks the staff code and today's limit, then asks the AI to read the papers. The AI's key lives
only in Supabase, never on the phones or in GitHub.

## Which AI, and why (checked on the official pages, 12 December 2026)

**Groq**, with the **Qwen 3.8 27B** model (`qwen/qwen3.8-27b`): an open model from the Qwen family
(made by Alibaba) that reads photos.

| What we need | What Groq's official pages say |
|---|---|
| Free | Free plan, no card needed. Exact daily limits are shown in your account (see "Check your limits" below); the public page is unclear. |
| Reads photos | Yes: up to **3 photos per request**, so the app sends 3 at a time. |
| Exact answer format | Supports strict "structured outputs", so the answer always has the shape the app expects. |
| Doesn't keep what we send | "By default, Groq does not retain customer data for inference requests." Short-lived abuse logs (up to 30 days) can be switched off with **Zero Data Retention**, which every customer can turn on. |
| Doesn't learn from it | Groq's Services Agreement: Groq "is not permitted to use Inputs or Outputs for training". |

**Things to know:**
- Groq marks this model as a **preview**. If Groq retires it, switching to another model is a
  settings change (below), not new code.
- Free limits change often. Some blogs report Groq tightening its free plan in mid-December 2026.
  If the free allowance turns out too small, the cheapest step up is Groq's paid "Developer" plan
  (pay per use, a few rupees per patient), or the other option below.
- **Other option checked: Cloudflare Workers AI.** It has clear free limits (10,000 "Neurons" a
  day, about a dozen patients) and states it doesn't keep or train on data. But its pages don't
  say how photos and the exact answer format are sent to its vision models, so it's the backup.
  It would need the settings `AI_BASE_URL` and `AI_VISION_MODEL` below.

Sources: [Groq vision](https://console.groq.com/docs/vision),
[Groq models](https://console.groq.com/docs/models),
[Groq: your data](https://console.groq.com/docs/your-data),
[Groq Services Agreement](https://console.groq.com/docs/legal/services-agreement),
[Groq structured outputs](https://console.groq.com/docs/structured-outputs),
[Cloudflare Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/),
[Cloudflare data usage](https://developers.cloudflare.com/workers-ai/platform/data-usage/).

## 1. Create a Groq account and key

1. Go to **https://console.groq.com** and sign up (email, Google or GitHub). Free: no card.
   Use an account the hospital can take over later (see "Handing over" in `docs/SETUP.md`).
2. Left menu (or top menu) → **API Keys** → **Create API Key**. Name it `sarthak-discharge`.
3. **Copy the key** (it starts with `gsk_`). It's shown only once. Keep this tab open for step 3.
   **Never paste it into a chat, email or GitHub.**

## 2. Switch on Zero Data Retention

1. In the Groq console: **Settings** (gear, bottom left) → **Data Controls**.
2. Turn on **Zero Data Retention** and save.
3. **What you should see:** the switch stays on after reloading the page.

## 3. Save the key in Supabase

1. Supabase → your project → **Edge Functions** (left menu) → **Secrets** (sometimes under
   **Manage secrets**).
2. **Add new secret**: Name `AI_API_KEY`, Value: paste the Groq key. Click **Save**.
3. **What you should see:** `AI_API_KEY` in the list, with its value hidden.

Optional secrets (leave them out to use the defaults):

| Name | Default | What it does |
|---|---|---|
| `DAILY_PHOTO_LIMIT` | `400` | Most photos the whole hospital can send to the AI per day (India time). |
| `AI_VISION_MODEL` | `qwen/qwen3.8-27b` | Another model, if Groq retires this one. |
| `AI_BASE_URL` | `https://api.groq.com/openai/v1` | Another AI service with the same kind of address. |

## 4. Let GitHub put the server code into Supabase (once)

This is `docs/SETUP.md` part 3: the GitHub secret `SUPABASE_ACCESS_TOKEN`. If you've done it,
skip this. When step 5 is merged into `main`, GitHub sends `read-documents` to Supabase by itself.

**What you should see:** Supabase → **Edge Functions** lists **read-documents**.

## 5. Try it

1. Open the app on your phone, enter your staff code.
2. Photograph 1–3 pages (made-up or real papers are both fine: real ones stay only on the phone,
   Groq and the screen). **Go ahead.**
3. **What you should see:** "Reading photos 1–3", then **What the AI read**: each photo's type,
   date and what's on it, with anything unclear in yellow.
4. Compare it with the papers. Tell me what it got wrong (in words, without patient names), so we
   can improve the instructions before step 6.

If it shows a message instead:

| Message | What to do |
|---|---|
| "The AI isn't connected yet" | Step 3 or 4 isn't done, or the deploy hasn't finished. |
| "isn't accepting the app's key" | The key in step 3 is wrong or was deleted in Groq: make a new one and save it again. |
| "busy or its allowance is used up" | Groq's free limit for now. Wait a minute (or until tomorrow). |
| "Today's AI limit for the hospital is used up" | Our own `DAILY_PHOTO_LIMIT`. Raise it if needed. |

## Check your limits

Groq console → **Settings** → **Limits** shows the real numbers for your account. Each photo
counts as about 2,000 "tokens" for this model, so look at **tokens per day** and **tokens per
minute** for `qwen/qwen3.8-27b`. Tell me the numbers (they aren't secret) and I'll set the app's
limit to match.

## Seeing what happened

Supabase → **Edge Functions** → **read-documents** → **Logs**. Each AI call logs the model, the
time taken and the token counts, but never the photos or what was read.
