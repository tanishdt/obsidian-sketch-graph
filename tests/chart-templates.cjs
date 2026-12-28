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
const { GraphEditor, blank, parse, serialize } = require('../main.js').internals;
Module._load = original;

const data = blank();
data.items.push({type:'point', id:'old', x:2, y:2});
let saved;
const e = new GraphEditor({}, data, (d) => saved = d);
e.onOpen();
e.pixel = (ev) => [ev.clientX, ev.clientY];
e.snap = false;
assert.equal(e.chartMenu.firstChild.textContent, 'Generate Charts');
assert.equal(e.insertChartMenu.trigger.getAttribute('aria-label'), 'Insert Charts');
const select = (menu, value) => { if(menu.items){menu.items[value].fire('click');assert.equal(menu.panel.hidden,true);}else{menu.value=value;menu.fire('change');assert.equal(menu.value,'');} };
for (const [kind, count] of [['bar', 4], ['horizontal', 4], ['histogram', 6]]) {
  select(e.insertChartMenu, kind);
  const items = e.data.items.slice(1);
  assert.equal(items.length, count);
  assert.ok(items.every(i => i.type === 'rectangle' && i.filled && !i.chart));
  assert.equal(new Set(items.map(i => i.id)).size, count);
  assert.deepEqual(e.selected, [items[0].id]);
  assert.equal(e.undoStack.length, 1);
  assert.equal(e.editChartButton.hidden, true);
  assert.deepEqual(parse(serialize(e.data)), e.data);
  if (kind === 'histogram') assert.ok(items.slice(1).every((i,n) => i.a.x === items[n].b.x));
  if (kind === 'bar') assert.ok(items.slice(1).every((i,n) => i.a.x > items[n].b.x));
  if (kind === 'horizontal') assert.ok(items.every(i => i.a.x === 0));
  e.undo(); assert.deepEqual(e.data, data);
  e.redo(); assert.equal(e.data.items.length, count + 1);
  e.undo(); assert.deepEqual(e.data, data);
}

select(e.insertChartMenu, 'bar');
const [bar, neighbor] = e.data.items.slice(1);
const old = structuredClone(bar), other = structuredClone(neighbor);
const group = () => e.svg.children.find(n => n.getAttribute('data-id') === bar.id);
const x = (v) => 48 + v * 62.4, y = (v) => 432 - v * 38.4;
const drag = (target, cx, cy, dx, dy, t) => {
  const event = { target, clientX: cx, clientY: cy, pointerType: 'mouse', buttons: 1, button: 0, pointerId: 1, timeStamp: t };
  e.svg.fire('pointerdown', event);
  e.svg.fire('pointermove', { ...event, clientX: cx + dx, clientY: cy + dy });
  e.svg.fire('pointerup', { ...event, clientX: cx + dx, clientY: cy + dy });
};
const hit = group().children.find(n => n.getAttribute('class') === 'sg-hit');
assert.equal(hit.getAttribute('style'), 'fill:transparent');
drag(hit, x((bar.a.x+bar.b.x)/2), y((bar.a.y+bar.b.y)/2), 20, -20, 1000);
assert.ok(bar.a.x > old.a.x && bar.a.y > old.a.y);
assert.deepEqual(neighbor, other);
const beforeResize = structuredClone(bar);
const handle = group().children.find(n => n.getAttribute('data-handle') === '1');
assert.ok(handle);
drag(handle, x(bar.b.x), y(bar.b.y), 0, -40, 1500);
assert.ok(bar.b.y > beforeResize.b.y);
assert.deepEqual(bar.a, beforeResize.a);
assert.deepEqual(neighbor, other);

select(e.chartMenu, 'scatter');
assert.equal(e.chartForm.panel.hidden, false);
e.chartForm.panel.fire('submit');
const generated = e.chosen()[0];
assert.equal(generated.type, 'chart');
assert.equal(generated.chart.kind, 'scatter');
assert.equal(e.editChartButton.hidden, false);
e.editChartButton.fire('click');
e.chartForm.raw.value = '1,2\n2,4\n3,6';
e.chartForm.panel.fire('submit');
assert.equal(generated.chart.raw, '1,2\n2,4\n3,6');
const presets = ['normal', 'skewLeft', 'skewRight', 'highKurtosis', 'lowKurtosis'];
const children = (n) => n.children.flatMap((child) => [child, ...children(child)]);
for (const kind of presets) {
  const before = structuredClone(e.data);
  select(e.insertChartMenu, kind);
  const shape = e.chosen()[0];
  assert.equal(shape.type, 'distribution');
  assert.equal(shape.preset, kind);
  assert.equal(e.editChartButton.hidden, true);
  const shapeGroup = () => e.svg.children.find(n => n.getAttribute('data-id') === shape.id);
  const path = () => shapeGroup().children.find(n => n.getAttribute('data-distribution') === kind);
  assert.match(path().getAttribute('d'), /^M[\d.]+,[\d.]+ L/);
  const beforeDrag = structuredClone(shape);
  if (kind === 'normal') {
    const hit = shapeGroup().children.find(n => n.getAttribute('class') === 'sg-hit');
    drag(hit, x(5), y(5), 21, -19, 3000);
    assert(shape.a.x > beforeDrag.a.x && shape.a.y > beforeDrag.a.y);
    const oldPath = path().getAttribute('d');
    const handle = shapeGroup().children.find(n => n.getAttribute('data-handle') === '1');
    drag(handle, x(shape.b.x), y(shape.b.y), -30, -25, 3500);
    assert.notEqual(path().getAttribute('d'), oldPath);
    e.undo(); e.undo();
  }
  e.undo();
  assert.deepEqual(e.data, before);

  select(e.chartMenu, kind);
  const fields = e.chartForm;
  assert.equal(fields.mean.value, '0');
  assert.equal(fields.spread.value, '1');
  assert.equal(fields.raw.parentElement.hidden, true);
  assert.equal(fields.mean.parentElement.hidden, false);
  fields.spread.value = '0';
  fields.panel.fire('input');
  assert.equal(fields.apply.disabled, true);
  fields.mean.value = '10';
  fields.spread.value = '2';
  fields.panel.fire('input');
  assert.equal(fields.apply.disabled, false);
  const plotted = children(fields.preview).find(n => n.getAttribute('data-distribution') === kind);
  assert(plotted);
  const previewLabels = children(fields.preview).filter(n=>n.tagName==='TEXT').map(n=>n.textContent);
  for (const tick of ['2', '6', '10', '14', '18']) assert(previewLabels.includes(tick), tick);
  fields.panel.fire('submit');
  const tile = e.chosen()[0];
  assert.equal(tile.type, 'chart');
  assert.equal(tile.chart.kind, kind);
  assert.equal(tile.chart.mean, '10');
  assert.equal(tile.chart.spread, '2');
  e.editChartButton.fire('click');
  assert.equal(fields.mean.value, '10');
  fields.spread.value = '3';
  fields.panel.fire('submit');
  assert.equal(tile.chart.spread, '3');
  assert.deepEqual(parse(serialize(e.data)), e.data);
}
e.onClose();
assert.deepEqual(saved, parse(serialize(e.data)));
console.log('Both toolbar paths, native shape drag and resize, undo/redo, data chart editing and save passed.');
