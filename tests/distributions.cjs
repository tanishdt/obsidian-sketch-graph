'use strict';
const assert = require('node:assert/strict');
const Module = require('node:module');
const original = Module._load;
Module._load = (name, ...args) => name === 'obsidian'
  ? {Plugin: class {}, Modal: class {}} : original(name, ...args);
const { distributionDensity: pdf, distributionSpec: spec } = require('../main.js').internals;
Module._load = original;

const moments = (preset) => {
  const sum = [0, 0, 0, 0, 0];
  const step = .01;
  for (let i = -16000; i <= 16000; i++) {
    const z = i * step;
    const f = pdf(preset, z);
    assert(f >= 0);
    for (let k = 0; k < sum.length; k++) sum[k] += f * z ** k * step;
  }
  return sum;
};
const results = {};
for (const preset of ['normal', 'skewLeft', 'skewRight', 'highKurtosis', 'lowKurtosis']) {
  const [mass, mean, variance, skewness, kurtosis] = moments(preset);
  assert(Math.abs(mass - 1) < 2e-6, preset + ' mass');
  assert(Math.abs(mean) < 2e-6, preset + ' mean');
  assert(Math.abs(variance - 1) < 2e-5, preset + ' variance');
  results[preset] = { skewness, kurtosis };
}
assert(Math.abs(results.normal.kurtosis - 3) < 1e-8);
assert(results.skewLeft.skewness < -.8 && results.skewRight.skewness > .8);
for (const z of [-3, -2, -1, 0, 1, 2, 3]) assert.equal(pdf('skewLeft', z), pdf('skewRight', -z));
assert(results.highKurtosis.kurtosis > 8.8);
assert(Math.abs(results.lowKurtosis.kurtosis - 7/3) < 1e-6);
assert(pdf('highKurtosis', 4) > pdf('normal', 4));
assert.equal(pdf('lowKurtosis', 4), 0);
assert.deepEqual(spec({mean: '-1.3', spread: '2e1'}), {mean:-1.3, spread:20});
for (const [mean, spread] of [['','1'], ['0','0'], ['4','-2'], ['Infinity','1'], ['0x10','2'], ['1e12','1e-12']]) {
  assert.throws(() => spec({mean, spread}));
}
console.log('All five distributions have unit mass and variance; skew and kurtosis verified.');
