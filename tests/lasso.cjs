'use strict';
const assert = require('node:assert/strict');
const Module = require('node:module');
const original = Module._load;
Module._load = (name,...args) => name === 'obsidian' ? {Plugin:class{},Modal:class{},Scope:class{}} : original(name,...args);
const {GraphEditor,blank,outlineContains,selectionOutline} = require('../main.js').internals;
Module._load = original;
const e = new GraphEditor({},blank(),()=>{throw new Error('Selection must not write a note');});
e.data.items = ['inside','other','outside'].map(id=>({id,type:'text',x:0,y:0,label:id}));
e.render = ()=>{};
e.pixel = ev=>[ev.clientX,ev.clientY];
e.stage = {focus(){}};
const mk = () => ({attrs:{},setAttribute(k,v){this.attrs[k]=v},remove(){this.removed=true}});
const boxes = [[19,18],[58,52],[110,25]];
let captured;
e.svg = {
  ownerDocument:{createElementNS:mk},
  appendChild(x){this.overlay=x;},
  querySelectorAll:()=>e.data.items.map((it,i)=>({getAttribute:()=>it.id,
     getBBox:()=>({x:boxes[i][0],y:boxes[i][1],width:2,height:4})})),
  setPointerCapture(p){captured=p},
  hasPointerCapture(p){return captured===p},
  releasePointerCapture(p){if(captured===p) captured=null;}
};
const target={closest:()=>null,hasAttribute:()=>false};
const ev=(x,y,overrides={})=>({target,clientX:x,clientY:y,timeStamp:5,button:0,buttons:1,pointerType:'mouse',pointerId:4,preventDefault(){},...overrides});
const start=JSON.stringify(e.data);
e.down(ev(0,0));e.move(ev(41,40,{pointerId:7}));assert(!e.svg.overlay);
e.move(ev(40,40));
assert.equal(captured,4);assert.equal(e.svg.overlay.attrs.points,'0,0 40,0 40,40 0,40');
e.up(ev(40,40));
assert.deepEqual(e.selected,['inside']);assert(e.svg.overlay.removed);assert.equal(captured,null);
e.down(ev(43,44,{shiftKey:true}));e.move(ev(77,74));e.up(ev(77,74));
assert.deepEqual(e.selected,['inside','other']);
e.down(ev(0,0));e.move(ev(90,90));e.escape();
assert.deepEqual(e.selected,['inside','other']);assert.equal(e.lasso,null);
e.down(ev(7,7));e.up(ev(7,7));assert.deepEqual(e.selected,[]);
e.down(ev(1,1));for (const [x,y] of [[45,1],[45,28],[32,28],[32,41],[1,41],[1,1]]) e.move(ev(x,y));
e.up(ev(1,1));assert.deepEqual(e.selected,['inside']);
assert.equal(e.undoStack.length,0);assert.equal(JSON.stringify(e.data),start);
assert(outlineContains(selectionOutline([[30,30],[0,0]]),10,10));
assert(!outlineContains(selectionOutline([[0,0],[0,30],[30,30],[0,0]]),25,5));
console.log('Box, freehand lasso, additive selection, pointer isolation, Escape, and non-destructive selection passed.');
