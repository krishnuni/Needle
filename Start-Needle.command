#!/bin/zsh
# One terminal session per library. No background service or launch agent.
set -eu
cd "$(dirname "$0")"
echo 'Needle  /  Last.fm updates'
echo 'This starts a local helper for the Ghan export form.'
printf 'Last.fm username: '
read -r account
if [[ -z "$account" ]]; then exit 1; fi
if ! command -v python3 >/dev/null; then
  echo 'Install Python 3 from python.org, then open this launcher again.'
  exit 1
fi
if [[ ! -f .venv/needle-ready ]]; then
  echo 'First run installs Playwright into .venv and its Chromium browser on this Mac.'
  printf 'Continue with installation? [y/N] '
  read -r response
  case "$response" in
    [Yy]|[Yy][Ee][Ss]) ;;
    *) exit 0 ;;
  esac
  python3 -m venv .venv
  .venv/bin/python -m pip install playwright
  .venv/bin/python -m playwright install chromium
  touch .venv/needle-ready
fi
echo 'Go to https://krishnuni.github.io/Needle/ and select Sync → Ghan helper → Save & sync.'
exec .venv/bin/python sync.py "$account"
