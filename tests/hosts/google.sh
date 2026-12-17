#!/usr/bin/env bash
# Local smoke test for the Google CLIs. No credentials, prompts to a model or app writes.
# Run bash tests/hosts/google.sh [gemini|agy|both] with Node and the selected hosts on PATH.
set -euo pipefail

mode=${1:-both}
case "$mode" in
  gemini|agy|both) ;;
  *) echo "Expected gemini, agy or both" >&2; exit 2 ;;
esac

repo=$(cd "$(dirname "$0")/../.." && pwd -P)
sandbox=$(mktemp -d "${TMPDIR:-/tmp}/design-loop-google.XXXXXXXX")
sandbox=$(cd "$sandbox" && pwd -P)
trap 'rm -rf -- "$sandbox"' EXIT
mkdir -p "$sandbox"/{home,project}
cd "$sandbox/project"

host() {
  env -i PATH="$PATH" HOME="$sandbox/home" TERM=dumb NO_COLOR=1 "$@"
}

if [[ $mode != agy ]]; then
  host gemini --version
  # Trust only our local extension in the disposable profile.
  printf 'y\n' | host gemini extensions install "$repo" --consent
  host gemini skills list > "$sandbox/gemini.txt"
  cat "$sandbox/gemini.txt"
  grep -Eq '^design-loop \[Enabled\]' "$sandbox/gemini.txt"
  extension="$sandbox/home/.gemini/extensions/design-loop"
  grep -Fq "$extension/skills/design-loop/SKILL.md" "$sandbox/gemini.txt"
  diff -r "$repo/skills" "$extension/skills"
  test "$(node "$extension/skills/design-loop/scripts/engine.mjs" --version)" = "$(node -p "require('$repo/plugin.json').version")"
  host node "$repo/tests/hosts/init.mjs" "$extension/skills/design-loop/scripts/engine.mjs"
  if [[ ${ACTIVATION_FIXTURE:-0} == 1 ]]; then
    env -i PATH="$PATH" TMPDIR="$sandbox" HOME="$sandbox/home" TERM=dumb NO_COLOR=1 \
      node "$repo/tests/hosts/activation.mjs" gemini "$extension/skills/design-loop/scripts/engine.mjs"
  fi
  if [[ -n ${PROJECT_COPY:-} ]]; then
    host node "$repo/tests/hosts/pilot.mjs" gemini "$extension/skills/design-loop/scripts/engine.mjs" \
      "$PROJECT_COPY" "$sandbox" "${BASELINE_ENGINE:-}"
  fi
  host gemini extensions uninstall design-loop
  test ! -e "$extension"
  echo "PASS · Gemini CLI installed, discovered and removed Design Loop"
fi

if [[ $mode != gemini ]]; then
  host agy --version
  host agy plugin validate --strict "$repo"
  host agy plugin install "$repo"
  host agy plugin list --json > "$sandbox/agy.json"
  cat "$sandbox/agy.json"
  node - "$sandbox/agy.json" "$repo/plugin.json" <<'JS'
const assert = require('node:assert/strict')
const plugin = require(process.argv[2]).find(item => item.name === 'design-loop')
assert.equal(plugin?.enabled, true)
assert.equal(plugin.version, require(process.argv[3]).version)
assert.deepEqual(plugin.skills, ['design-loop'])
JS
  plugin="$sandbox/home/.gemini/config/plugins/design-loop"
  diff -r "$repo/skills" "$plugin/skills"
  test "$(node "$plugin/skills/design-loop/scripts/engine.mjs" --version)" = "$(node -p "require('$repo/plugin.json').version")"
  host node "$repo/tests/hosts/init.mjs" "$plugin/skills/design-loop/scripts/engine.mjs"
  if [[ -n ${PROJECT_COPY:-} ]]; then
    host node "$repo/tests/hosts/pilot.mjs" agy "$plugin/skills/design-loop/scripts/engine.mjs" \
      "$PROJECT_COPY" "$sandbox" "${BASELINE_ENGINE:-}"
  fi
  host agy plugin uninstall design-loop
  test ! -e "$plugin"
  echo "PASS · Antigravity CLI validated, installed, discovered and removed Design Loop"
fi

test -z "$(ls -A)"
