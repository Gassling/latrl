#!/usr/bin/env bash
# LATRL One-Line Installer & Updater for macOS and Linux
# Usage: curl -fsSL https://raw.githubusercontent.com/Gassling/latrl/main/install.sh | bash

set -euo pipefail

REPO_URL="https://github.com/Gassling/latrl.git"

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
  if [ -n "$(git -C "$INSTALL_DIR" status --porcelain --untracked-files=no)" ]; then
    git -C "$INSTALL_DIR" stash push --quiet -m "latrl-pre-update-backup"
  fi
  git -C "$INSTALL_DIR" pull --ff-only
else
  if [ -e "$INSTALL_DIR" ]; then
    echo "Folder $INSTALL_DIR already exists and is not a Git checkout."
    echo "Set LATRL_DIR=/another/path and run this command again."
    exit 1
  fi
  step "Downloading LATRL into $INSTALL_DIR..."
  git clone "$REPO_URL" "$INSTALL_DIR"
fi

cd "$INSTALL_DIR"

step "Installing packages..."
npm install --no-audit --no-fund

ENV_FILE="$INSTALL_DIR/.env"
HAS_KEY=0
if [ -f "$ENV_FILE" ]; then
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
  IFS= read -r RAW_KEY </dev/tty || RAW_KEY=""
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
node "$INSTALL_DIR/scripts/install-app.mjs" --no-prompt

step "Restarting LATRL with latest updates..."
PID_FILE="${TMPDIR:-/tmp}/latrl-server.pid"
if [ -f "$PID_FILE" ]; then
  OLD_PID="$(cat "$PID_FILE" 2>/dev/null || true)"
  if [ -n "$OLD_PID" ] && kill -0 "$OLD_PID" 2>/dev/null; then
    kill "$OLD_PID" 2>/dev/null || true
    sleep 0.3
  fi
fi
node "$INSTALL_DIR/scripts/desktop-launcher.mjs" >/dev/null 2>&1 &

echo ""
echo "LATRL is ready! Open it anytime from Applications / Spotlight or your app launcher."
echo "Tip: Run this same one-line command again whenever you want to update."
echo ""
