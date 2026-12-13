# Sarthak Discharge (working name)

A phone web app for the nursing staff at Sarthak Hospital, Satna. The nurse photographs a patient's
papers from the admission (prescriptions, lab reports, scan reports, case notes), presses
**Go ahead**, and the app writes a draft **discharge summary** in the hospital's template. A doctor
checks and corrects it, then it is printed or saved as a PDF.

Built the same way as Aaj Kya Banega (see `APP_BLUEPRINT.md`), with three differences:

| Aaj Kya Banega | This app | Why |
|---|---|---|
| Google sign-in, families/groups | **A personal staff access code** for each staff member, checked by the database | Nurses shouldn't need accounts. The code keeps strangers out and records who made each summary. |
| OpenAI (paid) | **Free open-source AI model**, through a service that can be swapped by changing settings | Keep it free. If accuracy isn't good enough, switch to a paid model later without rewriting anything. |
| Saves meal plans in the database | **Saves every summary to History**, but never the photos | The hospital can look back at past summaries and reprint them. Photos are thrown away after reading. |

## The screens

1. **Enter staff code** (once per phone).
2. **Home:** one big **Take photo** button. Photos appear as a grid of small previews. Tap one to
   see it large, retake it, or delete it. Counter: "8 photos".
3. **Go ahead:** asks "All photos clear and complete?". Then a waiting screen with a seconds
   counter, the step it's on ("Reading photo 3 of 8…", "Writing summary…") and **Cancel**.
4. **Draft summary:** the hospital's template, filled in. Every section can be edited by tapping.
   Items the AI wasn't sure about are highlighted in yellow with "Check this". Each item can show
   which photo it came from. Required boxes the AI couldn't fill (e.g. discharge date) are marked
   in red.
5. **Print / Save PDF:** opens the phone's print screen with an A4 layout: hospital letterhead,
   sections, signature lines.

6. **History:** every summary made, newest first, searchable by patient name or UHID. Shows the
   patient, dates, diagnosis, who made it (their staff code's label) and whether it was printed.
   Tap one to open, correct or reprint it.

**No AI right now?** link (and automatically if the AI fails or the day's limit is reached): opens
the same template empty, so staff can type it by hand. The screen is never empty.

## Status

Steps 5 and 6 built: **Go ahead** sends the photos to the AI (Cloudflare Workers AI), which reads
them and then writes the draft discharge summary for staff to check (`docs/AI_SETUP.md`).
Staff codes and **History** are live.
Live at https://ayushagrawal240691.github.io/Sarthak-Hospital-Discharge-Summary/ once GitHub
Pages is switched on (`docs/SETUP.md`). See `docs/ROADMAP.md` for what's next.

## Folders

```
app/                  The React app (npm test, npm run lint, npm run build)
  src/components/     Screens: photos, waiting, draft, print
  src/summary/        Template, summary rules, draft kept in the browser
  src/photo/          Shrinking photos on the phone
  src/ai/             Sending photos to the AI, waiting steps, sample mode (no connection)
  src/cloud/          Database calls, staff code, auto-save to History (+ SQL tests)
supabase/schema.sql   The database: locked tables + code-checking functions (run once)
supabase/functions/   Server code: read-documents (AI reading), write-summary (AI writing) + _shared helpers, with tests
data/                 template.json, hospital.json, made-up sample patients
docs/                 Plan, data model, roadmap, setup guide
mockup/               The first look-and-feel preview
.github/workflows/    deploy.yml (app → GitHub Pages), deploy-functions.yml (server → Supabase)
```
