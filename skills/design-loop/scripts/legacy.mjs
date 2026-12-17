// Read v0.1 state in place. Do not import, update or run any legacy application file.
import {createHash} from 'node:crypto'
import {parseArgs} from 'node:util'
import {pathToFileURL} from 'node:url'
import {Records} from './records.mjs'

const steps = 'brief map options choose prototype critique design approve build verify learn'.split(' ')
const sha = text => createHash('sha256').update(text).digest('hex')
// v0.1 hashed json.dumps(records, sort_keys=True), including separators and ASCII escapes.
const quoted = text => JSON.stringify(text).replace(/[\u007f-\uffff]/g,
  c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'))
function legacyJson(value) {
  if (Array.isArray(value)) return '[' + value.map(legacyJson).join(', ') + ']'
  if (value === null || typeof value !== 'object') return quoted(value)
  const keys = Object.keys(value).sort((a,b)=>Buffer.from(a).compare(Buffer.from(b)))
  return '{' + keys.map(k=>quoted(k)+': '+legacyJson(value[k])).join(', ') + '}'
}
export function inspect(root, id) {
  if (!/^[a-z][a-z0-9-]{0,63}$/.test(id ?? '')) throw Error('Expected v0.1 task ID')
  const project = new Records(root)
  const folder = '.design-loop/features/' + id + '/'
  const data = project.json(folder+'state.json')
  const rows = data.records
  if (data.schema !== 1 || id !== data.id || !Array.isArray(rows) || rows.length > steps.length)
    throw Error('Unsupported or invalid legacy state')
  for (const [i,r] of rows.entries()) {
    const step = steps[i]
    try {
      if (r?.step !== step) throw Error('Step order')
      if (['choose','approve'].includes(step)) {
        if (sha(legacyJson(rows.slice(0,i))).slice(0,12) !== r.revision ||
            !r.by?.trim() || !r.note?.trim() || (step === 'choose' && !['A','B','C','D'].includes(r.option)))
          throw Error('Decision mismatch')
        continue
      }
      if (sha(project.read(folder+step+'.md')) !== r.digest) throw Error('Document changed')
      const basis = {brief:'context.md', design:'design/system.md'}[step]
      if (basis && rows.length < steps.length && sha(project.read('.design-loop/'+basis)) !== r.basis)
        throw Error('Shared context changed')
      if (['verify','critique'].includes(step) && r.result !== 'pass') throw Error('No pass recorded')
      if (!r.files || typeof r.files !== 'object' || Array.isArray(r.files)) throw Error('Invalid attachments')
      if (['prototype','design','verify'].includes(step) && !Object.keys(r.files).length)
        throw Error('Missing attachment')
      for (const [name,digest] of Object.entries(r.files)) {
        if (sha(project.read(folder+'artifacts/'+name)) !== digest) throw Error('Attachment changed')
      }
    } catch (err) {
      return {id, state:'paused', revisit:step, reason:err.code || err.message}
    }
  }
  return {id, state:'legacy inputs match', next:steps[rows.length] || 'complete', independentReview:'not established'}
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const {values,positionals} = parseArgs({options:{root:{type:'string'}},allowPositionals:true})
    if (positionals.length !== 1) throw Error('Use legacy.mjs ID [--root DIR]')
    const result = inspect(values.root ?? process.cwd(), positionals[0])
    console.log(JSON.stringify(result))
    if (result.state === 'paused') process.exitCode = 1
  } catch (err) {console.error(err.code || err.message);process.exitCode = 2}
}
