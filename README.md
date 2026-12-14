# Premier League Dashboard

A free, self-hosted Premier League table you can run on your own Cloudflare account in about 15 minutes. You don't need to write any code, and there are no API keys or monthly costs.

It puts the full standings, live scores, each club's next match and last five results, player stats and the top ten Premier League news stories on one screen. It updates itself, and it carries on into next season without any edits.

![Screenshot of the dashboard with a match popup open](docs/screenshot.png)

## What it does

**The table**
- **Full standings** with matches remaining, plus arrows showing who moved up or down since the last matchday, and a key for the Champions League, Europa League and relegation places.
- **Last 5 form** for every club. Hover over (or tap) a result to see the score, the UK kick-off time, **every goal** and **every yellow and red card with the player and minute**.
- **Next match** for every club, with the opponent's crest and whether it's home or away.
- **Live scores** on match days: a strip of today's matches, with goals and cards as they happen. It checks every minute while games are on.
- **Eight views:** the normal table, home only, away only, a form table (last 5 games), a projected final table, points gaps (to the top, the top four and safety), the latest matchday with the next fixtures, and season records such as the biggest win and the longest unbeaten run.
- **Club pages:** tap a club for its full season of results, home and away records, next matches, top scorer and points gaps.
- **Cups and Europe** under the table: the Champions League, Europa League and FA Cup, each with its current stage, the league phase table, the latest results (with aggregate scores and penalties), the next fixtures and where the Premier League clubs stand. Live cup scores update every minute.

**Players and news**
- **Top 6 goalscorers, assists and bookings**, with player photos and club crests.
- **Top 10 news stories** from BBC Sport, The Guardian and ESPN, with a picture for every story and a short summary. It shows no more than two stories about the same match, so the list stays varied. You can filter the news by club.

**Everything else**
- **Highlights your club** and marks results that are **new since your last visit**.
- **Share the table as an image**, handy for group chats.
- **Light or dark theme and a larger-text option.**
- **Install it like an app** on your phone or computer.
- **Updates itself** every 30 minutes, whenever you come back to the tab, or when you click **Update now**.
- **Keeps working when something breaks.** Results, cards, player stats and fixtures each have backup sources, and the page says when a backup is in use. If every source is down, it shows the last good data it saved.
- **Works on phones**, with a separate layout for small screens.
- **Private if you want it.** You can put it behind a one-click Cloudflare sign-in so only your email address can open it.
- **No ads, no analytics, no cookies.** The page only saves its last data and your settings in your own browser.

## How it compares with Google's Premier League table

| Feature | This dashboard | Google's table |
|---|:---:|:---:|
| Full standings (MP, W, D, L, GF, GA, GD, Pts) | ✅ | ✅ |
| Last 5 results for each club | ✅ | ✅ |
| Live scores during matches | ✅ | ✅ |
| Upcoming fixtures | ✅ Next match and next round | ✅ |
| Matches remaining column | ✅ | ❌ |
| Movement since the last matchday | ✅ | ❌ |
| Goals and cards (player and minute) from the table | ✅ | ❌ (only on the match page) |
| Home, away and form tables | ✅ | ❌ |
| Projected table, points gaps and season records | ✅ | ❌ |
| Champions League, Europa League and FA Cup on the same page | ✅ Stage, table, results and fixtures | ➖ Separate pages |
| Top scorers with photos beside the table | ✅ Top 6 | ✅ Top 3 |
| Assists and booking leaders | ✅ | ✅ |
| Top 10 news stories with an image and summary, filterable by club | ✅ | ➖ Separate tab, no summaries |
| Highlights your club and new results | ✅ | ❌ |
| Share the table as an image | ✅ | ❌ |
| Shows the last saved data if a source is down | ✅ | ❌ |
| Your own link, optionally private | ✅ | ❌ |
| Open source, so you can change anything | ✅ | ❌ |
| Past seasons | ❌ | ✅ |
| Video highlights | ❌ | ✅ |
| Cost | Free | Free |

Google's layout changes from time to time, so treat that column as a general guide.

## Set it up yourself (free)

You'll set up two things on Cloudflare's free plan:

1. A **data Worker**, which collects the football data and sends it to your page.
2. The **website**, which is the dashboard itself.

You only need a web browser and a plain text editor (Notepad on Windows, TextEdit on Mac).

### Step 1: Download the files

Download the project as a ZIP: [**Download ZIP**](../../archive/refs/heads/main.zip). Unzip it. You need two things from inside:

- [`data-worker.js`](data-worker.js), the code for the data Worker
- the [`website`](website) folder, which holds the dashboard: `index.html`, plus the files that let it install like an app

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

1. Open `website/index.html` in your text editor.
2. Search for `YOUR-SUBDOMAIN` (it appears once, near the start of the script).
3. Replace it with your own subdomain from Step 3. The line should look like this:
   ```js
   const WORKER_BASE = 'https://premier-league-data.your-subdomain.workers.dev';
   ```
4. Save the file.

**Quick test:** double-click `website/index.html` to open it in your browser. After a few seconds the status bar should say *"Standings, player stats and news updated successfully."* If that's all you want, you can stop here and use the file from your computer.

### Step 5: Put the dashboard online

1. Go to [**Workers & Pages**](https://dash.cloudflare.com/?to=/:account/workers-and-pages), click **Create application**, then **Upload your static files**.
2. Name it, for example `my-premier-league`, and upload the **`website` folder**.
3. Click **Deploy**. Your dashboard will be at `https://my-premier-league.YOUR-SUBDOMAIN.workers.dev`.

> **Getting a 404 error?** Cloudflare only shows the page if `index.html` is at the top level of what you uploaded. Upload the `website` folder itself (or a ZIP of its contents), not a folder that contains it.

### Step 6 (optional): Make it private

1. Open your website Worker (`my-premier-league`), not the data Worker.
2. Go to **Settings**, then **Domains & Routes**.
3. Next to **workers.dev**, click **Enable Cloudflare Access**.
4. Click **Manage Cloudflare Access** and set the policy to allow only your email address.

Now Cloudflare asks for a one-time code sent to your email before it shows the page. Cloudflare may ask you to set up its free Zero Trust plan the first time; see [Cloudflare's guide](https://developers.cloudflare.com/workers/configuration/cloudflare-access/) for details.

**Don't** turn on Access for the `premier-league-data` Worker. The page needs to reach it directly.

### Step 7 (optional): Install it like an app

- **iPhone or iPad:** open your dashboard in Safari, tap **Share**, then **Add to Home Screen**.
- **Android or desktop Chrome:** open the browser menu and choose **Install app** or **Add to Home screen**.

## Good to know

- **Options:** the ⚙ button sets your club, the text size and a light or dark theme. They're saved in your browser.
- **New seasons need no edits.** The Worker works out the season and its 20 clubs from Fantasy Premier League, and the table starts updating from the first round.
- **Cost:** everything fits inside Cloudflare's free plan, which allows [100,000 Worker requests a day](https://developers.cloudflare.com/workers/platform/limits/). One person using the dashboard, including live scores on match days, uses a small fraction of that.
- **Your data Worker is public.** Anyone who knows its address can read the same football data from it. It's read-only and holds nothing personal.
- **Checking the sources:** open `https://premier-league-data.YOUR-SUBDOMAIN.workers.dev/api/sources` to see whether each main and backup source is responding.
- **News needs at least 10 stories.** If the news feeds return fewer, or block requests for a while, the dashboard keeps showing the last news it saved.
- **Updating the code:** repeat Step 3 (paste the new `data-worker.js`) or Step 5 (upload the new `website` folder), remembering to redo Step 4.

## Where the data comes from

All data is fetched live from public sources. None of it is stored in this repository.

| Data | Source |
|---|---|
| Results and standings | [Open-Matchday](https://github.com/oladeeayo/open-matchday). Backups: Fantasy Premier League fixtures, then [football-data.co.uk](https://www.football-data.co.uk/). ESPN fills in recent results the source hasn't added yet |
| Live scores, goals, cards and kick-off times | ESPN's public scoreboard. Backup: Fantasy Premier League |
| Fixtures | Fantasy Premier League. Backup: ESPN's scoreboard |
| Season, clubs, player stats, player photos and club crests | Fantasy Premier League and premierleague.com. Backup: ESPN statistics |
| Champions League, Europa League and FA Cup | ESPN's public scoreboard and standings. No backup: the page keeps the last information it saved |
| News | BBC Sport and The Guardian RSS feeds, ESPN |
| Article text for summaries | The publisher's page, or [Jina Reader](https://jina.ai/reader/) |
| Backup news images | [TheSportsDB](https://www.thesportsdb.com/) and [Openverse](https://openverse.org/) |

These are unofficial, public sources and they can change without notice. Please use them responsibly and respect each site's terms.

## Disclaimer

This is an unofficial fan project. It isn't affiliated with, endorsed by or connected to the Premier League, any club, or any of the data providers above. Club names, crests and player photos belong to their owners and are loaded from their own websites at runtime.

## Licence

[MIT](LICENSE): free to use, change and share.
