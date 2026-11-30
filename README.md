# nba-sleeper-playsheet

A daily play sheet for Sleeper NBA lock-in leagues: one web page, saved to
the iPhone home screen, that lists the players to play today in each of
your leagues, sorted by tip-off time (6:00, 7:30, ...).

- Pulls leagues, rosters and this week's lineup scores from Sleeper's
  public API, per-game stats from Sleeper's stats feed, and tip times from
  ESPN's scoreboard. No server, no login: it all runs in the browser.
- Lists every player whose team plays today (skips IR and taxi). Players
  whose game is live or over stay on the list, greyed out with the checkbox off.
- **Checkbox**: started / not playing (greys the row out for today).
- **🔒**: mark a player locked for the week (hides him until next week).
- **Auto-hidden**: a lineup player whose slot still shows an earlier game's
  score although he has played since is treated as locked. Open
  "hidden as locked" to see why, and tap Show to bring him back.
- Your username and checkboxes are saved on the phone only (localStorage).

## Run locally

```bash
python3 -m http.server 8090
```

Then open http://localhost:8090.

## Install on iPhone

Open the GitHub Pages URL in Safari → Share → Add to Home Screen.

## Deploying a change

GitHub Pages lets browsers keep files for 10 minutes. When `app.js` or
`style.css` changes, bump the `?v=` number on both links in `index.html` so
phones fetch the new copy.
