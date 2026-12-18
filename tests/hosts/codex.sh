#!/usr/bin/env bash
# Exercise native discovery in a clean, temporary user profile. No model needed.
set -euo pipefail
repo=$(cd "$(dirname "$0")/../.." && pwd -P)
sandbox=$(mktemp -d "${TMPDIR:-/tmp}/design-loop-codex.XXXXXXXX")
trap 'rm -rf -- "$sandbox"' EXIT
mkdir -p "$sandbox"/{home,config,project}
cd "$sandbox/project"
host() {
  env -i PATH="$PATH" HOME="$sandbox/home" CODEX_HOME="$sandbox/config" \
    XDG_CONFIG_HOME="$sandbox/home/.config" codex "$@"
}
host --version
host plugin marketplace add "$repo" --json
host plugin add design-loop@design-loop --json > "$sandbox/installed.json"
host plugin list --json > "$sandbox/list.json"
env -i PATH="$PATH" HOME="$sandbox/home" CODEX_HOME="$sandbox/config" node - "$sandbox" "$repo" <<'JS'
const {spawn} = require('node:child_process')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const [, , dir, repo] = process.argv
const installed = require(dir + '/installed.json')
assert.equal(installed.pluginId, 'design-loop@design-loop')
assert.equal(installed.version, require(repo+'/plugin.json').version)
assert.ok(require(dir+'/list.json').installed.find(p=>p.pluginId===installed.pluginId && p.enabled))
const server = spawn('codex',['app-server'], {stdio:['pipe','pipe','inherit']})
const timer = setTimeout(()=>server.kill(), 15000)
let discovered = false
function request(obj){server.stdin.write(JSON.stringify(obj)+'\n')}
require('node:readline').createInterface({input:server.stdout}).on('line', line=>{
  const event = JSON.parse(line)
  if(event.id===1){
    request({method:'initialized'})
    request({method:'skills/list',params:{forceReload:true},id:2})
  } else if(event.id===2){
    const matched=event.result.data[0].skills.filter(s=>s.pluginId===installed.pluginId)
    assert.equal(matched.length,1)
    assert.ok(matched[0].enabled)
    assert.ok(['design-loop','design-loop:design-loop'].includes(matched[0].name))
    assert.deepEqual(fs.readFileSync(matched[0].path), fs.readFileSync(repo+'/skills/design-loop/SKILL.md'))
    const engine = require('node:path').join(require('node:path').dirname(matched[0].path),'scripts','engine.mjs')
    assert.equal(require('node:child_process').execFileSync(process.execPath,[engine,'--version'],{encoding:'utf8'}).trim(), installed.version)
    require('node:child_process').execFileSync(process.execPath,[repo+'/tests/hosts/init.mjs',engine],{stdio:'inherit'})
    console.log('PASS · Codex app-server registered '+matched[0].name)
    fs.writeFileSync(dir+'/engine-path',engine,{flag:'wx'})
    discovered=true
    server.stdin.end()
    server.kill()
  }
})
server.on('close',()=>{clearTimeout(timer);assert.ok(discovered)})
request({method:'initialize',params:{clientInfo:{name:'design_loop_test',version:'1.0'}},id:1})
JS
if [[ ${ACTIVATION_FIXTURE:-0} == 1 ]]; then
  env -i PATH="$PATH" TMPDIR="$sandbox" HOME="$sandbox/home" CODEX_HOME="$sandbox/config" \
    node "$repo/tests/hosts/activation.mjs" codex "$(cat "$sandbox/engine-path")"
  env -i PATH="$PATH" TMPDIR="$sandbox" HOME="$sandbox/home" CODEX_HOME="$sandbox/config" \
    node "$repo/tests/hosts/activation.mjs" codex "$(cat "$sandbox/engine-path")" scoped
  env -i PATH="$PATH" TMPDIR="$sandbox" HOME="$sandbox/home" CODEX_HOME="$sandbox/config" \
    node "$repo/tests/hosts/activation.mjs" codex "$(cat "$sandbox/engine-path")" storybook
fi
if [[ -n ${PROJECT_COPY:-} ]]; then
  env -i PATH="$PATH" HOME="$sandbox/home" node "$repo/tests/hosts/pilot.mjs" codex \
    "$(cat "$sandbox/engine-path")" "$PROJECT_COPY" "$sandbox" "${BASELINE_ENGINE:-}"
fi
host plugin remove design-loop@design-loop --json
test -z "$(ls -A)"
