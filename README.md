# nba-sleeper-playsheet

A daily play sheet for Sleeper NBA lock-in leagues: one web page, saved to
the iPhone home screen, that lists the players to play today in each of
your leagues, sorted by tip-off time (6:00, 7:30, ...).

- Pulls leagues, rosters and this week's lineup scores from Sleeper's
  public API, per-game stats from Sleeper's stats feed, and tip times from
  ESPN's scoreboard. No server, no login: it all runs in the browser.
- Each league shows one list, sorted by tip time, of the players that need
  you today:
  - **Bench players** who play today. Checkbox = played him or passed.
  - **Lock decisions** (🔒? after the name): a lineup player who plays today
    and whose slot still holds an earlier game's score (`holds 23.5`). Tap
    🔒? once you've locked him in Sleeper; tick the checkbox to let it ride.
  - Rows grey out once the game tips off. Each row shows the opponent:
    `vs DET` (home) or `@ MIL` (away).
- **In lineup** (collapsed): lineup players with nothing to decide.
- **Hidden as locked**: players you marked 🔒, and lineup players whose slot
  kept an earlier score after they played again. Tap Show to undo.
- **Notes for today**: a text box at the bottom of each league, saved on the
  phone for that day.
- **📋 Copy for Notes**: copies every league as plain text for a Notes
  document: the players still to act on (e.g.
  `8:00 Tyler Herro vs DET 🔒? 23.5 GTD`, or `No one to play tonight`),
  followed by that league's notes.
- Skips IR-slot and taxi players, and bench players ruled out (Out, IR,
  suspended).
- Sleeper shows a player's latest game score in whatever slot he is in now,
  even if he was on the bench for that game. So the page remembers, on the
  phone, whether each player was in your lineup during his games (recorded
  whenever the page is open while his game is live), and skips 🔒? for a
  score earned on the bench. With no record yet it still asks.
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
