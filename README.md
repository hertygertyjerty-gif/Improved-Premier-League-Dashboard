# Premier League Dashboard

A free, self-hosted Premier League table you can run on your own Cloudflare account in about 15 minutes. You don't need to write any code, and there are no API keys or monthly costs.

It puts the full standings, each club's last five results with match details, the top six scorers and the top ten Premier League news stories on one screen. It updates itself every 30 minutes.

![Screenshot of the dashboard with a match popup open](docs/screenshot.png)

## What it does

- **League table** with matches played, wins, draws, losses, goals for and against, goal difference, points and **matches remaining**.
- **Last 5 form** for every club. Hover over (or tap) a result to see the date, the UK kick-off time, the score, and **every yellow and red card with the player's name and minute**.
- **Top 6 goalscorers** with player photos and club crests, next to the table.
- **Top 10 news stories** from BBC Sport, The Guardian and ESPN, ranked by freshness and relevance. Each story always has a picture: the article's own image, or a photo of the club it's about. Hover over the ⓘ to read a short summary.
- **Updates itself** every 30 minutes, whenever you come back to the tab, or when you click **Update now**.
- **Keeps working when something breaks.** Results, cards and top scorers each have backup sources, so if one goes down it switches to another automatically. If every source is down, it shows the last good data it saved instead of a blank page.
- **Works on phones**, with a separate layout for small screens.
- **Private if you want it.** You can put it behind a one-click Cloudflare sign-in so only your email address can open it.
- **No ads, no analytics, no cookies.** The page only saves its last data in your own browser.

## How it compares with Google's Premier League table

| Feature | This dashboard | Google's table |
|---|:---:|:---:|
| Full standings (MP, W, D, L, GF, GA, GD, Pts) | ✅ | ✅ |
| Last 5 results for each club | ✅ | ✅ |
| Matches remaining column | ✅ | ❌ |
| Cards for each recent match (player and minute) from the table | ✅ | ❌ (only on the match page) |
| Top scorers with photos beside the table | ✅ Top 6 | ✅ Top 3 |
| Top 10 news stories with an image for every story | ✅ | ➖ Separate tab |
| Short summary of each news story | ✅ | ❌ |
| Table, scorers and news on one screen | ✅ | ❌ |
| Shows the last saved data if a source is down | ✅ | ❌ |
| Your own link, optionally private | ✅ | ❌ |
| Open source, so you can change anything | ✅ | ❌ |
| Live scores during matches | ❌ | ✅ |
| Upcoming fixtures | ❌ | ✅ |
| Past seasons | ❌ | ✅ |
| Assists and card leaders | ❌ | ✅ |
| Video highlights | ❌ | ✅ |
| Cost | Free | Free |

Google's layout changes from time to time, so treat that column as a general guide. This dashboard adds each result after full time, at its next refresh. It doesn't show live scores during a match.

## Set it up yourself (free)

You'll set up two things on Cloudflare's free plan:

1. A **data Worker**, which collects the football data and sends it to your page.
2. The **website**, which is the dashboard itself.

You only need a web browser and a plain text editor (Notepad on Windows, TextEdit on Mac).

### Step 1: Download the files

Download the project as a ZIP: [**Download ZIP**](../../archive/refs/heads/main.zip). Unzip it. You need two files from inside:

- [`data-worker.js`](data-worker.js), the code for the data Worker
- [`index.html`](index.html), the dashboard page

### Step 2: Create a free Cloudflare account

1. Sign up at [dash.cloudflare.com/sign-up](https://dash.cloudflare.com/sign-up). The free plan is enough.
2. Confirm your email address.

### Step 3: Create the data Worker

1. Go to [**Workers & Pages**](https://dash.cloudflare.com/?to=/:account/workers-and-pages).
2. Click **Create application**, then **Start with Hello World!**
3. Name it `premier-league-data` and click **Deploy**. If Cloudflare asks you to choose a `workers.dev` subdomain, pick one and write it down. This is your *subdomain*.
4. Click **Edit code**. Select everything in the editor (**Ctrl+A**, or **Cmd+A** on a Mac) and delete it.
5. Open [`data-worker.js`](data-worker.js) in a text editor, copy all of it and paste it into the Cloudflare editor.
6. Click **Deploy**.
7. Check it works by opening this address, using your own subdomain:
   `https://premier-league-data.YOUR-SUBDOMAIN.workers.dev/health`
   You should see `"status":"ok"`.

### Step 4: Connect the page to your Worker

1. Open `index.html` in your text editor.
2. Search for `YOUR-SUBDOMAIN` (it appears once, near the start of the script).
3. Replace it with your own subdomain from Step 3. The line should look like this:
   ```js
   const WORKER_BASE = 'https://premier-league-data.your-subdomain.workers.dev';
   ```
4. Save the file.

**Quick test:** double-click `index.html` to open it in your browser. After a few seconds the status bar should say *"Standings, scorers and news updated successfully."* If that's all you want, you can stop here and use the file from your computer.

### Step 5: Put the dashboard online

1. Make a new folder containing only `index.html`.
2. Go to [**Workers & Pages**](https://dash.cloudflare.com/?to=/:account/workers-and-pages), click **Create application**, then **Upload your static files**.
3. Name it, for example `my-premier-league`, and upload the folder.
4. Click **Deploy**. Your dashboard will be at `https://my-premier-league.YOUR-SUBDOMAIN.workers.dev`.

> **Getting a 404 error?** Cloudflare only shows the page if `index.html` is at the top level of what you uploaded. Upload the folder (or a ZIP) that contains `index.html` directly, not a folder inside another folder.

### Step 6 (optional): Make it private

1. Open your website Worker (`my-premier-league`), not the data Worker.
2. Go to **Settings**, then **Domains & Routes**.
3. Next to **workers.dev**, click **Enable Cloudflare Access**.
4. Click **Manage Cloudflare Access** and set the policy to allow only your email address.

Now Cloudflare asks for a one-time code sent to your email before it shows the page. Cloudflare may ask you to set up its free Zero Trust plan the first time; see [Cloudflare's guide](https://developers.cloudflare.com/workers/configuration/cloudflare-access/) for details.

**Don't** turn on Access for the `premier-league-data` Worker. The page needs to reach it directly.

## Good to know

- **Cost:** everything here fits inside Cloudflare's free plan, which allows [100,000 Worker requests a day](https://developers.cloudflare.com/workers/platform/limits/). One person refreshing every 30 minutes uses only a tiny fraction of that.
- **Your data Worker is public.** Anyone who knows its address can read the same football data from it. It's read-only and holds nothing personal.
- **Checking the sources:** open `https://premier-league-data.YOUR-SUBDOMAIN.workers.dev/api/sources` to see whether each main and backup source is responding.
- **News needs at least 10 stories.** If the news feeds return fewer, or block requests for a while, the dashboard keeps showing the last news it saved.
- **New season:** this version is set up for 2026/27. When a new season starts, update `SEASON`, `CSV_URL` and the `CLUBS` list in `data-worker.js`, and `SEASON` in `index.html`.
- **Updating the code:** repeat Step 3 (paste the new `data-worker.js`) or Step 5 (upload the new `index.html`), remembering to redo Step 4.

## Where the data comes from

All data is fetched live from public sources. None of it is stored in this repository.

| Data | Source |
|---|---|
| Results and standings | [Open-Matchday](https://github.com/oladeeayo/open-matchday). Backups: Fantasy Premier League fixtures, then [football-data.co.uk](https://www.football-data.co.uk/). ESPN fills in recent results the source hasn't added yet |
| Cards and kick-off times | ESPN's public scoreboard. Backup: Fantasy Premier League |
| Top scorers, player photos and club crests | Fantasy Premier League and premierleague.com. Backup: ESPN statistics |
| News | BBC Sport and The Guardian RSS feeds, ESPN |
| Article text for summaries | The publisher's page, or [Jina Reader](https://jina.ai/reader/) |
| Backup news images | [TheSportsDB](https://www.thesportsdb.com/) and [Openverse](https://openverse.org/) |

These are unofficial, public sources and they can change without notice. Please use them responsibly and respect each site's terms.

## Disclaimer

This is an unofficial fan project. It isn't affiliated with, endorsed by or connected to the Premier League, any club, or any of the data providers above. Club names, crests and player photos belong to their owners and are loaded from their own websites at runtime.

## Licence

[MIT](LICENSE): free to use, change and share.
