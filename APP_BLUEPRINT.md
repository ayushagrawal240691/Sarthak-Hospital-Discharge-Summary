# App blueprint: an AI-powered photo app, built the Aaj Kya Banega way

**How to use this file:** start a new Claude Code session, paste this whole file in, and then
describe your new app in the "My new app" section at the bottom. Claude should build it the same
way [Aaj Kya Banega](https://github.com/ayushagrawal240691/Aaj-Kya-Banega) was built: same tools,
same safety rules, same way of working. That repository is public, so Claude can open it as a
working example of everything below.

---

## 1. How to work with me

- **This is one of my first apps.** Explain each change in simple words, without jargon. When a
  technical word is needed, say what it means in one line.
- **Small steps.** Build one feature at a time, show it working, then move on. Keep commits small,
  with a message that says *why* the change was made, not just what changed.
- **Ask before building** when something is unclear or there's a real choice to make. Give me a
  recommendation with the reason, not a long list of options.
- **Make it live** when a feature is done and tested, unless I say otherwise. Then tell me what
  changed, how to use it, and anything I need to do (with exact clicks).
- **Tell me what you couldn't check.** If something was only tested with made-up data, say so.
- **Setup I have to do myself** (accounts, keys, SQL to run) goes in a step-by-step guide in
  `docs/`, with exact menu names and what I should see when it worked.
- Never ask me to paste API keys, passwords or tokens into the chat.

## 2. The tech layers (same as Aaj Kya Banega)

| Layer | What we use | Why |
|---|---|---|
| App (what people see) | **React + TypeScript + Vite**, in `app/` | A fast website that works well on phones. TypeScript catches mistakes early. |
| Tests | **Vitest** (app), **Deno test** (server code) | Every rule and every AI answer-tidying step has a test. |
| Lint | **oxlint** | Catches common mistakes. |
| Hosting | **GitHub Pages**, deployed by GitHub Actions on every push to `main` | Free. Tests run first, so a broken app never goes live. |
| Sign-in | **Supabase Auth with Google sign-in** | People sign in with their Google account; no passwords to manage. |
| Database | **Supabase (Postgres) with Row Level Security** | Each family/group can only ever see its own data, enforced by the database itself. |
| Server code | **Supabase Edge Functions** (Deno), in `supabase/functions/` | The only place that talks to the AI, so the API key never reaches the phone. |
| AI | **OpenAI** through the official `openai` npm package | Photo reading with a vision model; planning/thinking with a smaller, cheaper model. |
| Phone extras | Camera (file input with `accept="image/*"`), Web Speech API for voice | No app store needed: it's a website that feels like an app. |

```
Phone (React app on GitHub Pages)
   │  signs in with Google (Supabase Auth)
   │  reads/writes its own group's data (Supabase database, protected by RLS)
   │
   └─ photo / "plan with AI" ──▶ Supabase Edge Function ──▶ OpenAI
                                 (checks: signed in? group allowed?
                                  under today's limit?)
```

## 3. How the AI part works (the important rules)

These are the lessons from building Aaj Kya Banega. Follow them from day one.

### Who can use AI, and who pays
- The AI costs money per use, paid by whoever owns the API key. So AI is **only on for groups I
  choose**: a table `ai_households` (no one can read or change it from the app; I add a group by
  hand in the Supabase SQL Editor).
- A **daily limit per group** (default 20 "AI uses" a day, photos and plans together), counted in
  a table `ai_usage`, resetting at midnight India time. Optional secret `AI_DAILY_LIMIT` changes it.
- The app asks `ai_enabled_for_me()` to decide whether to show AI buttons at all.

### The server function
- Shared code in `supabase/functions/_shared/` does the same steps for every AI function:
  1. Allow only the app's own web addresses (CORS allow-list), and only POST.
  2. Check who's signed in, using the token the app sends.
  3. Check the request body and reject bad input with a clear message.
  4. Call a database function **as the signed-in user** (`claim_ai_use(daily_limit)`, a
     `security definer` function) that answers `ok`, `not_enabled` or `limit`, and counts the use.
  5. Call OpenAI, then turn every possible error into a friendly message (bad key, out of credit,
     too slow, AI error).
- **Lesson learned:** don't use Supabase's admin ("service role") key to read new tables from the
  function. In our project it wasn't allowed to, and the app wrongly said "AI isn't turned on".
  Do the check through a `security definer` database function called as the user instead.
- Deploy with `--no-verify-jwt`, because the function checks sign-in itself.

### Asking the AI
- **The model name is fixed in the code** (`MODEL = '...'`), so nobody can switch to a pricier one
  by accident. Use the vision model only where a photo is involved; use a smaller, cheaper model
  for planning from text.
- **Structured output:** `response_format` with a strict JSON schema, so the answer always has the
  exact shape the app expects. Then tidy it on the server anyway (cap lengths, drop unknown values,
  match names to the app's own list) and test that tidying.
- **Keep it fast:** `reasoning_effort: 'low'`, and if the model rejects that setting, retry once
  without it. No automatic retries (`maxRetries: 0`); 70-second timeout on the server.
- **The prompt** lists rules in order of importance (safety first), explains how to think like an
  expert in this field, and gives short examples of good and bad answers.
- Log the model and token counts for each call, so I can see the cost in the function's Logs.

### Photos
- Shrink the photo on the phone before sending (longest side about 1280 px, JPEG quality 0.8).
  Smaller photos are faster and cheaper, and accuracy stays good.
- Photos are never saved anywhere.
- **Always show the AI's answer for review** before using it: a list I can correct, with "not
  sure" items marked. Never add AI results silently.

### Waiting for the AI
- The app gives up after 90 seconds, shows a seconds counter while waiting, and has a **Cancel**
  button. (Without this, the first version looked stuck forever.)
- Results that cost an AI use are kept in the browser for the day (`localStorage`, inside
  try/catch), so reloading the page doesn't spend another use.

### AI first, with a backup
- For groups with AI, the AI is the main screen: one big button, then the AI's results.
- Keep a simple **non-AI backup** (a rule-based version, even if basic), shown behind a small
  "No AI right now?" link, and shown automatically if the AI fails or the daily limit runs out.
  The screen should never be empty.

## 4. Privacy and safety (the repository is public)

- **No real personal data in the repository, ever:** no real names, health details, emails or
  keys. The repository only has made-up sample data. Real data lives only in Supabase.
- If a local private file is needed, put it in a folder that's in `.gitignore` (e.g. `data/private/`).
- Before every push, scan the staged changes for real names, emails and key-like text.
- API keys live only in **Supabase secrets** (e.g. `OPENAI_API_KEY`). The Supabase URL and
  publishable key are public by design; the database's security rules protect the data.
- Send the AI only what it needs. Replace people's names with "Person 1", "Person 2". Sensitive
  details (like health notes) are sent only if I've agreed to it, and the docs say so.
- Every table has Row Level Security turned on, with policies so a group sees only its own rows.

## 5. Repository layout

```
app/                     React app (npm test, npm run lint, npm run build)
  src/components/        Screens and cards
  src/ai/                Calling the server (time limit + Cancel), building AI requests, today's AI result
  src/photo/             Shrinking and sending photos
  src/cloud/             Supabase sign-in and database calls
data/                    Made-up sample data and fixed lists (JSON)
supabase/schema.sql      The database (run once in the SQL Editor), then 002_..., 003_... in order
supabase/functions/      Server code: _shared/ plus one folder per AI feature
docs/                    Setup guides written for me, data model, roadmap
.github/workflows/       deploy.yml (app → GitHub Pages), deploy-functions.yml (server → Supabase)
```

- `deploy.yml`: on push to `main`: `npm ci`, `npm test`, `npm run build` (with `BASE_PATH` set to
  the repository name and the public Supabase URL and key), then deploy to GitHub Pages.
- `deploy-functions.yml`: on changes to `supabase/functions/`: `deno test supabase/functions/`,
  then `npx supabase functions deploy --project-ref <ref> --no-verify-jwt`. Needs the GitHub
  secret `SUPABASE_ACCESS_TOKEN`; without it, it only runs the tests.

## 6. Order to build in

1. **Plan:** agree on the use case, the screens and the data, and write `docs/DATA_MODEL.md` and
   `docs/ROADMAP.md`.
2. **App with sample data:** the main screen working on a phone with made-up data, plus tests.
3. **Go live:** GitHub Pages deploy.
4. **Sign-in and database:** Supabase project, Google sign-in, schema with RLS, a guide in
   `docs/SIGN_IN_SETUP.md`. Groups join with a short invite code.
5. **AI feature 1 (photo reading):** allow-list + daily limit SQL, the server function, the review
   list, a guide in `docs/AI_SETUP.md`.
6. **AI feature 2 (thinking/planning with AI)**, reusing the same shared server code and limit.
7. Polish from real use: I'll try it and tell you what to change.

Before each push: `npm test`, `npm run lint`, `npm run build`, `deno test supabase/functions/`,
and a phone-size browser check (Playwright with a phone screen, fake sign-in and mocked AI
answers) of the screens that changed.

## 7. Setup I'll do (one time)

- **GitHub:** a new repository. In Settings → Pages, set Source to **GitHub Actions**.
- **Supabase:** a new project (region Mumbai), Google sign-in set up, the SQL files run in order.
- **OpenAI:** an API key from platform.openai.com, a monthly budget limit set, and the key saved as
  the Supabase secret `OPENAI_API_KEY`.
- **GitHub secret** `SUPABASE_ACCESS_TOKEN` so the server code deploys by itself.
- Add my group to `ai_households` with the SQL in the guide.

Note: Claude's cloud sessions may not be able to reach `supabase.co` directly, so it tests with
fakes, and I check the real thing on my phone.

---

## My new app

*(Fill this in, then send.)*

- **Name:**
- **What problem it solves, in one or two lines:**
- **Who uses it** (just me, my family, friends…):
- **What the photo is of, and what the AI should find in it:**
- **What the app should do with that** (suggestions, plans, tracking…):
- **Any rules or preferences it must respect:**
- **What "done" looks like for the first version:**
