# Setup you do yourself (one time)

Everything below is clicks in GitHub and Supabase. Never paste keys or tokens into the chat:
they go straight into GitHub's settings.

Your accounts for now:
- GitHub repository: `ayushagrawal240691/Sarthak-Hospital-Discharge-Summary`
- Supabase project: `wucmnhkjhjblbqndngbr` (https://wucmnhkjhjblbqndngbr.supabase.co)

Unlike Aaj Kya Banega, there is **no Google sign-in to set up**. Staff use codes instead (step 4).

---

## 1. Put the app online (GitHub Pages): do this now

1. Open the repository on GitHub → **Settings** (top bar) → **Pages** (left menu).
2. Under **Build and deployment**, set **Source** to **GitHub Actions**.
3. Go to the **Actions** tab → click **Deploy to GitHub Pages** on the left → **Run workflow** →
   **Run workflow** (green button).
4. Wait about 2 minutes. **What you should see:** a green tick next to the run.
5. Open the app on your phone:
   **https://ayushagrawal240691.github.io/Sarthak-Hospital-Discharge-Summary/**

From now on, every push to `main` runs the tests and, if they pass, updates the app by itself.
If a run shows a red cross, the old version stays online: nothing broken goes live.

## 2. Connect the app to Supabase: do this before step 4 of the roadmap

The app needs the project's **publishable key**. It is public by design (like the URL); the locked
tables are what protect the data. It goes in a GitHub *variable*, not in the chat.

1. In Supabase, open your project → **Project Settings** (gear icon, bottom left) → **API Keys**.
2. Copy the **Publishable key** (starts with `sb_publishable_`). **Not** the secret key.
3. In GitHub: repository → **Settings** → **Secrets and variables** → **Actions** →
   the **Variables** tab → **New repository variable**.
   - Name: `SUPABASE_PUBLISHABLE_KEY`
   - Value: paste the key → **Add variable**.
4. **What you should see:** `SUPABASE_PUBLISHABLE_KEY` listed under *Repository variables*.

Until this is set, the app simply runs in sample mode.

## 3. Let GitHub deploy the server code: do this before step 5 of the roadmap

The AI runs in Supabase "Edge Functions" (server code). GitHub puts them on Supabase by itself,
which needs a Supabase access token saved as a GitHub **secret**.

1. Open https://supabase.com/dashboard/account/tokens → **Generate new token**.
   Name it `github-deploy` → **Generate token** → copy it (it is shown only once).
2. In GitHub: repository → **Settings** → **Secrets and variables** → **Actions** →
   the **Secrets** tab → **New repository secret**.
   - Name: `SUPABASE_ACCESS_TOKEN`
   - Secret: paste the token → **Add secret**.
3. **What you should see:** `SUPABASE_ACCESS_TOKEN` listed under *Repository secrets*.

Until there are functions (step 5), the "Deploy Supabase functions" run only says
"Nothing deployed". That's expected.

## 4. Database, staff codes and History: do this before step 4 goes live

### 4a. Create the database (once)

1. In Supabase, open your project → **SQL Editor** (left menu) → **New query**.
2. Open [`supabase/schema.sql`](../supabase/schema.sql) on GitHub, click the **Copy raw file**
   button (two overlapping squares, top right of the file), and paste it into the SQL Editor.
3. Click **Run**.
4. **What you should see:** "Success. No rows returned".
   If you see "relation … already exists", it was already run before: that's fine, skip this.

### 4b. Give each staff member a code

1. **New query** again, and type one line per person, with codes **you** choose:

   ```sql
   select add_staff_code('Dr in charge', 'REPLACEME1', true);   -- true = admin (can delete)
   select add_staff_code('Ward 2 nurse', 'REPLACEME2');
   ```

   - Replace `REPLACEME1` / `REPLACEME2` with codes you make up.
   - The first text is the **label** shown in History ("Made by Ward 2 nurse ··42").
   - A code is **6 to 20 letters or numbers**: no spaces, dashes or symbols. Capitals don't matter.
   - Pick codes that are hard to guess: mix letters and numbers; not `123456`, not names or
     phone numbers.
2. Click **Run**. **What you should see:** `Added "Ward 2 nurse" (code ending …)`.
3. **Write the codes down and give each person theirs privately.** The database only keeps a
   scrambled version, so nobody (not even you) can look a code up later.

Handy queries for later (SQL Editor):

| To… | Run |
|---|---|
| See who has a code | `select label, code_hint, is_admin, active, created_at from staff_codes order by created_at;` |
| Turn a code off (someone left) | `select set_staff_code_active('Ward 2 nurse', false);` |
| Turn it back on | `select set_staff_code_active('Ward 2 nurse', true);` |
| Give someone a new code | Turn the old one off, then `add_staff_code` with a slightly different label, e.g. `'Ward 2 nurse (Jan)'` |
| Remove the test summaries made in sample mode | `delete from summaries where source = 'sample';` |

A code that's turned off stops working on every phone straight away; summaries it made stay in
History.

### 4c. Check it works

1. Make sure part 2 (the `SUPABASE_PUBLISHABLE_KEY` variable) is done.
2. Once step 4 is on `main` and deployed, open the app: it asks for a staff code. Enter yours.
3. **What you should see:** your label at the top (e.g. "Dr in charge ··99") and a **History**
   button. Make a sample summary: within a second or two it says "✓ Saved to History", and it
   shows in **History**.

Note: Supabase pauses free projects after about a week with no use. Daily use keeps it awake;
if it ever pauses, open the project in Supabase and click **Restore**.

## Later steps (guides will be added when we get there)

- **Step 5:** create a free Cloudflare account and save its AI token and account ID as the
  Supabase secrets `AI_API_KEY` and `CLOUDFLARE_ACCOUNT_ID`:
  see [`docs/AI_SETUP.md`](AI_SETUP.md).

## Handing over to your cousin later

Everything is tied to this repository and this Supabase project. To hand over: transfer the GitHub
repository (Settings → General → Danger Zone → Transfer ownership) and invite them to the Supabase
organisation (Organization settings → Team → Invite) and make them owner. Then update the repository
name in `.github/workflows/deploy.yml` (`BASE_PATH`) if it changes.

## Running the app on your own computer (optional)

```
cd app
npm install
npm run dev
```

To connect to Supabase locally, create `app/.env.local` (Git never saves this file) with:

```
VITE_SUPABASE_URL=https://wucmnhkjhjblbqndngbr.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=<the publishable key>
```
