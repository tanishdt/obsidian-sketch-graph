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
const { GraphEditor, blank, parse, serialize, arrowheadPoints, polyline } = require('../main.js').internals;
Module._load = original;

const model = blank();
let saved;
const e = new GraphEditor({}, model, (d) => saved = d);
e.onOpen();
e.pixel = (ev) => [ev.clientX, ev.clientY];
e.snap = false;
const fire = (type, target, x, y, pointerType='mouse', timeStamp=1000) => {
  e.svg.fire(type,{target, clientX:x,clientY:y,button:0,buttons:1,pointerId:1,pointerType,timeStamp});
};
const tap = (x, y, time, pointerType='mouse') => {
  fire('pointerdown',e.svg,x,y,pointerType,time);
  fire('pointerup',e.svg,x,y,pointerType,time+10);
};
assert.equal(e.toolButtons.curvedArrow.textContent, 'Curved Arrow');
assert.equal(e.toolButtons.arrow.textContent, 'Arrow');
e.toolButtons.curvedArrow.fire('click');
tap(135,325,1000);
tap(315,135,1500);
assert.equal(e.data.items.length, 0);
fire('pointermove',e.svg,550,290,'mouse',1800);
assert.ok(e.svg.children.find(n=>n.getAttribute('data-id')==='draft').children.find(n=>n.getAttribute('class')==='sg-arrowhead'));
tap(550,290,2000);
const arrow = e.data.items[0];
assert.equal(arrow.type,'curvedArrow');
assert.equal(arrow.pts.length,3);
assert.equal(e.draft,null);
assert.equal(e.undoStack.length,1);
const stroke = polyline(e.data,arrow);
assert.equal(stroke.length,41);
assert.ok(stroke.some(([,y])=>Math.abs(y-135)<.01));
const [tip, wing1, wing2] = arrowheadPoints(stroke);
assert.ok(Math.abs(tip[0]-550)<.01 && Math.abs(tip[1]-290)<.01);
assert.ok(((wing1[1]+wing2[1])/2)<tip[1], 'head points down the final bend, not up the chord');
assert.deepEqual(arrowheadPoints([[2,3],[9,3],[9,3]])[0],[9,3]);
assert.equal(arrowheadPoints([[2,3],[2,3]]),null);
assert.deepEqual(parse(serialize(e.data)),e.data);

e.undo(); assert.equal(e.data.items.length,0);
e.redo(); assert.equal(e.data.items[0].type,'curvedArrow');
const item = e.data.items[0];
e.setTool('select');
const group = () => e.svg.children.find(n=>n.getAttribute('data-id')===item.id);
fire('pointerdown',group().children.find(n=>n.getAttribute('class')==='sg-hit'),310,140,'mouse',2500);
fire('pointerup',e.svg,310,140,'mouse',2510);
const bend = group().children.find(n=>n.getAttribute('data-handle')==='1');
assert.ok(bend);
const priorBend = item.pts[1].y;
fire('pointerdown',bend,315,135,'mouse',3100);
fire('pointermove',e.svg,325,172,'mouse',3110);
fire('pointerup',e.svg,325,172,'mouse',3120);
assert.ok(item.pts[1].y < priorBend);

e.setTool('curvedArrow');
tap(135,325,3600,'touch');
tap(315,135,4100,'touch');
e.escape(); assert.equal(e.data.items.length,1);
tap(145,335,4600,'touch');
tap(317,143,5100,'touch');
tap(535,290,5600,'touch');
assert.equal(e.data.items[1].type,'curvedArrow');

e.setTool('arrow');
e.rename = () => {}; // Existing straight Arrow asks for a label after drawing.
tap(150,325,6100);
tap(350,283,6600);
assert.equal(e.data.items[2].type,'arrow');
assert.ok(e.data.items[2].a && e.data.items[2].b && !e.data.items[2].pts);
e.onClose(); assert.deepEqual(saved,parse(serialize(e.data)));
console.log('Curved Arrow tool: mouse/touch, live head, direction, bend editing, Undo, save, and straight-arrow compatibility passed.');
