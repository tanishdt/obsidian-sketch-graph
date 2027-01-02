'use strict';
const assert = require('node:assert/strict');
const Module = require('node:module');
const original = Module._load;
// Native Modal exposes a getter-only doc property. Use the actual renderBlock/Edit graph
// entry point, not only a direct GraphEditor.onOpen() call.
class FakeNode {
  constructor(tag, doc) {this.tagName=tag.toUpperCase();this.ownerDocument=doc;this.children=[];this.attrs={};this.events={};this.value='';this.style={};this.classList={add(){},remove(){},toggle(){}};}
  addEventListener(k,f){this.events[k]=f;}
  fire(k,e={}){this.events[k]({preventDefault(){},stopPropagation(){},...e});}
  appendChild(n){n.parentElement=this;this.children.push(n);return n;}
  append(...nodes){nodes.forEach(n=>this.appendChild(n));}
  removeChild(n){this.children.splice(this.children.indexOf(n),1);}
  get firstChild(){return this.children[0];}
  get firstElementChild(){return this.firstChild;}
  set textContent(t){this.text=String(t);this.children=[];}
  get textContent(){return this.text;}
  setAttribute(k,v){this.attrs[k]=String(v);}
  getAttribute(k){return this.attrs[k]??null;}
  hasAttribute(k){return Object.hasOwn(this.attrs,k);}
  focus(){}
}
let failNext=false;
const doc={createElement(tag){if(failNext&&tag==='select'){failNext=false;throw Error('fixture initialization failure');}return new FakeNode(tag,doc);},createElementNS(_,tag){return new FakeNode(tag,doc);},addEventListener(){},removeEventListener(){}};
let latest;
class Modal {
  constructor(){this.modalEl=new FakeNode('div',doc);this.contentEl=this.modalEl.appendChild(new FakeNode('div',doc));latest=this;}
  get doc(){return this.contentEl.ownerDocument;}
  open(){this.onOpen();}
  close(){this.onClose();}
}
Module._load=(name,...args)=>name==='obsidian'?{Plugin:class{},Modal,Notice:class{},Scope:class{register(){}}}:original(name,...args);
const Plugin=require(process.env.SKETCHGRAPH_TEST_MAIN||'../main.js');
Module._load=original;
const {blank,serialize,parse}=Plugin.internals;
const p=new Plugin();p.app={};const saved=[];p.save=(data,path,line)=>saved.push({data:parse(serialize(data)),path,line});
const data=blank();data.id='legacy';data.items=[{id:'a',type:'point',x:2,y:2,label:'Existing point'},{id:'b',type:'line',a:{ref:'a'},b:{x:6,y:7},color:'blue'},{id:'c',type:'rectangle',a:{x:1,y:1},b:{x:3,y:4},filled:true}];
const originalBlock=serialize(data);
const host=new FakeNode('div',doc);p.renderBlock(originalBlock,host,{sourcePath:'Synthetic note.md',getSectionInfo:()=>({lineStart:4})});
const all=(n)=>[n,...n.children.flatMap(all)];
const edit=all(host).find(n=>n.className==='sg-editbtn');
assert.ok(edit);edit.fire('click');
assert.ok(latest.graphReady,'edit modal must fully initialize with native read-only doc getter');
assert.ok(latest.svg);assert.ok(all(latest.contentEl).some(n=>n.textContent==='Save'));
assert.deepEqual(latest.data,data);latest.close();assert.equal(saved.length,0,'unchanged modal must not write note');
edit.fire('click');latest.insertChart('regHomoscedastic');assert.ok(latest.data.items.length>data.items.length);
const save=all(latest.contentEl).find(n=>n.textContent==='Save');save.fire('click');assert.equal(saved.length,1);
assert.equal(saved[0].path,'Synthetic note.md');assert.equal(saved[0].line,4);
assert.deepEqual(saved[0].data.items.slice(0,data.items.length),data.items);
edit.fire('click');assert.deepEqual(latest.data,saved[0].data);latest.close();assert.equal(saved.length,1);
// Three-level navigation through the actual rendered toolbar, including keyboard and touch.
edit.fire('click');const menu=latest.insertChartMenu;
const oldGraph=structuredClone(latest.data);menu.trigger.fire('click');
const derButton=all(menu.panel).find(n=>n.textContent==='Derivatives ›');
assert.ok(derButton);derButton.fire('click');
const category=all(menu.panel).find(n=>n.textContent==='Options ▾');
const futures=all(menu.panel).find(n=>n.textContent==='Futures ▾');
assert.ok(category&&futures);category.fire('keydown',{key:'ArrowRight'});
assert.equal(category.getAttribute('aria-expanded'),'true');
futures.fire('pointerup',{pointerType:'touch'});assert.equal(futures.getAttribute('aria-expanded'),'true');assert.equal(category.getAttribute('aria-expanded'),'false');
category.fire('click');menu.items.dCallLong.fire('click');
assert.equal(menu.panel.hidden,true);assert.ok(latest.data.items.length>oldGraph.items.length);
assert.equal(latest.selected.length,latest.data.items.length-oldGraph.items.length);
assert.deepEqual(latest.data.items.slice(0,oldGraph.items.length),oldGraph.items);
latest.undo();assert.deepEqual(latest.data,oldGraph);
latest.redo();const derivativeGraph=structuredClone(latest.data);
all(latest.contentEl).find(n=>n.textContent==='Save').fire('click');assert.equal(saved.length,2);
edit.fire('click');assert.deepEqual(latest.data,derivativeGraph);latest.close();
failNext=true;const originalError=console.error;console.error=()=>{};
try{edit.fire('click');}finally{console.error=originalError;}
assert.equal(latest.graphReady,false);assert.ok(all(latest.contentEl).some(n=>n.textContent?.includes('original graph has not been changed')));
all(latest.contentEl).find(n=>n.textContent==='Close').fire('click');assert.equal(saved.length,2);
console.log('Actual Edit graph → modal → Save/reopen, unchanged close, legacy graph preservation, and initialization failure no-save guard passed with getter-only Modal.doc.');
