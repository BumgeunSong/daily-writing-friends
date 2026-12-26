#!/bin/bash
set -euo pipefail

# Only run in Claude Code remote environment
if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  exit 0
fi

# Async mode - runs in background while session starts
echo '{"async": true, "asyncTimeout": 300000}'

echo "Installing Claude Code plugins..."

# Track installation results
SUCCEEDED=()
FAILED=()

install_plugin() {
  local plugin="$1"
  if claude plugin install "$plugin" --scope user 2>/dev/null; then
    SUCCEEDED+=("$plugin")
  else
    FAILED+=("$plugin")
  fi
}

# Add third-party marketplaces
if claude plugin marketplace add superpowers-marketplace 2>/dev/null; then
  echo "Added superpowers-marketplace"
else
  echo "Warning: Failed to add superpowers-marketplace"
fi

# enabledPlugins in settings.json is the single list; a hand-kept copy here drifted before.
SETTINGS="${CLAUDE_PROJECT_DIR:-.}/.claude/settings.json"
while IFS= read -r plugin; do
  install_plugin "$plugin"
done < <(jq -r '.enabledPlugins | to_entries[] | select(.value) | .key' "$SETTINGS")

# Summary
echo ""
echo "=== Plugin Installation Summary ==="
if [ ${#SUCCEEDED[@]} -gt 0 ]; then
  echo "Installed: ${SUCCEEDED[*]}"
fi
if [ ${#FAILED[@]} -gt 0 ]; then
  echo "Failed: ${FAILED[*]}"
fi
echo "==================================="
