#!/usr/bin/env bash
# LATRL One-Line Installer & Updater for macOS and Linux
# Usage: curl -fsSL https://raw.githubusercontent.com/Gassling/latrl/main/install.sh | bash

set -euo pipefail

# Wrap entire installer in main() so bash reads the full script from the curl pipe
# before executing any child process (prevents git/npm from consuming script stdin).
main() {
  export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

  local REPO_URL="https://github.com/Gassling/latrl.git"
  local INSTALL_DIR=""

  step() {
    printf '\n==> %s\n' "$1"
  }

  echo ""
  echo "LATRL — One-Command Installer"
  echo "------------------------------------------------------------"

  if ! command -v git >/dev/null 2>&1; then
    echo "Git is required to install LATRL."
    echo "  macOS: run 'xcode-select --install' or download from https://git-scm.com/downloads/mac"
    echo "  Linux: install git via your package manager (e.g. sudo apt install git)"
    exit 1
  fi

  if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
    echo "Node.js (LTS) is required to run LATRL."
    echo "  Install from https://nodejs.org (or 'brew install node' on macOS), then re-run this command."
    exit 1
  fi

  if [ -n "${LATRL_DIR:-}" ]; then
    INSTALL_DIR="$LATRL_DIR"
  elif [ -d "$PWD/.git" ] && [ -f "$PWD/scripts/install-app.mjs" ]; then
    INSTALL_DIR="$PWD"
  else
    INSTALL_DIR="$HOME/latrl"
  fi

  if [ -d "$INSTALL_DIR/.git" ]; then
    step "Updating existing LATRL installation in $INSTALL_DIR..."
    if [ -n "$(git -C "$INSTALL_DIR" status --porcelain --untracked-files=no </dev/null)" ]; then
      git -C "$INSTALL_DIR" stash push --quiet -m "latrl-pre-update-backup" </dev/null
    fi
    git -C "$INSTALL_DIR" pull --ff-only </dev/null
  else
    if [ -e "$INSTALL_DIR" ]; then
      echo "Folder $INSTALL_DIR already exists and is not a Git checkout."
      echo "Set LATRL_DIR=/another/path and run this command again."
      exit 1
    fi
    step "Downloading LATRL into $INSTALL_DIR..."
    git clone "$REPO_URL" "$INSTALL_DIR" </dev/null
  fi

  cd "$INSTALL_DIR"

  step "Installing packages (first install usually takes 20-45 seconds)..."
  if [ -d "$HOME/.npm" ] && [ ! -w "$HOME/.npm" ]; then
    export npm_config_cache="${TMPDIR:-/tmp}/latrl-npm-cache"
  fi

  # If this machine has a work/corporate ~/.npmrc pointing to an internal registry
  # (e.g. Artifactory/Nexus), ignore it for this install so public packages don't fail off-VPN.
  if [ -f "$HOME/.npmrc" ] && grep -Eq 'registry=.*|always-auth=' "$HOME/.npmrc" 2>/dev/null; then
    if grep -Ev '^[[:space:]]*#|registry\.npmjs\.org' "$HOME/.npmrc" | grep -Eq 'registry=|always-auth='; then
      echo "Detected a custom registry in ~/.npmrc — using public https://registry.npmjs.org/ for LATRL."
      export npm_config_userconfig="/dev/null"
    fi
  fi

  # Prefer IPv4 first on macOS/Linux to avoid Node/npm IPv6 DNS hangs,
  # cap fetch timeouts so bad connections fail fast instead of stalling 5+ minutes,
  # and detach stdin (</dev/null) so npm never blocks on the curl pipe.
  NODE_OPTIONS="--dns-result-order=ipv4first ${NODE_OPTIONS:-}" \
  npm_config_registry="https://registry.npmjs.org/" \
  npm_config_audit=false \
  npm_config_fund=false \
  npm_config_update_notifier=false \
  npm_config_progress=true \
  npm_config_fetch_timeout=30000 \
  npm_config_fetch_retries=2 \
  npm_config_fetch_retry_mintimeout=2000 \
  npm_config_fetch_retry_maxtimeout=10000 \
    npm install --registry=https://registry.npmjs.org/ --loglevel=info </dev/null

  local ENV_FILE="$INSTALL_DIR/.env"
  local HAS_KEY=0
  if [ -f "$ENV_FILE" ]; then
    local KEY_VAL
    KEY_VAL="$(grep -E '^[[:space:]]*GEMINI_API_KEY=' "$ENV_FILE" | tail -n 1 | sed -E 's/^[[:space:]]*GEMINI_API_KEY=//; s/^["'\'']//; s/["'\'']$//' || true)"
    if [ -n "$KEY_VAL" ] && [ "$KEY_VAL" != "MY_GEMINI_API_KEY" ]; then
      HAS_KEY=1
    fi
  fi

  if [ "$HAS_KEY" -eq 0 ] && [ -r /dev/tty ]; then
    echo ""
    echo "Add your Gemini API key (kept private in your local .env):"
    echo "  1. Open https://aistudio.google.com/apikey"
    echo "  2. Create or copy your key (starts with AIza...)"
    echo "  (Free keys work for Helium, Flash Lite & Build mode; add a paid plan to unlock Nano Banana, Neon & Carbon)"
    echo ""
    printf "Paste your Gemini API key (or press Enter to skip for later): " >/dev/tty
    local RAW_KEY=""
    IFS= read -r RAW_KEY </dev/tty || RAW_KEY=""
    local CLEAN_KEY
    CLEAN_KEY="$(printf '%s' "$RAW_KEY" | sed -E 's/^[[:space:]]+//; s/[[:space:]]+$//; s/^["'\'']//; s/["'\'']$//')"
    if [ -n "$CLEAN_KEY" ] && [ "$CLEAN_KEY" != "MY_GEMINI_API_KEY" ]; then
      if [ -f "$ENV_FILE" ]; then
        grep -vE '^[[:space:]]*GEMINI_API_KEY=' "$ENV_FILE" > "${ENV_FILE}.tmp" || true
        mv "${ENV_FILE}.tmp" "$ENV_FILE"
      fi
      printf 'GEMINI_API_KEY="%s"\n' "$CLEAN_KEY" >> "$ENV_FILE"
      chmod 600 "$ENV_FILE"
      echo "Saved GEMINI_API_KEY to .env."
    fi
  fi

  step "Building app and installing desktop icon..."
  node "$INSTALL_DIR/scripts/install-app.mjs" --no-prompt </dev/null

  step "Restarting LATRL with latest updates..."
  local PID_FILE="${TMPDIR:-/tmp}/latrl-server.pid"
  if [ -f "$PID_FILE" ]; then
    local OLD_PID
    OLD_PID="$(cat "$PID_FILE" 2>/dev/null || true)"
    if [ -n "$OLD_PID" ] && kill -0 "$OLD_PID" 2>/dev/null; then
      kill "$OLD_PID" 2>/dev/null || true
      sleep 0.3
    fi
  fi
  nohup node "$INSTALL_DIR/scripts/desktop-launcher.mjs" </dev/null >/dev/null 2>&1 &

  echo ""
  echo "LATRL is ready! Open it anytime from Applications / Spotlight or your app launcher."
  echo "Tip: Run this same one-line command again whenever you want to update."
  echo ""
}

main "$@"
