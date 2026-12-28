'use strict';
const assert=require('node:assert/strict');
const Module=require('node:module'),orig=Module._load;
Module._load=(name,...args)=>name==='obsidian'?{Plugin:class{},Modal:class{},Notice:class{},Scope:class{}}:orig(name,...args);
const {GraphEditor,blank,parse,serialize,REGRESSION_TEMPLATES,regressionTemplate,ordinaryLeastSquares,selectionSnapshot,freshCopies,parseSelection,rotateSelectionData,selectionBounds,polyline,arrowheadPoints}=require('../main.js').internals;
Module._load=orig;
const near=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol,`${a} != ${b}`);
let count=0;
for(const kind in REGRESSION_TEMPLATES){
  const d=blank();d.view={...d.view,xmin:-9,xmax:4,ymin:-60,ymax:20};
  const items=regressionTemplate(kind,d.view,'blue');
  assert.ok(items.length>=10,kind);
  assert.equal(items.length,new Set(items.map(i=>i.id)).size);
  assert.deepEqual(parse(serialize({...d,items})).items,items);
  for(const i of items){
    assert.ok(['point','text','line','curve','fill'].includes(i.type));
    const pts=i.pts||[i.a,i.b].filter(Boolean)||[];
    for(const p of (i.type==='text'||i.type==='point'?[i]:pts))assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.y),kind);
  }
  if(['regPositive','regNegative','regNone','regStrong','regWeak','regOLS','regHomoscedastic','regHeteroscedastic','regOutlier','regIntervals'].includes(kind)){
    const pts=items.filter(i=>i.type==='point').map(i=>[i.x,i.y]),fit=ordinaryLeastSquares(pts),line=items.find(i=>i.type==='line'&&i.color==='red');
    near(line.a.y,fit.predict(line.a.x));near(line.b.y,fit.predict(line.b.x));
    if(kind==='regPositive')assert.ok(fit.slope>0);
    if(kind==='regNegative')assert.ok(fit.slope<0);
    if(kind==='regNone')assert.ok(fit.r2<.1);
    if(kind==='regStrong')assert.ok(fit.r2>.95);
    if(kind==='regWeak')assert.ok(fit.r2<.6);
    if(kind==='regOLS'){
      const residuals=items.filter(i=>i.type==='line'&&i.color==='green');assert.equal(residuals.length,pts.length);for(const l of residuals){near(l.a.x,l.b.x);near(l.b.y,fit.predict(l.a.x));}
    }
    if(kind==='regIntervals'){
      const [outer,inner]=items.filter(i=>i.type==='fill');assert.ok(outer&&inner);
      for(let i=0;i<19;i++)assert.ok(outer.pts[i].y>inner.pts[i].y);
    }
  }
  count++;
}
const d=blank();d.items=[
  {id:'p1',type:'point',x:2,y:3,label:'a',color:'blue'},
  {id:'p2',type:'point',x:7,y:7,label:'b'},
  {id:'attached',type:'doubleArrow',a:{ref:'p1'},b:{ref:'p2'},color:'red'},
  {id:'curve',type:'doubleCurvedArrow',pts:[{x:1,y:1},{x:2,y:4},{x:4,y:3}]},
  {id:'pen',type:'pen',pts:[[1,1],[2,2],[3,2]]},
  {id:'shape',type:'rectangle',a:{x:1,y:1},b:{x:3,y:4},filled:true,label:'shape'},
  {id:'text',type:'text',x:3,y:4,label:'text'},
  {id:'dist',type:'distribution',preset:'normal',a:{x:2,y:1},b:{x:5,y:4}},
  {id:'chart',type:'chart',a:{x:1,y:1},b:{x:4,y:4},chart:{kind:'scatter',raw:'1,2\n2,4'}},
  {id:'fill',type:'fill',pts:[{x:1,y:1},{x:2,y:2},{x:3,y:1}]},
];
const selected=d.items.filter(i=>i.id!=='p2').map(i=>i.id);
const snap=selectionSnapshot(d,selected);
assert.equal(snap.items.find(i=>i.id==='attached').a.ref,'p1');
assert.equal(snap.items.find(i=>i.id==='attached').b.ref,undefined);
assert.deepEqual(snap.items.find(i=>i.id==='attached').b,{x:7,y:7});
assert.deepEqual(parseSelection(JSON.stringify(snap)),snap);
const copies=freshCopies(snap,d,1);
assert.equal(copies.length,selected.length);
assert.equal(new Set([...d.items,...copies].map(i=>i.id)).size,d.items.length+copies.length);
assert.ok(copies.every(i=>!selected.includes(i.id)));
const copyP=copies.find(i=>i.type==='point'),link=copies.find(i=>i.type==='doubleArrow');
assert.equal(link.a.ref,copyP.id);assert.equal(link.b.ref,undefined);
assert.equal(link.a.x,copyP.x);assert.equal(link.a.y,copyP.y);
assert.deepEqual(copies.find(i=>i.type==='chart').chart,d.items.find(i=>i.type==='chart').chart);
assert.equal(parseSelection('null'),null);assert.equal(parseSelection(JSON.stringify({...snap,items:[{id:'bad',type:'point',x:'oops',y:1}]})),null);
const before=structuredClone(d), b=selectionBounds(d,selected), rot=rotateSelectionData(d,selected,b.c,45);
assert.deepEqual(d,before);assert.deepEqual(rot.items.find(i=>i.id==='p2'),d.items.find(i=>i.id==='p2'));
const rotP=rot.items.find(i=>i.id==='p1'),rotLink=rot.items.find(i=>i.id==='attached');
assert.equal(rotLink.a.ref,'p1');assert.equal(rotLink.b.ref,undefined);near(rotLink.a.x,rotP.x);near(rotLink.a.y,rotP.y);
const shape=rot.items.find(i=>i.id==='shape');assert.equal(shape.angle,45);near(shape.b.x-shape.a.x,2);near(shape.b.y-shape.a.y,3);
assert.equal(rot.items.find(i=>i.id==='text').rot,45);
assert.equal(rot.items.find(i=>i.id==='dist').angle,45);
assert.equal(rot.items.find(i=>i.id==='chart').angle,45);
const seg=polyline(d,d.items.find(i=>i.id==='curve'));
assert.equal(seg.length,41);assert.deepEqual(arrowheadPoints(seg)[0],seg.at(-1));assert.deepEqual(arrowheadPoints([...seg].reverse())[0],seg[0]);
const e=new GraphEditor({},d,()=>{});e.render=()=>{};e.stage={focus(){}};e.selected=selected;
assert.ok(e.copySelection());assert.ok(e.duplicateSelection());assert.equal(e.undoStack.length,1);assert.equal(e.data.items.length,d.items.length+selected.length);
e.undo();assert.deepEqual(e.data,d);
e.selected=selected;assert.ok(e.pasteSnapshot(snap));const first=e.chosen().find(i=>i.type==='point');assert.ok(e.pasteSnapshot(snap));const next=e.chosen().find(i=>i.type==='point');assert.notEqual(first.x,next.x);
e.undo();assert.equal(e.data.items.length,d.items.length+selected.length);
console.log(count+' regression templates, fitted line math, prediction vs mean bands, complete selection clipboard, linked-reference remapping, duplicate/undo, and rotation passed.');
