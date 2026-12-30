# Needle

[Open the listening archive](https://krishnuni.github.io/Needle/)

Needle puts years of listening history on one screen. Choose a week, a month or the entire archive. Follow a genre into its tracks, compare your most played songs with recent favourites, or find the exact time you last heard a track.

The public demo uses generated listening events. Personal archives stay in the browser, and the site works without an account.

## Open a library

1. Choose **Import history**. Open a Spotify Extended Streaming History ZIP, a Ghan scrobble CSV, a combined Listening-History ZIP or CSV, or a Needle backup.
2. Check the date range before opening the archive. This replaces the current library. To extend it, use **Sync** instead.
3. Select a track to open Spotify or edit the genre. An artist default applies across the catalogue. Per-track edits take priority.
4. Use **My library → Export backup** before clearing website data or changing browsers. The compressed backup includes the Last.fm username and genre edits. Connection settings and API keys stay behind.

For a new combined library, import Spotify first. Then use **Sync** to append a Last.fm CSV. Overlapping Last.fm dates are ignored. When Spotify is absent, a complete Ghan export works on its own.

## Apple Music Replay

Open an existing library, then choose **My library → Apple Music Replay**. Select one or more annual Replay JSON responses saved as .json or .txt and choose **Save Replay**. The Replay button opens a separate year and ranking browser for songs, artists, genres and albums. Search a list by name or genre.

Both embedded views and responses with a separate resources dictionary are supported. Entries are merged by Apple period ID. Year comparisons can add a handful of entries for an earlier year without an annual total. Rankings cover only the supplied entries, and genre totals can overlap. Annual Replay data has no complete sequence of plays, so it never changes history, listening scores or the sync timestamp. Backups preserve the summaries. Artwork, preview URLs and personal station or playlist details are omitted.

## Updates

Needle always starts at the newest saved play, even after a failed update. It advances the time only after a successful import. Repeat downloads are safe. The optional **Recheck 14 days** operation catches scrobbles submitted late by an offline player.

### Direct Last.fm sync

Choose **Sync → Last.fm API → Save & sync** with your own valid API key and public username. The key owner needs an active Last.fm Pro subscription to read recent tracks. Enter only the API key, never a password or shared secret. The browser calls Last.fm directly on every visit. Each update uses a fixed upper bound, fetches up to 200 scrobbles per page with `user.getRecentTracks` and ignores the currently playing item until it has a timestamp. Without an eligible key, choose either Ghan option below.

### Manual Ghan sync

Open **Sync → Copy time & open Ghan**. In [the Ghan exporter](https://mainstream.ghan.nl/export.html) enter your public Last.fm username, choose **Scrobbles** and **CSV**, and paste the value into **Previous timestamp**. Add the downloaded CSV in the same Sync panel. The numeric suffix of a Ghan filename is a Unix timestamp in seconds.

### Automatic Ghan sync

On macOS, run `zsh Start-Needle.command` from the project folder. The launcher asks for your username and confirms installation of the browser dependency on the first run. Leave the terminal open, then select **Sync → Ghan helper → Save & sync**.

The static site cannot operate a form on another origin or read files from Downloads. This optional local companion uses an isolated Chromium session to fill the same public form, then returns the CSV to Needle. It needs Python 3.10 or newer and Playwright. For manual setup on macOS or Linux, run these commands once.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install playwright
.venv/bin/python -m playwright install chromium
```

Start the helper with your own public username in place of USERNAME.

```sh
.venv/bin/python sync.py USERNAME
```

While it runs, choose **Sync → Ghan helper → Save & sync**. Opening the site again checks for newer plays. If prompted, allow the site to contact the local helper. Stop with Ctrl+C. The helper binds to 127.0.0.1 on port 42681, checks the origin and the configured account, and discards temporary downloads. Ghan receives your username and the timestamp. Its form may change. An unavailable helper, browser restriction or failed export leaves the archive intact. The manual option works without the companion.

## Counting and storage

- The importer runs in a worker. It reads only the expected entries in stored or deflated ZIPs. IP addresses, locations and device identifiers are excluded from the saved library.
- IndexedDB holds a dictionary of track metadata and a time-ordered array of events. A revision check inside the write transaction protects edits across tabs. IndexedDB and key storage are scoped to the site origin, which other Pages projects on the same hostname share. For a dedicated origin, run a local copy.
- History includes skips and non-music records. Select All and search History by a local date such as `2025-05-03`. Spotify music hours include short plays. Rankings count Spotify tracks played for at least 30 seconds plus scrobbles. Last.fm durations are unknown and never counted toward measured time.
- **Recent weight** gives a play from three weeks ago half the weight of a play at the archive’s endpoint. Periods use the timestamp of the newest record so older archives remain browsable.
- Genres are editable artist-level suggestions from a small built-in catalogue. Unmatched artists appear under **Untagged**. Spelling variants and artists with the same name can affect grouping.

## Development

The front end is static HTML, CSS and JavaScript modules. There is no build step. Run the following from the repository root, then visit [the local site](http://127.0.0.1:8080/).

```sh
python3 -m http.server 8080 --bind 127.0.0.1
```

Run the tests with Node.js 20+ and Python. Tests use fixtures and make no requests to music services.

```sh
node tests.mjs
python3 -m unittest test_sync
```

GitHub Pages serves the root of the main branch. Keep personal exports, browser backups, API credentials and local environments out of the repository.
