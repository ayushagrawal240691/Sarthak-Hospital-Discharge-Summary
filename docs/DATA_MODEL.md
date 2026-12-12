# Data model

## The big rule: no patient data is stored

- Photos are shrunk on the phone, sent to the AI, and thrown away. They are never saved on a server.
- The draft summary lives only in the phone's browser memory for that session (`sessionStorage`),
  so a reload doesn't lose it or spend another AI use. It is cleared when the nurse taps
  **New patient** or closes the tab.
- The database stores **only** usage counts (numbers and dates), never names or medical details.
- The repository only ever contains made-up sample patients.

## Database (Supabase)

Only one table, used to enforce the daily limit.

### `ai_usage`
| Column | Type | Meaning |
|---|---|---|
| `day` | date (India time) | The day being counted. Primary key. |
| `photos_read` | int | How many photos were sent to the AI today. |
| `summaries` | int | How many summaries were written today. |

- Row Level Security is on with **no policies**, so the app cannot read or change it directly.
- A `security definer` function `claim_ai_use(kind, amount, daily_limit)` adds to the count and
  answers `ok` or `limit`. Only the server function calls it.
- Defaults: 40 summaries a day and 400 photos a day. Change them with the secrets
  `DAILY_SUMMARY_LIMIT` and `DAILY_PHOTO_LIMIT`.

### The staff access code
- Stored only as a Supabase secret, `STAFF_CODE`. It is never in the repository.
- The app sends it with every AI request. The server compares it and answers "wrong code" if it
  doesn't match. Changing the secret locks out old phones until staff type the new code.

## How the AI is used (two steps)

Free AI services limit how many photos fit in one request and how long a request may take, so the
work is split up:

1. **Read** (`read-documents` function, vision model). The app sends the photos in small batches
   (about 4 per request). For each photo the AI returns:
   - `kind`: prescription / lab report / imaging report / case sheet / discharge order / other / unreadable
   - `date` if visible
   - `items`: what it found (medicines, test results, diagnoses, procedures, notes), each with
     `sure: true/false`
2. **Write** (`write-summary` function, text model). The app sends all the "read" results together
   (text only, no photos). The AI fills the template below, and marks anything not sure.

The model name and service address are fixed in the code. Changing service means changing two
settings, `AI_BASE_URL` and the model names, plus the secret `AI_API_KEY`.

## The discharge summary (what the app keeps on the phone)

This is the shape the AI must return (enforced with a strict JSON schema, then tidied and tested
on the server). Each text field can carry `sure: false` and `from_photos: [3, 5]`.

```
patient:     name, age, sex, uhid, ip_number, ward_bed, address, contact
admission:   admitted_on, discharged_on, consultant, department, discharge_type
             (normal / on request / LAMA / referred / death)
diagnosis:   final_diagnosis[], provisional_diagnosis, comorbidities[]
history:     chief_complaints[], history_of_present_illness, past_history, allergies
examination: on_admission (vitals + general/systemic findings, short text)
investigations[]:  { test, result, date, flag: normal / high / low / abnormal }
procedures[]:      { name, date, notes }   (operations, transfusions, etc.)
course_in_hospital: short paragraph
treatment_given[]: { medicine, dose, route, frequency }   (during the stay)
condition_at_discharge: short text + vitals if written
discharge_medicines[]: { medicine, dose, route, frequency, duration, instructions }
advice:      diet, activity, wound_care, other[]
follow_up:   date, with_doctor, tests_before_visit[]
warning_signs[]:  when to come back immediately
prepared_by / checked_by:  left blank for signatures
```

The nurse or doctor fills in anything the AI left empty (for example discharge date and
condition at discharge are often not in the papers).

## Fixed lists (in `data/`)

- `departments.json`: from the hospital website (Urology, General Surgery, Laparoscopic Surgery,
  Gynaecology, Maternity, Medicine, Paediatrics, Orthopaedics, Pathology, Radiology).
- No doctor or staff names in the repository (blueprint rule: no real names). The consultant's
  name is whatever the AI reads from the papers, corrected by staff if needed.
- `template.json`: the order and titles of sections. **Replaced when the real hospital template
  arrives**, so changing the layout needs no code changes.
- `sample-patients/`: made-up patients and made-up "read" results, used in tests and the preview.
