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

## Later steps (guides will be added when we get there)

- **Step 4:** run the database SQL (`supabase/schema.sql`) in Supabase's **SQL Editor** and add
  each staff member's code.
- **Step 5:** create a free account with the chosen AI service and save its key as the Supabase
  secret `AI_API_KEY` (`docs/AI_SETUP.md`).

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
