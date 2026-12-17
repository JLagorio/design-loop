import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import test, {type TestContext} from 'node:test';
import { inspect } from '../../packages/browser/index.js';
import { loadJourney } from '../../packages/browser/journey.js';
import { inventory } from '../../packages/browser/static.js';
import { compareWidths, type Visual } from '../../packages/browser/visual.js';

async function temporary(t:TestContext,root=tmpdir()){
  const path=await mkdtemp(join(root,'visual-'));
  t.after(()=>rm(path,{recursive:true,force:true}));
  return path;
}

test('journeys require concrete, approved steps with a checked terminal state',async t=>{
  const root=await temporary(t);
  const path=join(root,'fixture.json');
  const target={testId:'client'};
  const good=[{click:{role:'button',name:'Open'}},{visible:target},{press:'Escape'},{hidden:target}];
  for (const steps of [
    [],[{click:target}],[{hidden:target}],[{click:'#client'},{visible:target}],
    [{visible:{...target,script:'ignored'}}],[{click:target,visible:target}],
    [{press:'Control+W'},{visible:target}],[{visible:{role:'unknown',name:'Example'}}],
    [{visible:target},{hidden:target},{hidden:target}],[{visible:{testId:' '}}],
  ]) {
    await writeFile(path,JSON.stringify({version:1,steps}));
    await assert.rejects(loadJourney(root,'fixture.json'),/journey|Finish|Before/);
  }
  await writeFile(path,JSON.stringify({version:1,steps:good}));
  await symlink(path,join(root,'unsafe.json'));
  await assert.rejects(loadJourney(root,'unsafe.json'),/Symbolic/);
  await assert.rejects(loadJourney(root,'../fixture.json'),/relative/);
  const parsed=await loadJourney(root,'fixture.json');
  assert.equal(parsed.steps.length,4);
  assert.match(parsed.digest,/^[a-f0-9]{64}$/);
  await mkdir(join(root,'dist'));
  await assert.rejects(inspect(root,{build:'dist',journey:'fixture.json'}),/only with --html/);
});

test('Storybook ownership hints cannot instruct filesystem reads',async t=>{
  const root=await temporary(t);
  await writeFile(join(root,'iframe.html'),'');
  const imports=['./src/Save.stories.tsx','../src/Outside.stories.tsx','https://example.invalid/Save.stories.js','.private/Save.stories.tsx'];
  await writeFile(join(root,'index.json'),JSON.stringify({entries:Object.fromEntries(imports.map((importPath,i)=>[
    'item-'+i,{type:'story',id:'item-'+i,importPath}
  ]))}));
  assert.deepEqual((await inventory(root)).map(x=>x.sourceHint),['src/Save.stories.tsx',undefined,undefined,undefined]);
});

test('width differences use measured neighboring widths within one state',()=>{
  const sample=(w:number):Visual=>({documentWidth:480,horizontalOverflow:Math.max(0,480-w),controls:[],headings:[],frames:0,openShadowRoots:0});
  const results=compareWidths([{id:'one',width:768,visual:sample(768)},{id:'one',width:640},
    {id:'two',width:480,visual:sample(480)},{id:'one',width:390,visual:sample(390)},{id:'one',width:320,visual:sample(320)}]);
  assert.deepEqual(results.map(x=>[x.narrower,x.wider,x.delta.overflowPixels]),[[320,390,70],[390,768,90]]);
});

const fixture=process.env.BROWSER_FIXTURE && resolve(process.env.BROWSER_FIXTURE);
const integration={skip: !fixture && 'Set BROWSER_FIXTURE to a built copy of examples/storybook'};

test('real Chromium measures responsive geometry, focus, visibility and static control candidates',integration,async t=>{
  const root=fixture!;
  const path=await temporary(t,root);
  const source=relative(root,join(path,'Example.tsx')).replaceAll('\\','/');
  const build=join(path,'dist');
  await mkdir(build);
  await writeFile(join(path,'Example.tsx'),'export const Example=()=>\n<button data-testid="private-alias">Go</button>');
  await writeFile(join(build,'index.html'),`<style>
    button { width:84px; height:32px; border:0; outline:0; background:#ddd; color:#000; }
    h1 {font-size:14px} h3 {font-size:17px}
    .hide { position:relative; width:88px; }
    .cover {display:none}
    @media(max-width:500px) {
      .pin {width:16px;height:16px}
      .clip {width:32px; overflow:hidden}
      .cover {display:block;position:absolute;inset:0;background:gray}
    }
  </style><h1>Title</h1><h3>Subtitle</h3>
  <button class="pin" data-testid="private-alias">private label</button>
  <div class="clip"><button>Cancel</button></div>
  <div class="hide"><button tabindex="1">Save</button><span class="cover"></span></div>`);
  const result=await inspect(root,{build:relative(root,build),html:'index.html',keyboard:true,widths:[1280,375]});
  assert.equal(result.ok,true,JSON.stringify(result.findings));
  const wide=result.cases[0].visual!,narrow=result.cases[1].visual!;
  assert.equal(wide.controls.length,3);
  assert.equal(narrow.keyboard?.stops.length,3);
  assert.equal(narrow.keyboard?.stops[0].selector,narrow.controls[2].selector);
  assert.equal(narrow.keyboard?.end,'document');
  assert.ok(narrow.keyboard?.stops.some(s=>s.signals.includes('noIndicatorChange')));
  for (const rule of ['layout.clipped','layout.occluded','layout.small-target','layout.heading-order','layout.heading-size','focus.priority'])
    assert.ok(result.findings.some(f=>f.rule===rule && f.selector && f.width===375 && f.severity==='warning'),rule);
  assert.deepEqual(narrow.controls[0].sourceCandidates,[{file:source,line:2}]);
  assert.doesNotMatch(JSON.stringify(result),/private-alias|private label/);
  assert.deepEqual(result.responsive[0].delta,{controls:0,headings:0,inViewport:0,overflowPixels:0,small:1,clipped:1,occluded:1});
});

test('journey replays local interactions before capture and binds visual baselines to exact instructions',integration,async t=>{
  const root=fixture!;
  const dir=await temporary(t,root);
  await mkdir(join(dir,'dist/assets'),{recursive:true});
  await writeFile(join(dir,'dist/index.html'),'<button data-testid="run">Open</button><button hidden data-testid="next">Close</button><script type="module" src="/assets/step.js"></script>');
  await writeFile(join(dir,'dist/assets/step.js'),`
    const [run,next]=document.querySelectorAll('button');
    run.onclick=()=>{next.hidden=false;next.focus()};
    next.onclick=()=>{next.hidden=true;run.focus()};`);
  const job=join(dir,'plan.json');
  const next={testId:'next'};
  const steps=[{click:{role:'button',name:'Open'}},{visible:next},{focused:next},
    {press:'Enter'},{hidden:next},{focused:{testId:'run'}}];
  await writeFile(job,JSON.stringify({version:1,steps}));
  const options={build:relative(root,join(dir,'dist')),html:'index.html',journey:relative(root,job),widths:[375]};
  const capture=relative(root,join(dir,'reference'));
  const first=await inspect(root,{...options,capture});
  assert.equal(first.ok,true,JSON.stringify(first.findings));
  assert.equal(first.cases[0].journey?.passed,true);
  assert.equal(first.cases[0].journey?.steps.length,steps.length);
  assert.equal(first.cases[0].visual?.controls.length,1);
  assert.equal(JSON.parse(await readFile(join(root,capture,'manifest.json'),'utf8')).matrix.journey,first.cases[0].journey?.digest);
  await writeFile(job,JSON.stringify({version:1,steps:[{focused:{testId:'run'}}]}));
  await assert.rejects(inspect(root,{...options,baseline:capture,capture:relative(root,join(dir,'other'))}),/matrix/);
  const failed=await inspect(root,{...options,capture:relative(root,join(dir,'failed'))});
  assert.equal(failed.ok,false);
  assert.ok(failed.findings.some(f=>f.rule==='journey.failed' && f.message.includes('step 1 (focused)')));
  assert.equal(failed.cases[0].journey?.passed,false);
  assert.equal(failed.cases[0].journey?.steps[0].passed,false);
  assert.equal((await readdir(join(dir,'failed'))).includes('manifest.json'),false);
});

test('fixed overlays escape scroller clipping unless a containing block traps them',integration,async t=>{
  const root=fixture!,build=await temporary(t,root);
  await writeFile(join(build,'index.html'),`<style>
    section {width:42px;height:40px;overflow:hidden}
    button {width:90px;height:32px}
    .overlay {position:fixed;top:2px;left:90px}
    .anchored {transform:translateZ(0)}
  </style>
  <section><div class="overlay"><button>Free</button></div></section>
  <section class="anchored"><div class="overlay"><button>Trapped</button></div></section>`);
  const result=await inspect(root,{build:relative(root,build),html:'index.html',keyboard:true,widths:[375]});
  const controls=result.cases[0].visual!.controls;
  assert.equal(controls.length,2);
  assert.equal(controls[0].signals.includes('clipped'),false);
  assert.equal(controls[1].signals.includes('clipped'),true);
});
