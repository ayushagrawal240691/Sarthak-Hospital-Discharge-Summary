# Data model

## What is stored, and where

| What | Where | For how long |
|---|---|---|
| Photos of the papers | Phone only, in memory. Shrunk, sent to the AI, then thrown away. | Until the nurse taps **New patient** or closes the app. Never saved on a server. |
| Discharge summaries (patient details + the full summary) | Supabase database, table `summaries` | Kept, so they show in **History**. Only an admin code can delete one. |
| Who made each summary | Saved with the summary as the staff code's **label** (e.g. "Ward 2 nurse"), never the code itself | Same as the summary |
| Staff codes | Supabase, table `staff_codes`, stored scrambled (hashed) so nobody can read them back | Until turned off |
| Daily AI use counts | Supabase, table `ai_usage` (numbers and dates only) | Kept |

- The **repository** (public) only ever contains made-up sample patients. Real data lives only in
  Supabase.
- The draft being worked on is also kept in the phone's browser for that session
  (`sessionStorage`), so a reload doesn't lose it or spend another AI use.

## Staff codes (replaces the single shared code)

Each staff member (or each ward) gets **their own code**, so History can show who made each
summary.

### `staff_codes`
| Column | Type | Meaning |
|---|---|---|
| `id` | uuid | Primary key. |
| `label` | text | Who it belongs to, shown in History, e.g. "Ward 2 nurse". |
| `code_hash` | text | The code, scrambled with a one-way hash. The real code is never stored. |
| `is_admin` | boolean | Admin codes (your cousin / the doctor in charge) can delete summaries and see the list of codes. |
| `active` | boolean | Turn a code off when someone leaves; their old summaries stay. |
| `created_at` | timestamptz | |

- Added by hand in the Supabase SQL Editor with `add_staff_code('Ward 2 nurse', '<code>', false)`,
  as explained in `docs/SETUP.md` part 4. Codes are 6–20 letters or numbers, compared ignoring
  capitals and spaces at the ends.
- The phone remembers the code (browser storage) until **Switch staff** is tapped.
- History shows the label and the code's **last 2 characters** (e.g. "Ward 2 nurse · ••42"), never
  the whole code, so seeing History doesn't reveal anyone's code.

## Summaries (the History)

### `summaries`
| Column | Type | Meaning |
|---|---|---|
| `id` | uuid | Primary key. |
| `created_at`, `updated_at` | timestamptz | When it was made and last changed. |
| `created_by` | uuid → `staff_codes.id` | Which code made it. |
| `updated_by` | uuid → `staff_codes.id` | Which code last changed it. |
| `patient_name`, `uhid`, `admitted_on`, `discharged_on`, `diagnosis` | text | Copied out of the summary so History can list and search quickly. |
| `status` | text | `draft` (made, not printed yet) or `printed`. |
| `source` | text | `ai`, `manual` (typed by hand) or `sample`. |
| `summary` | jsonb | The whole summary, in the template's shape (below). |

**When it's saved:** automatically as soon as the AI finishes (status `draft`), again whenever
staff edit it, and marked `printed` when it's printed or saved as PDF. A summary typed by hand is
saved the same way.

**History screen:** newest first, searchable by patient name or UHID. Each row shows patient,
UHID, dates, diagnosis, who made it, and its status. Tap a row to open it, correct it and print it
again.

## Database security (no sign-in, so codes do the job)

- Row Level Security is **on** for every table, with **no policies**: the app can't read or write
  any table directly.
- Everything goes through `security definer` database functions that first check the staff code
  (blueprint lesson: don't use the admin "service role" key for this):
  `check_staff_code(code)`, `save_summary(code, id, summary, meta, status, source)`,
  `list_summaries(code, search, limit, offset)`, `get_summary(code, id)`,
  `delete_summary(code, id)` (admin only), `claim_ai_use(code, kind, amount, daily_limit)`.
  They answer `{error: 'wrong_code' | 'too_many_attempts' | 'not_admin' | 'not_found' | 'bad_input'}`
  when something is wrong.
- Wrong codes are counted **in the database, per internet address**: after 10 wrong tries in
  15 minutes, that address gets "too many attempts" (even with a right code) until the 15 minutes
  pass. Other phones aren't affected.
- The app's public key cannot call `add_staff_code` or `set_staff_code_active`; only the SQL
  Editor can.
- All of this is tested against a real Postgres in `app/src/cloud/schema.test.ts`.

### `ai_usage`
| Column | Type | Meaning |
|---|---|---|
| `day` | date (India time) | The day being counted. Primary key. |
| `photos_read` | int | How many photos were sent to the AI today. |
| `summaries` | int | How many summaries were written today. |

Defaults: 40 summaries a day and 400 photos a day, changed with the secrets
`DAILY_SUMMARY_LIMIT` and `DAILY_PHOTO_LIMIT`.

## How the AI is used (two steps)

Free AI services limit how many photos fit in one request and how long a request may take, so the
work is split up:

1. **Read** (`read-documents` function, vision model; built in step 5). The app sends the photos
   one per request, 3 requests at once (short answers finish in time), with the staff code. The function checks the code and today's photo
   limit (`claim_ai_use`), asks the AI, tidies the answer and returns, for each photo:
   `{ photo, kind, date, title, findings: [{ type, label, text, unsure }] }`.
   `kind` is prescription, case_sheet, lab_report, imaging_report, procedure_note,
   discharge_note, nursing_chart, other or unreadable; `type` is patient, diagnosis, complaint,
   history, examination, investigation, procedure, hospital_medicine, discharge_medicine, vital,
   advice or note; `unsure` says why the AI isn't sure ('' when sure).
   Kept in the browser tab (`sessionStorage`) so a reload doesn't read the photos again.
2. **Write** (`write-summary` function; built in step 6). The app sends all the "read" results
   together (text only, no photos), the template's sections and the staff code. The function
   checks the code and today's summary limit, builds the exact answer shape from the template, asks
   the AI, and tidies the answer (only the template's sections, text capped, photo numbers only of
   photos that were read, tables with a date column sorted oldest first). The app tidies it once
   more and opens the draft. If writing fails, what was read is kept, so **Try writing again**
   doesn't read the photos again.

The service (Cloudflare Workers AI) and model (`@cf/qwen/qwen3.8-27b`) are set in the code. The
Supabase secrets `AI_API_KEY` and `CLOUDFLARE_ACCOUNT_ID` connect it; `AI_VISION_MODEL`,
`AI_WRITING_MODEL` and `AI_BASE_URL` can change the models or service without new code (see
`docs/AI_SETUP.md`).

## The summary's shape (follows the template)

`data/template.json` lists the sections in order. Each section is one of four kinds:

| Kind | Example | Stored as |
|---|---|---|
| `fields` | Patient details | `{ fields: { name: Item, ageSex: Item, … } }` |
| `text` | Course in hospital | `{ items: [Item] }` (one paragraph) |
| `list` | Final diagnosis, Advice | `{ items: [Item, Item, …] }` |
| `table` | Investigations, Discharge medicines | `{ rows: [{ cells: { medicine, dose, … } }, …] }` |

An `Item` is `{ text, unsure?, from? }`:
- `unsure`: why the AI isn't sure (shown in yellow as "Check this"). Cleared when staff edit the
  section or tap **Looks right**.
- `from`: which photo numbers it came from, e.g. `[3, 5]`.

Sections or fields marked `required` in the template show in red until filled (for example
discharge date and condition at discharge, which are often not in the papers).

Because the screens and the print layout are built from `template.json`, the hospital's real
template only needs a new `template.json` (and maybe small print-layout changes), not new code.

## Fixed data (in `data/`)

- `template.json`: the sections, their order and titles. Replaced when the real template arrives.
- `hospital.json`: name, city, logo for the letterhead. Address, phone and registration number are
  left empty in the repository and added later.
- `sample-patients/`: made-up patients used in tests, the preview, and "sample mode" until the AI
  is connected.
- No doctor, staff or patient names in the repository (blueprint rule).
