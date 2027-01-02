'use strict';
const assert=require('node:assert/strict'),Module=require('node:module'),orig=Module._load;
Module._load=(n,...a)=>n==='obsidian'?{Plugin:class{},Modal:class{},Scope:class{},Notice:class{}}:orig(n,...a);
const {GraphEditor,blank,parse,serialize,DERIVATIVE_GROUPS,DERIVATIVE_TEMPLATES,derivativeTemplate,derivativeOption,callPayoff,putPayoff,selectionSnapshot,freshCopies}=require('../main.js').internals;
Module._load=orig;
const near=(a,b,tol=1e-6)=>assert.ok(Math.abs(a-b)<tol,`${a} != ${b}`);
assert.equal(Object.keys(DERIVATIVE_GROUPS).length,8);
assert.ok(Object.keys(DERIVATIVE_TEMPLATES).length>=69);
assert.equal(Object.keys(DERIVATIVE_TEMPLATES).length,Object.values(DERIVATIVE_GROUPS).reduce((a,g)=>a+Object.keys(g).length,0));
for (const s of [0,80,90,100,110,120,200]) {
 near(callPayoff(s)-putPayoff(s),s-100);
 const {c,p}=derivativeOption(s);near(c-p,s-100*Math.exp(-.04),2e-5);
 assert.ok(c>=Math.max(s-100*Math.exp(-.04),0)-1e-5);
 assert.ok(p>=Math.max(100*Math.exp(-.04)-s,0)-1e-5);
 near(derivativeOption(s,100,0).c,callPayoff(s));near(derivativeOption(s,100,0).p,putPayoff(s));
}
for (let v of [0,.1,.2,.3,.4,.5]) {
 const a=derivativeOption(100,100,1,v),b=derivativeOption(100,100,1,v+.01);assert.ok(b.c>=a.c&&b.p>=a.p);
}
let count=0;
for (const kind of Object.keys(DERIVATIVE_TEMPLATES)){
 const d=blank();d.view={...d.view,xmin:-9,xmax:4,ymin:-60,ymax:20};
 const items=derivativeTemplate(kind,d.view,'blue');assert.ok(items.length>=7,kind);
 assert.equal(items.length,new Set(items.map(i=>i.id)).size,kind);
 assert.ok(items.some(i=>i.type==='text'&&i.label===DERIVATIVE_TEMPLATES[kind]),kind);
 for(const it of items) {
  const pts=it.type==='pen'?it.pts.map(([x,y])=>({x,y})):it.pts||[it.a,it.b].filter(Boolean);
  for(const p of ['point','text'].includes(it.type)?[it]:pts){
   assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.y),kind);
   assert.ok(p.x>=d.view.xmin-1e-8&&p.x<=d.view.xmax+1e-8&&p.y>=d.view.ymin-1e-8&&p.y<=d.view.ymax+1e-8,kind);
  }
 }
 assert.deepEqual(parse(serialize({...d,items})).items,items);
 const copies=freshCopies(selectionSnapshot({...d,items},items.map(i=>i.id)),{...d,items},1);
 assert.equal(copies.length,items.length);
 const e=new GraphEditor({},d,()=>{});e.setTool=()=>{};e.render=()=>{};e.fields={axes:{type:'checkbox',checked:true}};
 e.insertChart(kind);assert.equal(e.selected.length,items.length);assert.equal(e.data.view.axes,false);
 e.undo();assert.deepEqual(e.data,d);e.redo();assert.equal(e.data.items.length,items.length);
 count++;
}
for(const [kind,expected] of [['dCallLong',[-10,-10,90]],['dCallShort',[10,10,-90]],['dPutLong',[90,-10,-10]],['dPutShort',[-90,10,10]]]){
 const items=derivativeTemplate(kind,blank().view,'blue'),segments=items.filter(i=>i.type==='line'&&i.color==='blue'&&i.a.x>=1.6&&i.b.x>=1.6);
 assert.equal(segments.length,2,kind);
 // Verify exact terminal payoff kink, slope sign, flat leg and break-even point.
 const ys=[segments[0].a.y,segments[0].b.y,segments[1].b.y];
 const map=a=>(a-2.3)/5.4*400-200; // all four plots use a symmetric +/- 100 range (not 200).
 const inverse=y=>(y-2.3)/5.4*200-100;
 ys.forEach((y,n)=>near(inverse(y),expected[n]));
 const marker=items.find(i=>i.type==='point'&&i.color==='green');
 near(inverse(marker.y),0);near((marker.x-1.6)/7.7*200,kind.startsWith('dCall')?110:90);
}
const existing=blank();existing.items=[{id:'legacy',type:'point',x:5,y:5}];
const editor=new GraphEditor({},existing,()=>{});editor.render=()=>{};editor.setTool=()=>{};editor.insertChart('dCallLong');
assert.deepEqual(editor.data.view,existing.view);assert.deepEqual(editor.data.items[0],existing.items[0]);editor.undo();assert.deepEqual(editor.data,existing);
console.log(count+' native editable derivative templates; options payoffs/break-even, option bounds/parity, all insert/undo/redo/clipboard/roundtrip and legacy graph preservation passed.');
