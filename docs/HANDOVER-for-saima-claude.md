# Instructions for Claude (Saima's session)

Read this whole file first. Then follow it in order. Explain things to Saima in very simple words.

## Rules for this project
- No Supabase. The database is PostgreSQL.
- `GNANI_API_KEY` is only for voice.
- Never print, commit or paste any key or password.
- Never force-push. Ask Saima before changing `main` or writing to a live database.
- Use the `dev` branch (small letters). There is also an old branch called `DEV`: leave it alone. On a Mac the two names clash.

## 1. Get the code and run it
```bash
git fetch origin
git switch dev
git pull --ff-only origin refs/heads/dev
cd web
npm ci
cp -n .env.example .env.local
```
Fill `web/.env.local`:

| Name | What to put |
|---|---|
| `AUTH_SECRET` | any random text, 32+ characters |
| `AGENT_KEY_SECRET` | a different random text, 32+ characters |
| `DEMO_MODE` | `1` (see the warning below) |
| `DATABASE_URL` | leave empty on a laptop; the app makes its own local PostgreSQL |
| `OPENAI_API_KEY` | Saima's own key, for voice and the sellers' AI judgment |
| `GNANI_API_KEY` | optional, voice only |

Then check and start:
```bash
npx tsc --noEmit && npm run lint && npm test && npm run build
npm run dev
```

## 2. Add the vendor seed data
If you use the local database, stop the dev server first. Then, from `web/`:
```bash
npm run seed
```
It adds 100 data-cleaning sellers and 100 laptop sellers. Running it twice adds nothing twice.

It writes to whatever `DATABASE_URL` points at. To seed the live database, ask Saima first, then set that address for this one command.

**Warning:** if the app runs with `DEMO_MODE` not equal to `1`, it deletes the sample sellers and cancels their open orders on the next request. Set `DEMO_MODE=1` everywhere that uses this database, the live site too.

**A real seller** (to show both sides): open the site in a second browser window, "Get started" → choose seller → Sign up → "Verify your business" → add a service and set "My selling agent". The full script with sample values is in `docs/RECORDING-SCRIPT.md`.

## 3. Put it on the live site
The live site updates from `main`. The clashes between `main` and `dev` are already fixed on `dev` (the newest `main` of 12 December is merged in, keeping both sides' features).

1. Run the checks:
```bash
cd web && npx tsc --noEmit && npm run lint && npm test && npm run build
```
2. Click through once: log in, order 100 laptops, open Processing, Orders and Proof, try the tools on the home page, and give an agent a job with a file.
3. Open a pull request from `dev` into `main`. Merge it only when Saima says yes.

If GitHub says it cannot merge automatically, `main` has moved again: run `git fetch origin && git merge origin/main`, keep both sides, rerun the checks and push `dev`.

### Settings on Vercel (Project → Settings → Environment Variables)
Saima or the project owner enters the values. Do not put them in the code.
- `AUTH_SECRET`, `AGENT_KEY_SECRET`
- `DATABASE_URL`: required, because a live site cannot use the local database. The address saved on the other laptop did not resolve, so test the database first.
- `DEMO_MODE=1`
- `OPENAI_API_KEY`, and `GNANI_API_KEY` for voice

After deploying, open the site, sign up, and order 100 laptops to check it works.

## 4. What is new on `dev`
- ID and password login, and seller business verification.
- Buying one question at a time, with a choice of "do it for me" or "show me first".
- Negotiation with the best 3 sellers, up to 3 messages, with a live view for buyer and seller.
- Seller agents with rules (stock, work load, bulk) plus AI judgment.
- Processing, Orders and Proof tabs, a proof file to download, and pop-up notices.
- Home page tools: payment reminder letter, GSTIN check, scam check, complaint with proof.
- Guardian tour that ends with "Why we are different".

## Say these honestly
- Money is test money, and the sample sellers and their ratings are made up.
- Seller checks look at the format of PAN, GSTIN and Udyam numbers. They do not check with the government.
- The browser end-to-end tests have not been run since these changes.
