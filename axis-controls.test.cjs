'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm');
class Notice { constructor(message) { this.message = message; } }
const sandbox = { module: { exports: {} }, require: () => ({ Plugin: class {}, Modal: class {}, Notice }) };
vm.runInNewContext(fs.readFileSync(__dirname+'/main.js','utf8') + '\nmodule.exports = {axisTicks,draw,blank,parse,serialize,GraphEditor};', sandbox);
const { axisTicks, draw, blank, parse, serialize, GraphEditor } = sandbox.module.exports;
const ticks = (...a) => Array.from(axisTicks(...a));
const svg = () => {
  const doc = {createElementNS: (_,tag) => ({tag,children:[],attrs:{},ownerDocument:doc,setAttribute(k,v){this.attrs[k]=String(v)},appendChild(n){this.children.push(n)},removeChild(n){this.children.splice(this.children.indexOf(n),1)},get firstChild(){return this.children[0]}})};
  return doc.createElementNS('svg','svg');
};
const numbers = (s) => s.children.filter(n=>n.attrs.class==='sg-num');
test('finite bounds, fractional ticks, and capped extremes', () => {
  assert.deepEqual(ticks(-3,3,1.5), [-3,-1.5,0,1.5,3]);
  assert.deepEqual(ticks(0, 0.3, 0.1), [0,0.1,0.2,0.3]);
  assert.deepEqual(ticks(0, 3e-8, 1e-8), [0,1e-8,2e-8,3e-8]);
  assert.deepEqual(ticks(-Infinity,Infinity,1), []);
  assert.ok(ticks(0,1000,1).length <= 101);
});
test('separate steps and independently rendered infinity labels', () => {
  const d=blank(), s=svg();
  Object.assign(d.view,{xmin:-4,xmax:4,ymin:0,ymax:1,xTickStep:2,yTickStep:0.25,xNegInfinity:true,xPosInfinity:true,showZero:true,grid:false});
  draw(s,d);
  const x=numbers(s).filter(n=>n.attrs['text-anchor']==='middle').map(n=>n.textContent);
  const y=numbers(s).filter(n=>n.attrs['text-anchor']==='end').map(n=>n.textContent);
  assert.deepEqual(x,[-2,0,2,'−∞','+∞']);
  assert.deepEqual(y,[0.25,0.5,0.75,1]);
  assert.equal(s.children.some(n=>Object.values(n.attrs).some(v=>/NaN|Infinity/.test(v))),false);
  d.view.xNegInfinity=false;draw(s,d);
  assert.equal(numbers(s).some(n=>n.textContent==='−∞'),false);
  d.view.axes=false;draw(s,d);assert.equal(numbers(s).length,0);
});
test('saved and legacy settings render as expected', () => {
  const d=blank(), s=svg();
  Object.assign(d.view,{xmin:0,xmax:6,ymin:0,ymax:1,step:1,xPosInfinity:true,showZero:true,yTickStep:0.2});
  const loaded=parse(serialize(d));draw(s,loaded);
  assert.ok(numbers(s).some(n=>n.textContent==='＋∞'||n.textContent==='+∞'));
  assert.ok(numbers(s).some(n=>n.textContent===0));
  draw(s,blank());
  assert.equal(numbers(s).length,20);
});
test('modal accepts, clears, and rejects invalid input', () => {
  const vm={data:blank(),fields:{xTickStep:{value:'2'},xmax:{value:'Infinity'}},checkpoint(){},render(){}};
  const set=GraphEditor.prototype.setView;
  set.call(vm,'xTickStep',2);assert.equal(vm.data.view.xTickStep,2);
  vm.fields.xTickStep.value='0.001';assert.ok(set.call(vm,'xTickStep',0.001) instanceof Notice);
  assert.equal(vm.data.view.xTickStep,2);
  vm.fields.xTickStep.value='';set.call(vm,'xTickStep',NaN);assert.equal(vm.data.view.xTickStep,undefined);
  assert.ok(set.call(vm,'xmax',Infinity) instanceof Notice);
  assert.equal(vm.data.view.xmax,10);
});
