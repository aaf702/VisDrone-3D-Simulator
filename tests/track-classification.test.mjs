import test from 'node:test';
import assert from 'node:assert/strict';
import { createTrackClassState, updateTrackClassState } from '../js/trackClassification.mjs';

function observe(state, classId, name, confidence, at) {
  return updateTrackClassState(state, { class_id: classId, name, conf: confidence }, at);
}

test('vehicle label is selected from early consensus and then locked', () => {
  const state = createTrackClassState(4, 'Van', 0.82, 0);
  const sequence = [
    [3, 'Car'], [4, 'Van'], [5, 'Truck'], [3, 'Car'],
    [4, 'Van'], [5, 'Truck'], [4, 'Van'], [4, 'Van'], [4, 'Van']
  ];

  sequence.forEach(([id, name], index) => {
    observe(state, id, name, 0.80, (index + 1) * 150);
  });

  assert.equal(state.classId, 4);
  assert.equal(state.className, 'Van');
  assert.equal(state.locked, true);
});

test('sustained early evidence can correct an initially wrong vehicle label once', () => {
  const state = createTrackClassState(3, 'Car', 0.65, 0);
  let result;
  for (let index = 1; index <= 8; index += 1) {
    result = observe(state, 4, 'Van', 0.92, index * 150);
  }

  assert.equal(result.classId, 4);
  assert.equal(result.className, 'Van');
  assert.equal(result.locked, true);
});

test('a locked vehicle track never flips back on later Car/Van/Truck predictions', () => {
  const state = createTrackClassState(3, 'Car', 0.65, 0);
  for (let index = 1; index <= 8; index += 1) {
    observe(state, 4, 'Van', 0.92, index * 150);
  }
  assert.equal(state.classId, 4);
  assert.equal(state.locked, true);

  const laterPredictions = [
    [5, 'Truck'], [3, 'Car'], [5, 'Truck'], [3, 'Car'],
    [5, 'Truck'], [3, 'Car'], [4, 'Van']
  ];
  laterPredictions.forEach(([id, name], index) => {
    const result = observe(state, id, name, 0.99, 3000 + index * 150);
    assert.equal(result.classId, 4);
    assert.equal(result.className, 'Van');
    assert.equal(result.locked, true);
  });
});

test('non-vehicle classes continue to follow the detector immediately', () => {
  const state = createTrackClassState(4, 'Van', 0.8, 0);
  const result = observe(state, 0, 'Pedestrian', 0.9, 100);
  assert.equal(result.classId, 0);
  assert.equal(result.className, 'Pedestrian');
  assert.equal(result.locked, true);
});
