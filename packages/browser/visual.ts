import type { Page } from 'playwright-core';
import { parseSource, scan, walk } from '../discovery/source.js';
import { example } from '../discovery/examples.js';

type Site={file:string;line:number};
type Box={x:number;y:number;width:number;height:number};
type Identity={selector:string; sourceCandidates?:Site[]};
type Signal='small'|'occluded'|'clipped'|'positiveTabIndex'|'offscreen'|'noIndicatorChange';
type Sample=Identity & {box:Box; signals:Signal[]};
type Heading={selector:string; level:number; size:number};
type Control=Sample & {tabIndex:number; inViewport:boolean};
export interface Visual {
  documentWidth:number;
  horizontalOverflow:number;
  headings:Heading[];
  controls:Control[];
  keyboard?:{stops:Sample[]; end:'repeat'|'document'|'changed'|'outside'};
  openShadowRoots:number;
  frames:number;
}
export interface Responsive {
  id:string;
  narrower:number;
  wider:number;
  delta:{controls:number;inViewport:number;headings:number;overflowPixels:number;small:number;clipped:number;occluded:number};
}
type Report=(rule:string,message:string,severity:'warning',target?:Identity)=>void;
type Probe={
  selector:string;box:Box;tabIndex:number;inViewport:boolean;signals:Signal[];
  testId:string|null;paint:string;
};

// Executed in the page by Playwright. Keep helpers inside the callback.
// Structural selectors contain no page text, classes, URLs or application IDs.
function measure({scope,focus}:{scope:string;focus:boolean}) {
  const root=document.querySelector(scope||'body');
  if (!root) throw Error('Missing measurement root');
  const tools={
    selector(element:Element) {
      const parts:string[]=[];
      for (let node:Element|null=element;node;node=node.parentElement) {
        const tag=/^(html|body|header|main|article|section|nav|aside|div|footer|button|a|input|textarea|select|summary|form|p|span|h[1-6]|ol|ul|li|table|tr|th|td|tbody|thead|dialog|label|fieldset)$/.test(node.localName)
          ? node.localName : '*';
        let position=1;
        for (let prev=node.previousElementSibling;prev;prev=prev.previousElementSibling) position++;
        parts.push(tag+':nth-child('+position+')');
      }
      return parts.reverse().join('>');
    },
    visible(element:Element){
      const rect=element.getBoundingClientRect();
      return rect.width>0 && rect.height>0 && element.checkVisibility({checkOpacity:true,checkVisibilityCSS:true});
    },
    probe(node:HTMLElement):Probe {
      const style=getComputedStyle(node);
      const {x,y,width,height,left,top,bottom,right}=node.getBoundingClientRect();
      const box={x:Math.round(x),y:Math.round(y),width:Math.round(width),height:Math.round(height)};
      // Test points only inside the visible area. Ignore scrollable ancestors
      // when diagnosing clipping, since they can intentionally host long lists.
      let x0=left,y0=top,x1=right,y1=bottom;
      let clipped=false;
      // Fixed overlays escape intervening scrollers up to their fixed-position
      // containing block. A transform or paint containment can re-anchor them.
      let fixed=style.position==='fixed';
      for (let parent=node.parentElement;parent && parent!==document.body;parent=parent.parentElement) {
        const ancestor=getComputedStyle(parent);
        if (ancestor.display==='contents' || ancestor.display==='inline') continue;
        if (fixed) {
          const anchor=[ancestor.transform,ancestor.perspective,ancestor.filter,ancestor.backdropFilter,
            ancestor.translate,ancestor.scale,ancestor.rotate].some(value=>value && value!=='none') ||
            /(^| )(paint|layout|strict|content)( |$)/.test(ancestor.contain) ||
            ancestor.contentVisibility==='auto' ||
            ancestor.willChange.split(',').some(prop=>['transform','perspective','filter','backdrop-filter','translate','scale','rotate'].includes(prop.trim()));
          if (!anchor) continue;
        }
        fixed=ancestor.position==='fixed';
        const bounds=parent.getBoundingClientRect();
        if (ancestor.overflowX!=='visible') {
          if (x1>x0 && /^(hidden|clip)$/.test(ancestor.overflowX) && (x0<bounds.left-1||x1>bounds.right+1)) clipped=true;
          x0=Math.max(x0,bounds.left);
          x1=Math.min(x1,bounds.right);
        }
        if (ancestor.overflowY!=='visible') {
          if (y1>y0 && /^(hidden|clip)$/.test(ancestor.overflowY) && (y0<bounds.top-1||y1>bounds.bottom+1)) clipped=true;
          y0=Math.max(y0,bounds.top);
          y1=Math.min(y1,bounds.bottom);
        }
      }
      x0=Math.max(0,x0);
      x1=Math.min(innerWidth,x1);
      y0=Math.max(0,y0);
      y1=Math.min(innerHeight,y1);
      const signals:Signal[]=[];
      const inViewport=x1>x0 && y1>y0;
      if (clipped) signals.push('clipped');
      if (focus && (!inViewport || !tools.visible(node))) signals.push('offscreen');
      if (inViewport && style.pointerEvents!=='none') {
        const points=[[.5,.5],[.25,.25],[.75,.25],[.25,.75],[.75,.75]];
        let covered=true;
        for (const [u,v] of points) {
          const hit=document.elementFromPoint(x0+(x1-x0)*u,y0+(y1-y0)*v);
          if (hit && node.contains(hit)) covered=false;
        }
        if (covered) signals.push('occluded');
      }
      if (!focus && (width<24 || height<24) && style.display!=='inline' && style.pointerEvents!=='none')
        signals.push('small');
      if (!focus && node.tabIndex>0) signals.push('positiveTabIndex');
      const paint=[style.outline,style.outlineOffset,style.boxShadow,style.border,style.backgroundColor,style.color].join('|');
      return {selector:tools.selector(node),box,tabIndex:node.tabIndex,inViewport,signals,testId:node.getAttribute('data-testid'),paint};
    },
  };
  const controls:Probe[]=[];
  const headings:Heading[]=[];
  let end:'document'|'outside'|undefined;
  let openShadowRoots=0,frames=0,inventory=0;
  if (focus) {
    const current=document.activeElement;
    if (!current || current===document.body || current===document.documentElement) end='document';
    else if (!root.contains(current) || !(current instanceof HTMLElement)) end='outside';
    else controls.push(tools.probe(current));
  } else {
    const candidates='a[href],button,input,select,textarea,summary,[contenteditable=true],[tabindex],'
      +'[role=button],[role=link],[role=checkbox],[role=radio],[role=switch],[role=tab],[role=menuitem],'
      +'[role=combobox],[role=listbox],[role=slider],[role=textbox],[role=searchbox],[role=spinbutton]';
    for (const node of root.querySelectorAll('*')) {
      if (node.shadowRoot) openShadowRoots++;
      if (node.localName==='iframe') frames++;
      if (!(node instanceof HTMLElement)) continue;
      if (node.matches('h1,h2,h3,h4,h5,h6,[role=heading]') && tools.visible(node) && !node.closest('[aria-hidden=true]')) {
        const level=Number(node.getAttribute('aria-level') ?? node.localName[1]);
        if (Number.isSafeInteger(level) && level>=1)
          headings.push({level,selector:tools.selector(node),size:parseFloat(getComputedStyle(node).fontSize)});
      }
      if (!node.matches(candidates)||node.closest('[inert]')||node.matches(':disabled')) continue;
      // Transparent controls can reveal themselves on keyboard focus.
      inventory++;
      if (node.matches('[aria-disabled=true]') || !tools.visible(node)) continue;
      controls.push(tools.probe(node));
    }
  }
  return {controls,headings,end,inventory,documentWidth:document.documentElement.scrollWidth,frames,openShadowRoots};
}

const messages:Record<Signal,[string,string]>={
  small:['layout.small-target','Control is under 24 CSS px on one axis. Check spacing, associated labels and the effective hit area.'],
  occluded:['layout.occluded','None of five sampled viewport points hit this control. Check layers, pointer handling and scrolling.'],
  clipped:['layout.clipped','Control extends beyond a clipping ancestor. Check reachability and intentionally collapsed content.'],
  positiveTabIndex:['focus.priority','Positive tab index can override the reading order. Verify keyboard navigation.'],
  offscreen:['focus.hidden','Keyboard focus reached an invisible or out-of-view element.'],
  noIndicatorChange:['focus.indicator','No change detected in the sampled focus styles. Check parent, pseudo-element and custom focus indicators.'],
};
function emit(item:Sample,report:Report) {
  for (const signal of item.signals) {
    const [rule,message]=messages[signal];
    report(rule,message+' Measured '+item.box.width+' × '+item.box.height+' CSS px.','warning',item);
  }
}

export interface Measurements {
  visual:Visual;
  keyboard:()=>Promise<void>;
}
type Hints=Map<string,Identity[]>;
export async function measurements(page:Page,scope:string,width:number,report:Report,hints:Hints):Promise<Measurements> {
  const record=await page.evaluate(measure,{scope,focus:false});
  const visual:Visual={documentWidth:record.documentWidth,horizontalOverflow:Math.max(0,record.documentWidth-width),
    controls:[],headings:record.headings,frames:record.frames,openShadowRoots:record.openShadowRoots};
  const baseline=new Map<string,string>();
  function remember(probe:Probe,item:Identity) {
    if (!probe.testId) return;
    if (!hints.has(probe.testId)) hints.set(probe.testId,[]);
    hints.get(probe.testId)!.push(item);
  }
  for (const probe of record.controls) {
    const {testId,paint,...control}=probe;
    baseline.set(control.selector,paint);
    remember(probe,control);
    visual.controls.push(control);
    emit(control,report);
  }
  for (let i=1;i<record.headings.length;i++) {
    const before=record.headings[i-1],current=record.headings[i];
    if (current.level>before.level+1)
      report('layout.heading-order','Visible heading level changes from '+before.level+' to '+current.level+'. Check the section hierarchy.','warning',current);
    if (current.level>before.level && current.size>before.size)
      report('layout.heading-size','Lower-level heading is larger than the preceding heading. Check intended visual priority.','warning',current);
  }
  if (record.frames || record.openShadowRoots) report('layout.scope','Nested frames or shadow roots require separate measurement.','warning');
  return {visual,keyboard:async()=>{
    const order=new Set<string>();
    const stops:Sample[]=[];
    const keyboard:NonNullable<Visual['keyboard']>={stops,end:'changed'};
    visual.keyboard=keyboard;
    // One more step than the initial control inventory distinguishes an end
    // from a repeat. Dynamically growing interfaces remain explicitly partial.
    for (let i=0;i<=record.inventory;i++) {
      await page.keyboard.press('Tab');
      const result=await page.evaluate(measure,{scope,focus:true});
      if (result.end) {keyboard.end=result.end;break;}
      const probe=result.controls[0];
      if (order.has(probe.selector)) {keyboard.end='repeat';break;}
      order.add(probe.selector);
      const {box,selector,signals}=probe;
      if (baseline.get(selector)===probe.paint) signals.push('noIndicatorChange');
      const stop={box,selector,signals};
      stops.push(stop);
      remember(probe,stop);
      emit(stop,report);
    }
    if (keyboard.end==='changed') report('focus.changed','Tab traversal went beyond the initial control inventory. Check dynamic states independently.','warning');
    if (!stops.length && record.controls.some(c=>c.tabIndex>=0)) report('focus.empty','No in-scope keyboard stop was recorded. Check initial focus and page boundaries.','warning');
  }};
}

// The browser never receives product source. Match literal test IDs in memory,
// publishing just candidate code locations and leaving duplicate owners visible.
export function linkHints(project:string,hints:Hints,limits:string[]) {
  if (!hints.size) return;
  try {
    const sources=scan(project);
    if (sources.limits.length) limits.push('Some product sources could not be checked for control ownership.');
    let failed=false;
    for (const [file,body] of sources.files) {
      if (!/\.[mc]?[jt]sx?$/i.test(file) || example.test(file) || !body.includes('data-testid')) continue;
      try {
        walk(parseSource(file,body),node=>{
          if (node.type!=='JSXAttribute'||node.name.type!=='JSXIdentifier'||node.name.name!=='data-testid') return;
          const value=node.value?.type==='JSXExpressionContainer'?node.value.expression:node.value;
          if (value?.type!=='StringLiteral') return;
          for (const item of hints.get(value.value) ?? []) {
            item.sourceCandidates ??= [];
            item.sourceCandidates.push({file,line:node.loc?.start.line ?? 1});
          }
        });
      } catch {failed=true;}
    }
    if (failed) limits.push('Some JSX could not be parsed for ownership hints.');
    limits.push('Source candidates match literal JSX test IDs. Confirm build freshness and actual ownership separately.');
  } catch {limits.push('Control ownership could not be checked against the selected sources.');}
}

export function compareWidths(cases:{id:string;width:number;visual?:Visual}[]) {
  const groups=new Map<string,{width:number;visual:Visual}[]>();
  for (const {id,width,visual} of cases) if (visual) {
    if (!groups.has(id)) groups.set(id,[]);
    groups.get(id)!.push({width,visual});
  }
  const output:Responsive[]=[];
  for (const [id,group] of groups) {
    group.sort((a,b)=>a.width-b.width);
    for (let i=1;i<group.length;i++) {
      const a=group[i-1],b=group[i];
      const signals=(signal:Signal)=>a.visual.controls.filter(c=>c.signals.includes(signal)).length-b.visual.controls.filter(c=>c.signals.includes(signal)).length;
      output.push({id,narrower:a.width,wider:b.width,delta:{
        controls:a.visual.controls.length-b.visual.controls.length,
        inViewport:a.visual.controls.filter(c=>c.inViewport).length-b.visual.controls.filter(c=>c.inViewport).length,
        headings:a.visual.headings.length-b.visual.headings.length,
        overflowPixels:a.visual.horizontalOverflow-b.visual.horizontalOverflow,
        small:signals('small'),clipped:signals('clipped'),occluded:signals('occluded'),
      }});
    }
  }
  return output;
}
