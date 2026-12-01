// A height return on its own is insufficient evidence for a tree. Exercise
// placements through the same registered raster reader used by the renderer.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

function rootsFor(region, land, overrides = {}) {
  const side = 4;
  const pixels = new Uint8ClampedArray(side * side * 4);
  for (let i = 0; i < pixels.length; i += 4) pixels.set([22, 255, 160, 255], i);
  const context = {
    window: {aerieCanopyProfile: () => ({landAt: () => land})},
    document: {createElement: () => ({getContext: () => ({
      drawImage() {}, getImageData: () => ({data: pixels})
    })})}
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../game/forest-relief.js'), 'utf8'), context);
  const world = {region, elevation: () => 6, height: () => 300, waterLevel: 0, ...overrides};
  const survey = context.window.makeForestSurvey(world, {width: side, height: side}, [0, 0, 64, 64]);
  const found = [];
  survey.addInBlock(0, 0, 64, 64, () => false, (...tree) => found.push(tree));
  return found;
}

test('inferred crowns start on bare terrain inside a mapped stand', () => {
  const trees = rootsFor('yosemite', 1);
  assert.ok(trees.length > 0);
  for (const [x,y,z,height] of trees) {
    assert.equal(y, 6);
    assert.equal(height, 22);
    assert.ok(x >= 0 && x < 64 && z >= 0 && z < 64);
  }
});

test('rock, ice, water, fields and structures cannot create crowns from spurious height returns', () => {
  for (const cover of [2,3,4,5,6,7,8,9,11]) assert.equal(rootsFor('yosemite', cover).length, 0);
  assert.equal(rootsFor('canyon', 0).length, 0);
  assert.equal(rootsFor('canyon', 8).length, 0);
  assert.equal(rootsFor('alaska', 1, {glacierDistance: () => 1}).length, 0);
  assert.equal(rootsFor('alaska', 1, {channelWater: () => 8}).length, 0);
  assert.equal(rootsFor('surry', 1, {habitat: {wet: () => true}}).length, 0);
});
