import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { Page } from 'playwright-core';
import { pathIn } from './static.js';

// An approved local journey can select a control by a literal accessible name
// or test ID. It cannot supply scripts, arbitrary selectors, URLs or text input.
const roles = ['button','link','heading','menuitem','tab','radio','checkbox','switch',
  'searchbox','textbox','combobox','listbox','option','dialog','alertdialog','region','treeitem'] as const;
const keys = ['Tab','Shift+Tab','Enter','Escape','Space','ArrowDown','ArrowUp','ArrowLeft','ArrowRight','Home','End'] as const;
type Target = { testId: string } | { role: typeof roles[number]; name: string };
type Action = 'click'|'visible'|'hidden'|'focused';
type Step = { action:'press'; key:typeof keys[number] } | { action:Action; target:Target };
export interface Journey { digest:string; steps:Step[] }
export interface JourneyResult { digest:string; steps:{action:Step['action']; passed:boolean}[]; passed:boolean }
const object = (value:unknown):value is Record<string,unknown> => !!value && typeof value==='object' && !Array.isArray(value);
const literal = (value:unknown):value is string => typeof value==='string' && !!value.trim() && !/[\x00-\x1f\x7f]/.test(value);
const includes = <T extends string>(list:readonly T[], value:unknown):value is T => list.some(item=>item===value);
function parse(item:unknown,i:number):Step {
  const invalid=()=>Error('Invalid journey step '+(i+1)+'. Use a single supported action with an exact target or key.');
  if (!object(item) || Object.keys(item).length!==1) throw invalid();
  const [action,target]=Object.entries(item)[0];
  if (action==='press' && includes(keys,target)) return {action,key:target};
  if (!includes(['click','visible','hidden','focused'] as const,action) || !object(target)) throw invalid();
  const n=Object.keys(target).length;
  if (n===1 && literal(target.testId)) return {action,target:{testId:target.testId}};
  if (n===2 && includes(roles,target.role) && literal(target.name)) return {action,target:{role:target.role,name:target.name}};
  throw invalid();
}
export async function loadJourney(project:string,file:string):Promise<Journey> {
  if (!/\.json$/i.test(file)) throw Error('Use a reviewed journey JSON file within the approved project');
  const raw=await readFile(await pathIn(project,file,'file'));
  let data:unknown;
  try { data=JSON.parse(raw.toString('utf8')); } catch { throw Error('Invalid journey JSON'); }
  if (!object(data) || data.version!==1 || Object.keys(data).length!==2 || !Array.isArray(data.steps) || !data.steps.length)
    throw Error('Expected a version 1 journey with nonempty steps');
  const steps=data.steps.map(parse);
  if (!['visible','hidden','focused'].includes(steps.at(-1)!.action)) throw Error('Finish a journey with a visible, hidden or focused assertion');
  // A misspelled hidden target by itself would pass on every page.
  const seen=new Set<string>();
  for (const step of steps) if (step.action!=='press') {
    const key=JSON.stringify(step.target);
    if (step.action==='hidden' && !seen.has(key)) throw Error('Before hidden, observe the same target via visible, click or focused');
    if (step.action==='hidden') seen.delete(key);
    else seen.add(key);
  }
  return {digest:createHash('sha256').update(raw).digest('hex'),steps};
}
export async function replay(page:Page,journey:Journey,result:JourneyResult,signal?:AbortSignal) {
  for (const step of journey.steps) {
    const current={action:step.action,passed:false};
    result.steps.push(current);
    try {
      if (step.action==='press') await page.keyboard.press(step.key);
      else {
        const target=step.target;
        const locator='testId' in target ? page.getByTestId(target.testId) : page.getByRole(target.role,{name:target.name,exact:true});
        if (step.action==='click') await locator.click();
        else if (step.action==='focused') {
          await locator.waitFor({state:'visible'});
          signal?.throwIfAborted();
          if (!await locator.evaluate(el=>el.matches(':focus'))) throw Error('Expected focus');
        } else await locator.waitFor({state:step.action});
      }
    } catch (error) {
      // Do not expose locator input or Playwright's captured snippet.
      const failure=Error('Journey failed at step '+result.steps.length+' ('+step.action+'). Check the approved action, target and resulting UI.');
      if (error instanceof Error && error.name==='TimeoutError') failure.name='TimeoutError';
      throw failure;
    }
    signal?.throwIfAborted();
    current.passed=true;
  }
  result.passed=true;
}
