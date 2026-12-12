// The connection to our Supabase project (database + server functions).
// There is no sign-in: every database call goes through a function that checks the staff code
// (see docs/DATA_MODEL.md). If the two settings aren't there (e.g. in tests or on a computer
// without app/.env.local), `supabase` is null and the app runs in sample mode on its own.
// Used from roadmap step 4 (staff codes and History).

import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

export const supabase = url && key ? createClient(url, key, { auth: { persistSession: false } }) : null
