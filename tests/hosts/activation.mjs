// Run only via tests/hosts/*.sh with an empty working directory, fresh profile
// and cleared environment. The loopback provider replies with fixed text. No
// product, model, live credential or agent-generated tool call is involved.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {createServer} from 'node:http'
import {dirname,join,resolve} from 'node:path'
import {createInterface} from 'node:readline'
import {stripVTControlCharacters} from 'node:util'

const [host,engine,scenario]=process.argv.slice(2)
const scoped = scenario==='storybook' ? 'cna you help me set up storybook in this project' : 'Compare the queue and the detail page and help me form a strategy. No edits.'
assert.ok(!scenario || (host==='codex' && ['scoped','storybook'].includes(scenario)))
assert.ok(['codex','claude','gemini'].includes(host))
assert.deepEqual(readdirSync('.'),[])
assert.equal(process.env.HOME,resolve('../home'))
assert.equal(process.env.TMPDIR,resolve('..'))
const skill=readFileSync(join(dirname(engine),'..','SKILL.md'),'utf8')
  .replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/,'').trim()
assert.ok(skill.startsWith('# Design Loop'))
const reply='Received the offline fixture.'
const dummy='local-fixture-not-a-key'
let completeBody=false,acknowledged=false

function stream(res,events){
  res.writeHead(200,{'Content-Type':'text/event-stream'})
  for(const e of events){
    if(e.type) res.write('event: '+e.type+'\n')
    res.write('data: '+JSON.stringify(e)+'\n\n')
  }
  res.end()
}
function json(res,payload){
  res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(payload))
}
function respond(res,route,request){
  if(host==='claude' && route==='/v1/messages/count_tokens') return json(res,{input_tokens:1})
  if(host==='gemini' && route.endsWith(':countTokens')) return json(res,{totalTokens:1})
  const codex=host==='codex' && route==='/v1/responses'
  const claude=host==='claude' && route==='/v1/messages'
  const gemini=host==='gemini' && /^\/v1beta\/models\/[\w.-]+:(streamG|g)enerateContent$/.test(route)
  if(!codex && !claude && !gemini) return res.writeHead(404).end()
  const messages=codex?request.input:claude?request.messages:request.contents
  const body = JSON.stringify(messages??[])
  completeBody ||= body.includes(JSON.stringify(skill).slice(1,-1)) && (!scenario || body.includes(scoped))
  const usage={input_tokens:1,output_tokens:1}
  if(codex){
    const item={id:'msg_fixture',type:'message',role:'assistant',status:'completed',
      content:[{type:'output_text',text:reply,annotations:[]}]}
    return stream(res,[
      {type:'response.created',response:{id:'resp_fixture',status:'in_progress'}},
      {type:'response.output_item.added',output_index:0,item:{...item,status:'in_progress',content:[]}},
      {type:'response.output_item.done',output_index:0,item},
      {type:'response.completed',response:{id:'resp_fixture',status:'completed',output:[item],usage:{...usage,total_tokens:2}}}
    ])
  }
  if(claude){
    const message={id:'msg_fixture',type:'message',role:'assistant',model:request.model,
      stop_reason:null,stop_sequence:null,usage,content:[]}
    if(!request.stream) return json(res,{...message,content:[{type:'text',text:reply}],stop_reason:'end_turn'})
    return stream(res,[
      {type:'message_start',message},
      {type:'content_block_start',index:0,content_block:{type:'text',text:''}},
      {type:'content_block_delta',index:0,delta:{type:'text_delta',text:reply}},
      {type:'content_block_stop',index:0},
      {type:'message_delta',delta:{stop_reason:'end_turn',stop_sequence:null},usage:{output_tokens:1}},
      {type:'message_stop'}
    ])
  }
  const streaming=route.endsWith(':streamGenerateContent')
  const text=streaming?reply:'{"complexity_score":3}'
  const response={candidates:[{index:0,content:{role:'model',parts:[{text}]},finishReason:'STOP'}],
    usageMetadata:{promptTokenCount:1,candidatesTokenCount:1,totalTokenCount:2}}
  return streaming?stream(res,[response]):json(res,response)
}
const listener=createServer(async(req,res)=>{
  if(req.method!=='POST') return res.writeHead(405).end()
  try {
    const data=[]
    for await(const chunk of req) data.push(chunk)
    respond(res,req.url.split('?')[0],JSON.parse(Buffer.concat(data)))
  } catch {res.writeHead(400).end()}
})

function startCodex(url){
  const provider='model_providers.fixture={name="Loopback",base_url="'+url+'/v1",wire_api="responses",request_max_retries=0,stream_max_retries=0}'
  const client=spawn('codex',['app-server','-c','project_doc_max_bytes=0','--disable','shell_snapshot',
    '-c','model_provider="fixture"','-c',provider,'-c','analytics.enabled=false','-c','model="gpt-5.4"'],
    {stdio:['pipe','pipe','ignore']})
  const send=(method,params,id)=>client.stdin.write(JSON.stringify({id,method,params})+'\n')
  createInterface({input:client.stdout}).on('line',line=>{
    const e=JSON.parse(line)
    if(e.error) return client.kill()
    if(e.id===1){
      send('initialized')
      send('thread/start',{ephemeral:true,cwd:process.cwd(),approvalPolicy:'never',sandbox:'read-only',modelProvider:'fixture'},2)
    }
    if(e.id===2){
      if(e.result.modelProvider!=='fixture') return client.kill()
      send('turn/start',{threadId:e.result.thread.id,input:[{type:'text',text:'$design-loop:design-loop '+(scenario ? scoped : 'init'),text_elements:[]}]},3)
    }
    if(e.method==='turn/completed'){
      acknowledged=e.params.turn.status==='completed'
      client.kill()
    }
  })
  send('initialize',{clientInfo:{name:'design_loop_fixture',version:'1.0'}},1)
  return client
}

function startClaude(url){
  const client=spawn('claude',['--print','--tools','','--no-session-persistence','--output-format','json','/design-loop init'],
    {env:{...process.env,ANTHROPIC_BASE_URL:url,ANTHROPIC_API_KEY:dummy},stdio:['ignore','pipe','ignore']})
  let output=''
  client.stdout.on('data',chunk=>{output+=chunk})
  client.on('close',code=>{acknowledged=code===0 && output.includes(reply)})
  return client
}

function startGemini(url){
  // Launch an actual interactive session. Headless -p and startup -i treat a
  // slash invocation as plain text in some client versions.
  writeFileSync(join(process.env.HOME,'.gemini','settings.json'),
    JSON.stringify({security:{auth:{selectedType:'gemini-api-key'}}}),{flag:'wx'})
  const client=spawn('script',['-qefc','stty cols 120 rows 42; gemini -m gemini-2.5-flash','/dev/null'],
    {env:{...process.env,TERM:'xterm-256color',GEMINI_API_KEY:dummy,GOOGLE_GEMINI_BASE_URL:url},stdio:['pipe','pipe','ignore']})
  let screen='',typed=false
  client.stdout.on('data',chunk=>{
    screen=(screen+stripVTControlCharacters(chunk.toString())).slice(-32000)
    if(!typed && screen.includes('Type your message') && screen.includes('1 skill')){
      typed=true
      // The skill counter paints before the slash-command registry settles.
      setTimeout(()=>{if(!client.killed) client.stdin.write('/design-loop:design-loop init')},1800).unref()
      setTimeout(()=>{if(!client.killed) client.stdin.write('\r')},2400).unref()
    }
    if(!acknowledged && screen.includes(reply)){
      acknowledged=true
      client.kill()
    }
  })
  return client
}

listener.listen(0,'127.0.0.1')
await once(listener,'listening')
try {
  const url='http://127.0.0.1:'+listener.address().port
  const client={codex:startCodex,claude:startClaude,gemini:startGemini}[host](url)
  client.stdin?.on('error',()=>client.kill())
  const timeout=setTimeout(()=>client.kill(),60000)
  try {await once(client,'close')} finally {clearTimeout(timeout)}
  assert.ok(acknowledged,host+' did not complete a local fixture turn')
  assert.ok(completeBody,host+' did not supply the complete installed skill body. Check activation and size limits.')
  console.log('PASS · '+host+' activated the complete installed skill ('+Buffer.byteLength(skill)+' body bytes) via loopback for '+(scenario || 'init'))
} finally {
  listener.close()
  listener.closeAllConnections()
}
