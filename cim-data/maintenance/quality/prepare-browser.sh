#!/usr/bin/env bash
set -euo pipefail
PREFIX="$1"
# Standard Ubuntu hosted runner includes Google Chrome. Keep the qualified
# Playwright driver; explicitly log actual browser version, no apt on normal path.
timeout 150 npm --prefix "$PREFIX" install --no-audit --no-fund --fetch-retries=1 --fetch-timeout=90000 playwright@1.56.1
if command -v google-chrome >/dev/null && google-chrome --version; then
  echo "CIM_QA_BROWSER=chrome" >> "$GITHUB_ENV"
  echo "Browser preparation: preinstalled Google Chrome; no browser download"
else
  echo "Preinstalled Google Chrome unavailable: bounded bundled Chromium fallback"
  timeout 300 "$PREFIX/node_modules/.bin/playwright" install --with-deps --only-shell chromium
  echo "CIM_QA_BROWSER=bundled" >> "$GITHUB_ENV"
fi
