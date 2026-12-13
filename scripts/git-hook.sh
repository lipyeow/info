#!/bin/sh
# Runs a git hook command with this repo's Node version (from .nvmrc).
# Git hooks use whatever `node` is first on PATH, which may be older.
# Usage (from package.json "simple-git-hooks"): sh scripts/git-hook.sh <command...>

if [ -s "${NVM_DIR:-$HOME/.nvm}/nvm.sh" ]; then
  . "${NVM_DIR:-$HOME/.nvm}/nvm.sh"
  nvm use --silent >/dev/null 2>&1
fi

required=$(cat .nvmrc)
major=$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null)
if [ "${major:-0}" -lt "$required" ]; then
  echo "git hook: needs Node $required or newer, found $(node --version 2>/dev/null || echo none)." >&2
  echo "Install it (e.g. 'nvm install') and try again." >&2
  exit 1
fi

exec "$@"
