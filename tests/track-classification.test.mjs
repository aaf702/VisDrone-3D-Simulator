import test from 'node:test';
import assert from 'node:assert/strict';
import { createTrackClassState, updateTrackClassState } from '../js/trackClassification.mjs';

function observe(state, classId, name, confidence, at) {
  return updateTrackClassState(state, { class_id: classId, name, conf: confidence }, at);
}

test('occasional Car/Van/Truck flips do not change a stable Van label', () => {
  const state = createTrackClassState(4, 'Van', 0.82, 0);
  const sequence = [
    [3, 'Car'], [4, 'Van'], [5, 'Truck'], [3, 'Car'],
    [4, 'Van'], [5, 'Truck'], [3, 'Car'], [4, 'Van']
  ];

  sequence.forEach(([id, name], index) => {
    observe(state, id, name, 0.75, (index + 1) * 100);
  });

  assert.equal(state.classId, 4);
  assert.equal(state.className, 'Van');
});

test('a sustained, high-confidence alternative eventually corrects the label', () => {
  const state = createTrackClassState(3, 'Car', 0.8, 0);
  for (let index = 1; index <= 3; index += 1) {
    observe(state, 4, 'Van', 0.9, index * 100);
    assert.equal(state.classId, 3, 'one or two frames must not flip the label');
  }

  const result = observe(state, 4, 'Van', 0.9, 400);
  assert.equal(result.classId, 4);
  assert.equal(result.className, 'Van');
});

test('the stable class can later be corrected in the opposite direction', () => {
  const state = createTrackClassState(4, 'Van', 0.8, 0);
  for (let index = 1; index <= 4; index += 1) {
    observe(state, 3, 'Car', 0.92, index * 100);
  }

  assert.equal(state.classId, 3);
  assert.equal(state.className, 'Car');
});

test('non-vehicle classes continue to follow the detector immediately', () => {
  const state = createTrackClassState(4, 'Van', 0.8, 0);
  const result = observe(state, 0, 'Pedestrian', 0.9, 100);
  assert.equal(result.classId, 0);
  assert.equal(result.className, 'Pedestrian');
});
