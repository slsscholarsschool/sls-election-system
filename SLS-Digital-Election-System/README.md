# SLS Digital Election System

A self-contained election app for SLS Scholars School, built as separate polling-station pages — one device per race. Voters walk up, tap their candidate, tap Submit, and the screen resets for the next person. No login or ID needed. Admins run the whole election from a dashboard, and results publish as live bar charts once you're ready. Posts decided unopposed are recorded and displayed automatically, with no ballot needed.

## What's inside

```
index.html          Landing page with election status
vote.html            Chooser page listing the polling-station links below
vote-aspl.html       Polling station: Assistant SPL (whole school)
vote-sathya.html     Polling station: Sathya Group Captain (Sathya students only)
vote-saralatha.html  Polling station: Saralatha Group Vice Captain (Saralatha students only)
admin.html           Admin login + dashboard (positions, candidates, results, settings)
results.html         Public results (only visible once published) — unopposed winners + contested tallies
css/style.css        All styling
js/                  app.js (shared), vote-shared.js (polling-station logic), admin.js, results.js
data/candidates.json Starting positions/candidates, grouped and marked contested or unopposed — edit before first run, or use the Admin dashboard afterward
server.js            Express API + static file server
db.js                PostgreSQL schema + one-time seeding
```

## Requirements

- Node.js **18 or newer**
- A PostgreSQL database — Render gives you one for free (see [Deploying to Render](#deploying-to-render-free-hosting-so-any-device-can-vote) below). For local development, any Postgres works, including a free one hosted on Render that both your PC and the live site share.

## Setup

```bash
npm install
cp .env.example .env
```

Open `.env` and fill in:
- `DATABASE_URL` — your PostgreSQL connection string (see [Deploying to Render](#deploying-to-render-free-hosting-so-any-device-can-vote) for how to get a free one)
- `SESSION_SECRET` — any long random string, before going live

Then:

```bash
npm start
```

Then open **http://localhost:3000**.

The database tables and default admin account are created automatically the first time the server starts, and stay there permanently (this app never needs to be told to "set up the database" again after the first run).

**Default admin login:** `admin` / `sls@election2026`
Change this immediately from **Admin → Settings** after your first login.

## Try it right now (demo mode)

```bash
npm install
npm start
```

Then, in a second terminal in the same folder:

```bash
npm run demo
```

This switches voting to **Open**. Now:

1. Open **http://localhost:3000/vote.html** to see the three polling-station links, or jump straight to one — e.g. **http://localhost:3000/vote-aspl.html**.
2. Tap a candidate, then tap **Submit Vote**. You'll hear a short buzzer confirming it went through.
3. The screen automatically resets for the next voter after a few seconds (or click **Next Voter** to skip the wait).
4. Open **http://localhost:3000/admin.html**, sign in with `admin` / `sls@election2026`, and watch **Ballots Cast** update on the Overview tab.
5. Tick **Publish results publicly** on Overview, then check **http://localhost:3000/results.html** — unopposed winners are listed alongside the contested tallies.

To clear all demo votes and start fresh: **Admin → Overview → Reset All Votes**. To wipe everything including positions/candidates and reseed from `data/candidates.json`, drop all tables in your Postgres database (e.g. via Render's dashboard) and restart the server.

## Running the real election, step by step

1. **Positions and candidates come from `data/candidates.json`** on first run — it already has the real 2026 list: School Pupil Leader, Assistant SPL, and the Captain/Vice Captain seats for all four groups. Unopposed posts (`"contested": false`) are recorded as declared winners and never appear on a ballot; everything else is a live contest. Add or edit any of it later from **Admin → Positions & Candidates**.
2. **Set up one device per race.** On the Assistant SPL device, open `vote-aspl.html`. On the Sathya polling table, open `vote-sathya.html`. On the Saralatha polling table, open `vote-saralatha.html`. Bookmark each page directly on its device so nobody has to navigate there manually on election day.
3. When you're ready, go to **Admin → Overview** and set **Voting Status** to **Open** — this opens all three stations at once, since they read the same election status.
4. At each station, students tap their candidate and tap Submit — one race per device keeps it unambiguous, and a page only shows the race it's assigned to, so a Sathya student physically at the Sathya table can't end up voting in another group's race.
5. Watch ballots cast live under **Admin → Overview** or **Admin → Live Results** (visible to you only).
6. When voting ends, set status to **Closed** — this closes all three stations together.
7. Tick **Publish results publicly** to make `results.html` show everyone the tallies and the unopposed winners.
8. Use **Reset All Votes** only if you need to clear ballots and re-run — it wipes votes but keeps your positions and candidates.

If a group's race ever changes (a new contested group added, or one removed), add/edit it from **Admin → Positions & Candidates** with the correct **Group** name — `vote-sathya.html` and `vote-saralatha.html` look up their race by matching that group name, not by a fixed ID, so editing candidates there doesn't break the page.

## How votes stay honest

- Voting is anonymous by design — no ID is captured, so there's nothing to link a ballot back to a person.
- Because there's no per-voter identity, this model relies on the device being supervised (one person votes, hands it off, next person votes) rather than a database check — appropriate for an in-person, one-device-per-race polling setup. It is **not** suitable for unsupervised, students'-own-device voting, where the same person could submit multiple ballots.
- Splitting each race onto its own device/page means a student can only vote in the race that device is assigned to — there's no group picker to second-guess.
- Admin actions (changing status, publishing results, editing candidates) require the admin password.

## Deploying to Render (free hosting, so any device can vote)

This puts the app on a normal `https://...` web address that works from any phone, tablet, or laptop — no local network, firewall, or "same WiFi" requirement. Render's free web service plus free Postgres database covers this at no cost (the free Postgres database is automatically deleted after 30 days, which is fine for a short school election — just don't leave it running past a month, or upgrade it if you need longer).

**1. Put the project on GitHub**
Render deploys from a Git repository. If you don't already have a GitHub account, create one free at github.com, create a new repository, and upload this project's files to it (GitHub's web uploader works fine for this — no command line needed).

**2. Create a free account at render.com**
Sign up, then connect your GitHub account when prompted.

**3. Create the database first**
- In the Render dashboard, click **New** → **PostgreSQL**
- Give it any name (e.g. `sls-election-db`), leave the defaults, choose the **Free** plan
- Once it's created, open it and copy the **External Database URL** — you'll need this in step 5

**4. Create the web service**
- Click **New** → **Web Service**
- Connect the GitHub repository you created in step 1
- Set **Build Command** to `npm install`
- Set **Start Command** to `npm start`
- Choose the **Free** instance type

**5. Add environment variables**
Still on the web service's setup screen, under **Environment Variables**, add:
- `DATABASE_URL` — paste the External Database URL from step 3
- `SESSION_SECRET` — any long random string you make up

**6. Deploy**
Click **Create Web Service**. Render will build and start the app — this takes a few minutes the first time. Once it's live, Render gives you a URL like `https://sls-election.onrender.com`.

**7. Set it up exactly like local testing**
Visit `https://your-app.onrender.com/admin.html`, log in with the default admin credentials, change the password, and set voting to Open when you're ready. Each polling station device just opens `https://your-app.onrender.com/vote-aspl.html` (or `vote-sathya.html`, `vote-saralatha.html`) in its browser.

One quirk of Render's free tier: the site goes to sleep after 15 minutes with no visitors, and takes 30-60 seconds to wake back up on the next visit — the votes themselves are completely safe either way (that's what the Postgres database fixes), it's just a one-time delay the first person hits after a quiet spell. Loading each polling station page once at the start of the day avoids that delay entirely for the rest of the election.

### Other hosting options
- **Railway** — similar process to Render, connects to GitHub the same way.
- **A school server or spare PC** — install Node.js and Postgres, run `npm install && npm start`, and open the port on your router/firewall (this brings back the firewall/network complexity the Render route avoids).

Either way, set a real `SESSION_SECRET` and change the default admin password before opening voting for real.

## Notes

- Candidate photos: add image files under `images/candidates/` and reference the path (e.g. `images/candidates/asha.jpg`) in the candidate's photo field via **Admin → Positions & Candidates**, or set it directly in `data/candidates.json` before the first run.
- `images/logo.png` is the school crest, used in the header and on the vote-confirmation seal.
- The submit buzzer is generated in the browser itself (no audio file, no network) so it works even with no internet access on the polling device.
