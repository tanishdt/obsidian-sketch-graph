'use strict';
const assert=require('node:assert/strict'), Module=require('node:module'),original=Module._load;
Module._load=(name,...args)=>name==='obsidian'?{Plugin:class{},Modal:class{},Scope:class{},Notice:class{}}:original(name,...args);
const {GraphEditor,blank,translateSelectionData,rotateSelectionData,selectionBounds}=require(process.env.SKETCHGRAPH_TEST_MAIN||'../main.js').internals;Module._load=original;
const e=new GraphEditor({},blank(),()=>{throw Error('Unexpected save')});
e.data.items=[{id:'a',type:'point',x:2,y:2},{id:'b',type:'point',x:5,y:4},{id:'line',type:'line',a:{ref:'a'},b:{ref:'b'}},{id:'shape',type:'rectangle',a:{x:3,y:2},b:{x:4,y:3},angle:30},{id:'pen',type:'pen',pts:[[1,1],[2,3]]},{id:'text',type:'text',x:4,y:5,label:'Test',rot:12},{id:'external',type:'point',x:8,y:7},{id:'externalLink',type:'line',a:{ref:'b'},b:{ref:'external'}}];
e.selected=e.data.items.filter(i=>i.id!=='external').map(i=>i.id);e.tool='select';e.snap=false;e.stage={focus(){}};e.render=()=>{};e.pixel=(event)=>[event.clientX,event.clientY];
let pointer=null;e.svg={setPointerCapture(p){pointer=p;},hasPointerCapture(p){return pointer===p;},releasePointerCapture(){pointer=null;}};
const gap={hasAttribute:k=>k==='data-group-move',closest:()=>null};
const item={hasAttribute:()=>false,closest:s=>s==='[data-id]'?{getAttribute:()=> 'a'}:null};
const ev=(x,y,o={})=>({target:gap,clientX:x,clientY:y,pointerId:5,pointerType:'mouse',button:0,buttons:1,timeStamp:100,preventDefault(){},...o});
const initial=structuredClone(e.data),selected=[...e.selected];
e.down(ev(220,240));assert.ok(e.drag?.translateSelection,'dragging a gap must start translation, not lasso');
e.move(ev(270,260,{pointerId:6}));assert.deepEqual(e.data,initial,'ignore unrelated pointers');
e.move(ev(250,210));const moved=structuredClone(e.data);assert.notDeepEqual(moved,initial);
const dx=30/(624/10),dy=30/(384/10);
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);
for(const id of ['a','b','text']){const a=moved.items.find(i=>i.id===id),b=initial.items.find(i=>i.id===id);close(a.x-b.x,dx);close(a.y-b.y,dy);}
assert.equal(moved.items.find(i=>i.id==='shape').angle,30);assert.equal(moved.items.find(i=>i.id==='text').rot,12);
assert.equal(moved.items.find(i=>i.id==='line').a.ref,'a');
assert.equal(moved.items.find(i=>i.id==='externalLink').b.ref,undefined);
assert.deepEqual(moved.items.find(i=>i.id==='external'),initial.items.find(i=>i.id==='external'));
e.up(ev(250,210,{buttons:0}));assert.deepEqual(e.selected,selected);assert.equal(e.undoStack.length,1);
e.undo();assert.deepEqual(e.data,initial);e.redo();assert.deepEqual(e.data,moved);e.selected=selected;
// Move from a selected item instead of the gap, then cancel without creating undo.
e.down(ev(220,240,{target:item}));assert.ok(e.drag.translateSelection);e.move(ev(255,265));assert.notDeepEqual(e.data,moved);e.escape();assert.deepEqual(e.data,moved);assert.deepEqual(e.selected,selected);
e.down(ev(220,240));e.up(ev(220,240,{buttons:0}));assert.deepEqual(e.selected,selected);assert.deepEqual(e.data,moved);
// Rotation and subsequent translation are independent: a translation cannot change angle.
const rotated=rotateSelectionData(initial,selected,selectionBounds(initial,selected).c,45);
const translated=translateSelectionData(rotated,selected,1,-1);
assert.equal(translated.items.find(i=>i.id==='shape').angle,rotated.items.find(i=>i.id==='shape').angle);
assert.equal(translated.items.find(i=>i.id==='text').rot,rotated.items.find(i=>i.id==='text').rot);
assert.deepEqual(translateSelectionData(rotated,selected,0,0),rotated);
console.log('Group gap/selected-object move, pointer isolation, move cancel, undo/redo, linked refs, preserve group and independent rotation passed.');
