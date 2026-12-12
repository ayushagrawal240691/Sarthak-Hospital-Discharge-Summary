# Sarthak Discharge (working name)

A phone web app for the nursing staff at Sarthak Hospital, Satna. The nurse photographs a patient's
papers from the admission (prescriptions, lab reports, scan reports, case notes), presses
**Go ahead**, and the app writes a draft **discharge summary** in the hospital's template. A doctor
checks and corrects it, then it is printed or saved as a PDF.

Built the same way as Aaj Kya Banega (see `APP_BLUEPRINT.md`), with three differences:

| Aaj Kya Banega | This app | Why |
|---|---|---|
| Google sign-in, families/groups | **One staff access code**, checked on the server | Nurses shouldn't need accounts. The code stops strangers from using up the AI. |
| OpenAI (paid) | **Free open-source AI model**, through a service that can be swapped by changing settings | Keep it free. If accuracy isn't good enough, switch to a paid model later without rewriting anything. |
| Saves meal plans in the database | **Saves no patient data anywhere** | Medical records are sensitive. Photos and summaries stay on the phone until printed. |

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

**No AI right now?** link (and automatically if the AI fails or the day's limit is reached): opens
the same template empty, so staff can type it by hand. The screen is never empty.

## Status

Step 1 (plan). See `docs/ROADMAP.md`, `docs/DATA_MODEL.md` and the preview `mockup/preview.html`.
