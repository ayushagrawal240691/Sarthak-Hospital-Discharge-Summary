# Roadmap

Each step is small, tested, and made live before the next one starts.

## 1. Plan ✓ (approved)
- Agree on the screens (README), the data (`DATA_MODEL.md`) and this order.
- Preview of the look and the sample template: `mockup/preview.html` (made-up patient).

## 2. App with sample data ✓
- React + TypeScript + Vite in `app/`, in Sarthak Hospital's colours and logo.
- Take photos (camera button), preview grid, retake/delete, shrink each photo on the phone.
- Draft summary screen filled from a **made-up** patient ("sample mode"), editable, with
  "Check this" highlights; or an empty form to fill by hand.
- A4 print layout (Print / Save as PDF).
- Tests (Vitest) and lint (oxlint).

## 3. Go live ✓ (once GitHub Pages is switched on: docs/SETUP.md, part 1)
- GitHub Pages deploy (`.github/workflows/deploy.yml`) and Supabase functions deploy
  (`deploy-functions.yml`), set up the same way as Aaj Kya Banega, for project `wucmnhkjhjblbqndngbr`.
- Still sample data only: nothing real is sent anywhere yet.

## 4. Staff codes, History and daily limit ← built; you run the SQL (docs/SETUP.md, part 4)
- Supabase project (region Mumbai). Run `supabase/schema.sql`: the `staff_codes`, `summaries`
  and `ai_usage` tables, all locked, plus the functions that check a code before doing anything.
- Code entry screen in the app. Each staff member has their own code.
- Summaries are saved automatically (draft → printed). **History** screen with search; tap to
  open, correct or reprint. Admin code can delete.
- Guide for you: `docs/SETUP.md` part 4 (running the SQL, adding staff codes).
- The SQL is tested in a real Postgres (PGlite) inside the app's tests; the screens are tested
  with a pretend database (`?fakecloud` on your computer).

## 5. AI step 1: reading the photos ← built; you connect Cloudflare (docs/AI_SETUP.md)
- Choose the AI service, after checking on its official pages: (a) it really is free, (b) its
  vision model reads printed and handwritten Indian medical papers well enough, (c) its terms say
  it does **not** keep or train on what we send. Write the choice and reasons in `docs/AI_SETUP.md`.
- `read-documents` server function: shared checks (allowed web addresses, staff code, input
  checks, daily limit), then the vision model, then friendly error messages.
- Test with made-up photos of sample papers; you test with real papers on your phone.
- Done: chose **Cloudflare Workers AI + Qwen 3.8 27B** (Groq first, but its sign-in didn't work; reasons in `docs/AI_SETUP.md`); `read-documents` with
  tests (`deno test supabase/functions/`); the app reads one photo per request, 3 at once, and shows
  **What the AI read** (now only when writing fails, see step 6).
- Small model test: waits for your real-paper tests. If Qwen 3.8 27B reads well, try the cheaper
  Llama 4 Scout (`@cf/meta/llama-4-scout-17b-16e-instruct`) on the same papers through
  `AI_VISION_MODEL`: about 3 times as many photos fit in the free daily allowance.

## 6. AI step 2: writing the summary ← built
- `write-summary` server function, reusing the same shared code and limit.
- The prompt: never invent medicines, doses or results; mark anything unclear; prefer the latest
  date when papers disagree; use the hospital's section order.
- Server-side tidying (cap lengths, drop unknown values, sort investigations by date), with tests.
- Done: `write-summary` (same model, text only; the template's sections are sent with each
  request, so the real template needs no server change); **Go ahead** now reads, writes and opens
  the draft. If writing fails, **What the AI read** shows the reason with **Try writing again**.
- Next: your tests with real papers. Tell me what it gets wrong (without patient names).

## 7. Real template
- When your cousin sends the hospital's real discharge summary format, replace
  `data/template.json` and the print layout to match it.

## 8. Polish from real use
- Ideas for later, only if wanted: Hindi advice section for patients, share the PDF on WhatsApp,
  a "photo too blurry" warning before sending, more than one staff code (e.g. per ward).

## Questions for the hospital (answered December 2026)
- Name and logo in the app: **OK.** (A clear logo file from them would still look better than the
  one on the website.)
- Patient papers sent to an outside AI service for reading: **agreed.** Under India's data
  protection law (DPDP Act) health data needs care, so we still pick a service that doesn't keep
  data, never save the photos, keep summaries in a locked database reachable only with a staff
  code, and always have a doctor check the result.
- Real discharge summary format: **coming later** (step 7).
- Still to get: the full address and registration number for the letterhead (the website doesn't
  show the street address). Until then the letterhead shows "Satna, Madhya Pradesh".

## What "free" really means (checked December 2026)
Free AI services exist, but with daily limits, and they change often:
- **Cloudflare Workers AI** (chosen): 10,000 "Neurons" a day free, roughly 30 photos with Qwen
  3.8 27B (about 100 with Llama 4 Scout). Stops for the day when used up; no surprise bills.
- **Groq** (free plan, open-source models only): first choice, but its sign-in didn't work for us.
- **OpenRouter** free models: some accept photos (e.g. NVIDIA Nemotron VL models), but only
  about 50 requests a day until $10 of credit has been bought once, then about 1,000.
- **Google Gemini** free tier: not open source, and its free tier may use what we send to improve
  Google's products, so **not suitable** for patient papers.

## Small model (SLM) or large model (LLM)? Decision: mid-to-large open model first
- A small model (roughly 2–12 billion "parameters", the numbers that hold what a model learned)
  is faster and could even run on a hospital computer. But small models read doctors' handwriting
  worse and are more likely to fill gaps with made-up details, and a wrong dose on a discharge
  paper is dangerous.
- On the free hosted services, bigger open models cost the same (nothing), so a small model saves
  no money there. Its only real advantage would be running on the hospital's own computer, so
  patient papers never leave the building.
- So: start with the most accurate free open model for reading photos. In step 5, test a small
  model on the same made-up papers too. If it is just as accurate, use it. If the hospital later
  wants everything kept in-house, a small model on a local computer is the path for that.

At about 3–4 requests per patient (photos read in batches of 4, then one summary), 1,000 requests
a day is roughly 250 discharges a day: more than enough. These figures come from comparison blogs,
not the official pages, so step 5 confirms them first.
