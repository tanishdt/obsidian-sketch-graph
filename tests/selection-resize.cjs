'use strict';
const assert = require('node:assert/strict');
const Module = require('node:module');
const original = Module._load;
class Node {
  constructor(tag, doc) {
    this.tagName = tag.toUpperCase(); this.ownerDocument = doc;
    this.children = []; this.attrs = {}; this.events = {}; this.value = '';
    this.classList = { add() {}, toggle() {} }; this.style = {};
  }
  addEventListener(key, fn) { this.events[key] = fn; }
  fire(key, args = {}) { this.events[key]({ preventDefault() {}, ...args }); }
  appendChild(n) { n.parentElement = this; this.children.push(n); }
  removeChild(n) { this.children.splice(this.children.indexOf(n), 1); }
  get firstChild() { return this.children[0]; }
  get firstElementChild() { return this.firstChild; }
  set textContent(t) { this.text = String(t); this.children = []; }
  get textContent() { return this.text; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k] ?? null; }
  hasAttribute(k) { return Object.hasOwn(this.attrs, k); }
  closest(selector) {
    const attr = selector.slice(1, -1);
    for (let n = this; n; n = n.parentElement) if (n.hasAttribute(attr)) return n;
    return null;
  }
  focus() {}
  scrollIntoView() {}
  setPointerCapture() {}
}
const doc = {
  createElement: (tag) => new Node(tag, doc), createElementNS: (_, tag) => new Node(tag, doc),
  addEventListener() {}, removeEventListener() {},
};
class Modal { constructor() { this.contentEl = new Node('div', doc); this.modalEl = new Node('div', doc); } }
Module._load = (name, ...args) => name === 'obsidian'
  ? {Plugin: class {}, Modal, Scope: class { register() {} }} : original(name, ...args);
const { GraphEditor, blank, parse, serialize, resizeSelectionData, resizeFrame, resizeCorners, resizeFactor, selectionBounds, itemScale } = require('../main.js').internals;
Module._load = original;


const data=blank();
data.items=[
  {id:'a',type:'point',x:2,y:3,label:'A',fontSize:12,dx:4,dy:7},
  {id:'b',type:'point',x:5,y:6},
  {id:'circle',type:'circle',a:{x:2,y:2},b:{x:3,y:3.625},angle:25},
  {id:'arr',type:'doubleCurvedArrow',pts:[{ref:'a'},{x:4,y:4},{ref:'b'}],label:'curve'},
  {id:'pen',type:'pen',pts:[[3,3],[4,5]]},
  {id:'text',type:'text',x:3,y:5,label:'Regression',rot:30},
  {id:'area',type:'fill',pts:[{x:2,y:2},{x:3,y:2},{x:3,y:3}]},
  {id:'chart',type:'chart',a:{x:2,y:2},b:{x:4,y:4},chart:{kind:'scatter',raw:'1,2\n3,4'}},
  {id:'outside',type:'point',x:9,y:8},
  {id:'link',type:'line',a:{ref:'a'},b:{ref:'outside'}},
];
const ids=data.items.filter(i=>i.id!=='outside').map(i=>i.id);
const initial=structuredClone(data),scaled=resizeSelectionData(data,ids,[150,280],1.5);
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+' != '+b);
const item=(d,id)=>d.items.find(i=>i.id===id);
const ratio=(a,b,c,d)=>Math.hypot(a.x-b.x,a.y-b.y)/Math.hypot(c.x-d.x,c.y-d.y);
close(ratio(item(scaled,'a'),item(scaled,'b'),item(initial,'a'),item(initial,'b')),1.5);
close(ratio(item(scaled,'circle').a,item(scaled,'circle').b,item(initial,'circle').a,item(initial,'circle').b),1.5);
assert.equal(item(scaled,'circle').angle,25);
assert.equal(item(scaled,'text').rot,30);
assert.equal(item(scaled,'arr').pts[0].ref,'a');
assert.equal(item(scaled,'link').b.ref,undefined);
assert.deepEqual(item(scaled,'outside'),item(initial,'outside'));
assert.equal(item(scaled,'a').dx,6);assert.equal(item(scaled,'a').dy,10.5);
for(const id of ids)close(itemScale(item(scaled,id)),1.5);
assert.deepEqual(data,initial);
assert.deepEqual(parse(serialize(scaled)),scaled);
assert.deepEqual(resizeSelectionData(initial,ids,[150,280],1),initial);
const e=new GraphEditor({},initial,()=>{});
e.onOpen();e.pixel=ev=>[ev.clientX,ev.clientY];e.snap=false;
const attr=(k)=>e.svg.children.filter(n=>n.hasAttribute(k));
const event=(target,x,y,extras={})=>({target,clientX:x,clientY:y,pointerType:'mouse',buttons:1,button:0,pointerId:1,timeStamp:1000,preventDefault(){},...extras});
const handles=()=>attr('data-group-resize');
const center=n=>[+n.getAttribute('x')+5.5,+n.getAttribute('y')+5.5];
const drag=(n,factor,touch=false)=>{
  const h=handles()[n],p=center(h),q=center(handles()[(n+2)%4]),delta=p.map((x,i)=>(x-q[i])*(factor-1));
  const ev=event(h,...p,{pointerType:touch?'touch':'mouse'});
  e.svg.fire('pointerdown',ev);
  assert.ok(e.drag?.resizeSelection);
  e.svg.fire('pointermove',{...ev,clientX:p[0]+delta[0],clientY:p[1]+delta[1],pointerId:2});
  const before=structuredClone(e.data);
  e.svg.fire('pointermove',{...ev,clientX:p[0]+delta[0],clientY:p[1]+delta[1]});
  assert.notDeepEqual(e.data,before);
  assert.ok(Math.abs(e.drag.factor-factor)<1e-7);
  e.svg.fire('pointerup',{...ev,buttons:0,clientX:p[0]+delta[0],clientY:p[1]+delta[1]});
};
e.selectAll();assert.equal(handles().length,4);
for(let n=0;n<4;n++){
  const before=structuredClone(e.data);
  drag(n,.8,n===3);
  assert.equal(e.undoStack.length,1);
  assert.equal(e.selected.length,before.items.length);
  close(itemScale(item(e.data,'b')),.8);
  e.undo();assert.deepEqual(e.data,before);
  e.selectAll();
}
e.selected=['circle'];e.render();assert.equal(handles().length,4);
const before=structuredClone(e.data);
drag(2,1.3);close(itemScale(item(e.data,'circle')),1.3);
assert.deepEqual(item(e.data,'a'),item(before,'a'));
const after=structuredClone(e.data);e.undo();assert.deepEqual(e.data,before);e.redo();assert.deepEqual(e.data,after);
e.selectAll();const h=handles()[0],p=center(h),ev=event(h,...p);
e.svg.fire('pointerdown',ev);e.svg.fire('pointermove',{...ev,clientX:p[0]+25,clientY:p[1]+15});
e.svg.fire('pointercancel',ev);assert.deepEqual(e.data,after);
assert.equal(e.selected.length,after.items.length);
const move=attr('data-group-move')[0];e.svg.fire('pointerdown',event(move,250,250));
assert.ok(e.drag.translateSelection);e.svg.fire('pointermove',event(move,265,265));e.svg.fire('pointerup',event(move,265,265,{buttons:0}));
const rotate=attr('data-group-rotate')[0],rx=+rotate.getAttribute('cx'),ry=+rotate.getAttribute('cy');
e.svg.fire('pointerdown',event(rotate,rx,ry));assert.ok(e.drag.rotateSelection);
e.svg.fire('pointermove',event(rotate,rx+30,ry+20));e.svg.fire('pointerup',event(rotate,rx+30,ry+20,{buttons:0}));
assert.equal(handles().length,4);assert.notEqual(item(e.data,'circle').angle,25);
assert.deepEqual(parse(serialize(e.data)),e.data);
e.selected=['a'];e.render();assert.equal(handles().length,4);drag(2,.7);
assert.ok(itemScale(item(e.data,'a'))<1);
console.log('Four-corner mouse and touch resizing, uniform mixed geometry, single select, Ctrl+A group, refs, style scale, cancellation, undo/redo, move, rotate, and save round-trip passed.');
