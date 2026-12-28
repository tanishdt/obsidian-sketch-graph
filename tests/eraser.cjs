'use strict';
const assert = require('node:assert/strict');
const Module = require('node:module');
const original = Module._load;
Module._load = (name, ...args) => name === 'obsidian' ? { Plugin: class {}, Modal: class {}, Scope: class {} } : original(name, ...args);
const { GraphEditor, blank } = require('../main.js').internals;
Module._load = original;
const d = blank();
d.items = [
  { id: 'anchor', type: 'point', x: 1, y: 2 },
  { id: 'chart', type: 'chart', a: {x: 1, y: 1}, b: {x: 2, y: 2} },
  { id: 'line', type: 'line', a: {ref: 'anchor'}, b: {x: 3, y: 3} },
];
const editor = new GraphEditor({}, d, () => {});
const ids = () => editor.data.items.map(it => it.id);
editor.svg = {contains: () => true};
editor.graphDocument = {
  elementFromPoint(x) {
    const id = x >= 8 && x <= 13 ? 'anchor' : x >= 28 && x <= 33 ? 'chart' : null;
    return id && ids().includes(id) ? { closest: () => ({ getAttribute: () => id }) } : null;
  },
};
editor.render = () => {};
const ev = (x, pointerId = 1) => ({clientX:x, clientY:0, pointerId});
editor.beginErase(ev(0), () => {});
editor.sweepErase(ev(40, 2));
assert.deepEqual(ids(), ['anchor', 'chart', 'line']);
editor.sweepErase(ev(40));
assert.deepEqual(ids(), ['line']);
assert.deepEqual(editor.data.items[0].a, {x:1,y:2});
assert.equal(editor.undoStack.length, 0);
editor.finishErase();
assert.equal(editor.undoStack.length, 1);
editor.undo();
assert.deepEqual(ids(), ['anchor', 'chart', 'line']);
editor.beginErase(ev(10), () => {});
assert.deepEqual(ids(), ['chart', 'line']);
editor.finishErase(true);
assert.deepEqual(ids(), ['anchor', 'chart', 'line']);
assert.equal(editor.redoStack.length, 1);
editor.redo();
assert.deepEqual(ids(), ['line']);
editor.beginErase(ev(0), () => {});
editor.sweepErase(ev(4));
editor.finishErase();
assert.equal(editor.undoStack.length, 1);
console.log('Drag eraser: batch undo, pointer isolation, safe detached points, and cancellation passed.');
