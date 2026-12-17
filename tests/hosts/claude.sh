#!/usr/bin/env bash
# Smoke-test a private marketplace with Claude Code and Node on PATH.
# Default check sends only a startup control message. See docs/clients.md for the optional fixture.
set -euo pipefail
repo=$(cd "$(dirname "$0")/../.." && pwd -P)
sandbox=$(mktemp -d "${TMPDIR:-/tmp}/design-loop-claude.XXXXXXXX")
trap 'rm -rf -- "$sandbox"' EXIT
mkdir -p "$sandbox"/{home,config,project}
cd "$sandbox/project"

host() {
  env -i PATH="$PATH" HOME="$sandbox/home" CLAUDE_CONFIG_DIR="$sandbox/config" \
    DISABLE_AUTOUPDATER=1 CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1 \
    ANTHROPIC_BASE_URL=http://127.0.0.1:1 claude "$@"
}

host --version
for manifest in plugin marketplace; do
  if ! host plugin validate --strict --json "$repo/.claude-plugin/$manifest.json" > "$sandbox/validation.json"; then
    cat "$sandbox/validation.json" >&2
    exit 1
  fi
done
host plugin install design-loop --marketplace "$repo" --json
host plugin list --json > "$sandbox/plugins.json"
printf '%s\n' '{"type":"control_request","request_id":"list","request":{"subtype":"initialize"}}' |
  host -p --tools '' --verbose --input-format stream-json --output-format stream-json > "$sandbox/startup.jsonl"

node - "$sandbox" "$repo" <<'JS'
const fs = require('node:fs')
const assert = require('node:assert/strict')
const [, , dir, repo] = process.argv
const manifest = require(repo + '/.claude-plugin/plugin.json')
const plugin = require(dir + '/plugins.json').find(p => p.id === 'design-loop@design-loop')
assert.ok(plugin?.enabled, 'Design Loop did not load')
assert.equal(plugin.scope, 'user')
assert.equal(plugin.version, manifest.version)
const file = '/skills/design-loop/SKILL.md'
assert.deepEqual(fs.readFileSync(plugin.installPath + file), fs.readFileSync(repo + file))
const engine = plugin.installPath + '/skills/design-loop/scripts/engine.mjs'
assert.equal(require('node:child_process').execFileSync(process.execPath,[engine,'--version'],{encoding:'utf8'}).trim(), manifest.version)
require('node:child_process').execFileSync(process.execPath,[repo+'/tests/hosts/init.mjs',engine],{stdio:'inherit'})
fs.writeFileSync(dir+'/engine-path',engine,{flag:'wx'})
const events = fs.readFileSync(dir + '/startup.jsonl', 'utf8').trim().split('\n').map(JSON.parse)
const response = events.find(event => event.response?.request_id === 'list')?.response
assert.equal(response?.subtype, 'success')
const entry = response.response.commands.find(c => c.name === 'design-loop:design-loop')
assert.ok(entry, 'Canonical command missing')
assert.ok(entry.aliases?.includes('design-loop'), 'Unqualified alias missing')
assert.deepEqual(fs.readdirSync(process.cwd()), [], 'Install changed the empty host project')
console.log('PASS · Claude Code registered /design-loop:design-loop and /design-loop')
JS
if [[ ${ACTIVATION_FIXTURE:-0} == 1 ]]; then
  env -i PATH="$PATH" TMPDIR="$sandbox" HOME="$sandbox/home" CLAUDE_CONFIG_DIR="$sandbox/config" DISABLE_AUTOUPDATER=1 CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1 \
    node "$repo/tests/hosts/activation.mjs" claude "$(cat "$sandbox/engine-path")"
fi
if [[ -n ${PROJECT_COPY:-} ]]; then
  env -i PATH="$PATH" HOME="$sandbox/home" node "$repo/tests/hosts/pilot.mjs" claude \
    "$(cat "$sandbox/engine-path")" "$PROJECT_COPY" "$sandbox" "${BASELINE_ENGINE:-}"
fi
