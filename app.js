// Play Sheet: today's playable players for each of your Sleeper NBA leagues.
// Data: Sleeper public API (leagues, rosters, matchups, weekly game stats) + ESPN scoreboard (tip times).
// Everything runs in the browser; your checkboxes are stored on this device only.

const SLEEPER = 'https://api.sleeper.app/v1';
const STATS = 'https://api.sleeper.com/stats/nba';
const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard';
const ESPN_TO_SLEEPER = { UTAH: 'UTA', NY: 'NYK', SA: 'SAS', NO: 'NOP', GS: 'GSW', WSH: 'WAS' };

const $ = (id) => document.getElementById(id);
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
};

async function getJSON(url) {
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error(`${r.status} from ${new URL(url).host}`);
  return r.json();
}

// "Today" is the NBA's day, in US Eastern time.
function etDate(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

const score = (stats, sc) => Object.entries(stats || {}).reduce((s, [k, v]) => s + (sc[k] || 0) * v, 0);
const near = (a, b) => Math.abs(a - b) < 0.01;
// Injury statuses that mean he won't play today.
const OUT = new Set(['Out', 'IR', 'Sus', 'Suspended', 'NA']);

// Persistent per-device state.
let ctx = null; // { today, season, week }
const keyStarted = () => `started:${ctx.today}`;
const keyLocked = () => `locked:${ctx.season}:${ctx.week}`;
const keyUnhide = () => `unhide:${ctx.season}:${ctx.week}`;
const keyNote = (leagueId) => `note:${ctx.today}:${leagueId}`;
const toggleIn = (key, id, on) => {
  const s = new Set(store.get(key, []));
  on ? s.add(id) : s.delete(id);
  store.set(key, [...s]);
};

async function load() {
  const username = store.get('username', '');
  if (!username) { showSetup(); return; }
  $('status').textContent = 'Loading…';
  try {
    const today = etDate();
    const [state, user, espn] = await Promise.all([
      getJSON(`${SLEEPER}/state/nba`),
      getJSON(`${SLEEPER}/user/${encodeURIComponent(username)}`),
      getJSON(`${ESPN}?dates=${today.replaceAll('-', '')}`),
    ]);
    if (!user || !user.user_id) throw new Error(`No Sleeper user "${username}"`);
    ctx = { today, season: state.season, week: state.week };

    // Today's games by team.
    const games = {};
    for (const e of espn.events || []) {
      const c = e.competitions[0];
      const st = c.status.type;
      const abbr = (t) => ESPN_TO_SLEEPER[t.team.abbreviation] || t.team.abbreviation;
      for (const t of c.competitors) {
        const other = c.competitors.find((o) => o !== t);
        games[abbr(t)] = {
          tip: new Date(e.date), state: st.state,
          vs: `${t.homeAway === 'home' ? 'vs' : '@'} ${other ? abbr(other) : '?'}`,
        };
      }
    }

    const [leagues, weekRows] = await Promise.all([
      getJSON(`${SLEEPER}/user/${user.user_id}/leagues/nba/${state.season}`),
      getJSON(`${STATS}/${state.season}/${state.week}?season_type=regular`),
    ]);

    const mine = (await Promise.all(leagues.map(async (lg) => {
      const [league, rosters, matchups] = await Promise.all([
        getJSON(`${SLEEPER}/league/${lg.league_id}`),
        getJSON(`${SLEEPER}/league/${lg.league_id}/rosters`),
        getJSON(`${SLEEPER}/league/${lg.league_id}/matchups/${state.week}`),
      ]);
      const roster = rosters.find((r) => r.owner_id === user.user_id || (r.co_owners || []).includes(user.user_id));
      if (!roster) return null;
      const m = (matchups || []).find((x) => x.roster_id === roster.roster_id) || { starters: [], starters_points: [] };
      return { league, roster, m };
    }))).filter(Boolean);

    // Names and teams for everyone on your rosters (from Sleeper's player list, cached daily).
    const players = await loadPlayers(mine.flatMap((x) => x.roster.players || []), today);

    // This week's games per player, from the weekly stats feed. Early in a week the feed
    // only has a few rows, so it is used for game scores, not for who's on which team.
    const byPlayer = {};
    for (const r of weekRows) {
      const b = (byPlayer[r.player_id] ||= { games: [] });
      if (r.date >= (b.lastDate || '')) { b.lastDate = r.date; b.team = r.team; b.injury = r.player ? r.player.injury_status : undefined; }
      b.games.push(r);
    }
    for (const [pid, info] of Object.entries(players)) {
      const b = (byPlayer[pid] ||= { games: [] });
      b.info = info;
      b.team = b.team || info.team; // the feed's team wins: it reflects trades sooner
      if (b.injury !== undefined) b.info = { ...info, injury_status: b.injury }; // feed is fresher
    }

    render(mine.map(({ league, roster, m }) => buildLeague(league, roster, m, byPlayer, games)));
    $('sub').textContent = `${username} · week ${ctx.week} · ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
    $('status').textContent = Object.keys(games).length ? '' : 'No NBA games today.';
  } catch (err) {
    $('status').textContent = `Couldn't load: ${err.message}`;
  }
}

// Sleeper asks apps to fetch the full player list (~400 KB) at most once a day, so keep
// just the rostered players on the phone and refetch only on a new day or a new player.
async function loadPlayers(ids, today) {
  const cache = store.get('players', null);
  if (cache && cache.date === today && ids.every((id) => cache.map[id])) return cache.map;
  const all = await getJSON(`${SLEEPER}/players/nba`);
  const map = {};
  for (const id of new Set(ids)) {
    const p = all[id];
    if (p) map[id] = { first_name: p.first_name, last_name: p.last_name, team: p.team, injury_status: p.injury_status };
  }
  store.set('players', { date: today, map });
  return map;
}

function buildLeague(league, roster, m, byPlayer, games) {
  const lockIn = league.settings.game_mode === 1;
  const sc = league.scoring_settings || {};
  const skip = new Set([...(roster.reserve || []), ...(roster.taxi || [])]);
  const slotPts = {};
  (m.starters || []).forEach((pid, i) => { slotPts[pid] = (m.starters_points || [])[i] ?? 0; });

  const seen = store.get('lineupSeen', {});
  const rows = [];
  for (const pid of roster.players || []) {
    if (skip.has(pid)) continue;
    const bp = byPlayer[pid];
    if (!bp || !bp.info) continue; // unknown player
    const g = games[bp.team];
    if (!g) continue; // not playing today
    const p = { pid, info: bp.info, team: bp.team, game: g, starter: pid in slotPts, holds: slotPts[pid] ?? 0 };
    p.out = OUT.has(p.info.injury_status);

    // Sleeper shows a player's latest game score in whatever slot he is in now, even if he
    // was on the bench for that game. So remember, per game, whether he was in the lineup:
    // recorded when the page is open while his game is live (his spot can't change then),
    // or after it ends if nothing was recorded yet (he could have been moved by then).
    const key = `${league.league_id}:${pid}`;
    const day = (seen[key] ||= {});
    if (g.state === 'in' || (g.state === 'post' && !(ctx.today in day))) day[ctx.today] = p.starter;
    const lastPlayed = bp.games
      .filter((r) => r.date < ctx.today && r.stats && Object.keys(r.stats).length)
      .map((r) => r.date).sort().pop();
    const benchScore = lastPlayed && seen[key]?.[lastPlayed] === false;

    // Lock decision: in the lineup, hasn't tipped off, not ruled out, and his slot holds a
    // score from an earlier game he played in the lineup. That score stays until he tips
    // off unless you lock it first.
    p.decide = lockIn && p.starter && g.state === 'pre' && p.holds !== 0 && !p.out && !benchScore;

    // Auto-lock: the slot still shows an earlier game's score even though he has played since.
    if (lockIn && p.starter && slotPts[pid] !== 0) {
      const played = bp.games
        .filter((r) => r.stats && Object.keys(r.stats).length)
        .map((r) => ({ date: r.date, pts: score(r.stats, sc) }))
        .sort((a, b) => a.date.localeCompare(b.date));
      const match = played.filter((x) => near(x.pts, slotPts[pid])).pop();
      if (match && played.some((x) => x.date > match.date)) {
        p.autoLock = `kept ${match.date.slice(5).replace('-', '/')} score ${slotPts[pid]}`;
      }
    }
    rows.push(p);
  }
  // Keep about two weeks of lineup history.
  const cutoff = etDate(new Date(Date.now() - 14 * 864e5));
  for (const k of Object.keys(seen)) {
    for (const d of Object.keys(seen[k])) if (d < cutoff) delete seen[k][d];
    if (!Object.keys(seen[k]).length) delete seen[k];
  }
  store.set('lineupSeen', seen);

  rows.sort((a, b) => a.game.tip - b.game.tip || (a.info.last_name || '').localeCompare(b.info.last_name || ''));
  return { id: league.league_id, name: league.name.trim(), lockIn, rows };
}

const fullName = (p) => `${p.info.first_name || ''} ${p.info.last_name || ''}`.trim();
const tipTime = (d) => `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`;

// Split a league's players into: main list (bench + lock decisions), in lineup, hidden as locked.
function groups(lg) {
  const started = new Set(store.get(keyStarted(), []));
  const locked = new Set(store.get(keyLocked(), []));
  const unhide = new Set(store.get(keyUnhide(), []));
  const g = { main: [], lineup: [], hidden: [], started };
  for (const p of lg.rows) {
    const id = `${lg.id}:${p.pid}`;
    if (lg.lockIn && locked.has(id)) g.hidden.push({ p, id, why: 'you marked locked', undo: 'locked' });
    else if (p.autoLock && !unhide.has(id)) g.hidden.push({ p, id, why: `auto: ${p.autoLock}`, undo: 'auto' });
    else if (p.out && !p.starter) continue; // ruled out and on the bench: nothing to do
    else if (!p.starter || p.decide) g.main.push({ p, id });
    else g.lineup.push({ p, id });
  }
  return g;
}

let lastLeagues = [];
const openLineups = new Set(); // which "In lineup" lists are expanded (this visit only)

function render(leagues) {
  lastLeagues = leagues;
  const main = $('sheet');
  const y = window.scrollY; // rebuilding the list would otherwise jump to the top
  main.style.minHeight = `${main.offsetHeight}px`;
  main.innerHTML = '';

  for (const lg of leagues) {
    const { main: list, lineup, hidden, started } = groups(lg);
    const sec = document.createElement('section');
    sec.className = 'league';
    // Once a game tips off (live or final) nothing can change, so the row is greyed out.
    const left = list.filter((v) => v.p.game.state === 'pre' && !started.has(v.id)).length;
    sec.innerHTML = `<h2><span>${esc(lg.name)}${lg.lockIn ? '' : '<span class="tag">not lock-in</span>'}</span>
      <span class="count">${left} to go</span></h2>`;

    if (!list.length) sec.insertAdjacentHTML('beforeend', '<div class="empty">Nothing to decide today.</div>');
    for (const { p, id } of list) {
      const over = p.game.state !== 'pre';
      const row = playerRow(p, {
        cls: over ? 'over' : started.has(id) ? 'done' : '',
        check: `<input type="checkbox" ${started.has(id) ? 'checked' : ''} ${over ? 'disabled' : ''}
          aria-label="${p.decide ? 'letting it ride' : 'played him or passed'}">`,
        lock: p.decide ? '<button class="lock q" title="Tap once you have locked him in Sleeper">🔒?</button>' : '',
        extra: p.decide ? ` · holds ${p.holds}` : '',
      });
      row.querySelector('input').onchange = (e) => { toggleIn(keyStarted(), id, e.target.checked); render(leagues); };
      const lb = row.querySelector('.lock');
      if (lb) lb.onclick = () => { toggleIn(keyLocked(), id, true); render(leagues); };
      sec.appendChild(row);
    }

    if (lineup.length) {
      const d = document.createElement('details');
      d.className = 'lineup';
      d.open = openLineups.has(lg.id);
      d.ontoggle = () => { d.open ? openLineups.add(lg.id) : openLineups.delete(lg.id); };
      d.innerHTML = `<summary>In lineup (${lineup.length})</summary>`;
      for (const { p, id } of lineup) {
        const row = playerRow(p, {
          cls: p.game.state !== 'pre' ? 'over' : '',
          check: '<span></span>',
          lock: lg.lockIn ? '<button class="lock" title="Mark locked for the week">🔒</button>' : '',
          extra: '',
        });
        const lb = row.querySelector('.lock');
        if (lb) lb.onclick = () => { toggleIn(keyLocked(), id, true); render(leagues); };
        d.appendChild(row);
      }
      sec.appendChild(d);
    }

    if (hidden.length) {
      const d = document.createElement('details');
      d.innerHTML = `<summary>${hidden.length} hidden as locked</summary>`;
      for (const { p, id, why, undo } of hidden) {
        const h = document.createElement('div');
        h.className = 'h';
        h.innerHTML = `<span>${esc(p.info.first_name || '')} ${esc(p.info.last_name || '')} — ${esc(why)}</span><button>Show</button>`;
        h.querySelector('button').onclick = () => {
          if (undo === 'locked') toggleIn(keyLocked(), id, false); else toggleIn(keyUnhide(), id, true);
          render(leagues);
        };
        d.appendChild(h);
      }
      sec.appendChild(d);
    }

    // Free-text notes for this league, saved on the phone for today only.
    const note = document.createElement('textarea');
    note.className = 'note';
    note.rows = 1;
    note.placeholder = 'Notes for today…';
    note.value = store.get(keyNote(lg.id), '');
    const grow = () => { note.style.height = 'auto'; note.style.height = `${note.scrollHeight}px`; };
    note.oninput = () => { store.set(keyNote(lg.id), note.value); grow(); };
    sec.appendChild(note);
    main.appendChild(sec);
    grow();
  }
  main.style.minHeight = '';
  window.scrollTo(0, y);
}

// One player row: [checkbox] time  Name 🔒?
//                                   TEAM vs OPP · holds 23.5 LIVE GTD
function playerRow(p, { cls, check, lock, extra }) {
  const row = document.createElement('div');
  row.className = `p ${cls}`;
  const badge = p.game.state === 'in' ? '<span class="badge live">LIVE</span>'
    : p.game.state === 'post' ? '<span class="badge final">FINAL</span>' : '';
  const inj = p.info.injury_status ? `<span class="badge inj">${esc(p.info.injury_status)}</span>` : '';
  row.innerHTML = `${check}<span class="t">${tipTime(p.game.tip)}</span>
    <span class="name"><span class="top"><b>${esc(fullName(p))}</b>${lock}</span>
    ${esc(p.team)} ${esc(p.game.vs)}${esc(extra)}${badge}${inj}</span>`;
  return row;
}

// Plain text of today's main lists, for pasting into Notes:
//   8:00 Tyler Herro vs DET 🔒? 23.5 GTD
function notesText() {
  const out = [new Date().toLocaleDateString([], { weekday: 'short', month: 'numeric', day: 'numeric' })];
  for (const lg of lastLeagues) {
    const { main: list, started } = groups(lg);
    const lines = list
      .filter(({ p, id }) => p.game.state === 'pre' && !started.has(id))
      .map(({ p }) => [tipTime(p.game.tip), fullName(p), p.game.vs,
        p.decide ? `🔒? ${p.holds}` : '', p.info.injury_status || ''].filter(Boolean).join(' '));
    const note = store.get(keyNote(lg.id), '').trim();
    out.push('', lg.name, ...(lines.length ? lines : ['No one to play tonight']), ...(note ? [note] : []));
  }
  return out.join('\n');
}

async function copyForNotes() {
  const text = notesText();
  try {
    await navigator.clipboard.writeText(text);
    toast('Copied ✓ Paste into Notes');
  } catch {
    // Clipboard blocked: show the text so it can be selected by hand.
    $('copyText').value = text;
    $('copyBox').hidden = false;
    $('copyText').select();
  }
}

function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.hidden = true; }, 2000);
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function showSetup() {
  $('setup').hidden = false;
  $('username').value = store.get('username', '');
  $('username').focus();
}

$('setup').onsubmit = (e) => {
  e.preventDefault();
  store.set('username', $('username').value.trim());
  $('setup').hidden = true;
  load();
};
$('settings').onclick = () => { $('setup').hidden ? showSetup() : ($('setup').hidden = true); };
$('refresh').onclick = load;
$('copy').onclick = copyForNotes;
$('copyClose').onclick = () => { $('copyBox').hidden = true; };
document.addEventListener('visibilitychange', () => { if (!document.hidden && ctx) load(); });
load();
