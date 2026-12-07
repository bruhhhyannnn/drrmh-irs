import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  canonicalCasualtyEdits,
  keptPhotoPaths,
  mergePhotoPaths,
  newPhotoRoom,
} from './report-photo-edits';

test('keep unset keeps every saved photo', () => {
  assert.deepEqual(keptPhotoPaths(['r/a.jpg', 'r/b.jpg'], undefined), ['r/a.jpg', 'r/b.jpg']);
});

test('keep only keeps the place’s own photos, in their saved order', () => {
  assert.deepEqual(keptPhotoPaths(['r/a.jpg', 'r/b.jpg'], ['r/b.jpg', 'other/x.jpg', 'r/a.jpg']), [
    'r/a.jpg',
    'r/b.jpg',
  ]);
  assert.deepEqual(keptPhotoPaths(['r/a.jpg'], []), []);
});

test('room for new photos counts only the kept ones', () => {
  assert.equal(newPhotoRoom(['a', 'b', 'c'], undefined), 0);
  assert.equal(newPhotoRoom(['a', 'b', 'c'], ['a']), 2);
  assert.equal(newPhotoRoom([], undefined), 3);
});

test('merge keeps, adds the uploads and deletes what was taken off', () => {
  assert.deepEqual(mergePhotoPaths(['a', 'b'], ['b'], ['n1']), {
    paths: ['b', 'n1'],
    removed: ['a'],
  });
});

test('uploads past three photos are deleted, not saved', () => {
  assert.deepEqual(mergePhotoPaths(['a', 'b'], undefined, ['n1', 'n2']), {
    paths: ['a', 'b', 'n1'],
    removed: ['n2'],
  });
});

test('a new casualty has nothing saved: its uploads are its photos', () => {
  assert.deepEqual(mergePhotoPaths([], undefined, ['n1']), { paths: ['n1'], removed: [] });
});

const KEPT = '3f1d2c4b-5a6e-4f70-8b91-a2c3d4e5f601';
const GONE = '9e8d7c6b-5a4f-4e3d-8c2b-1a0f9e8d7c02';

test('casualty ids are lower-cased, as Postgres matches them', () => {
  const sent = [{ id: KEPT.toUpperCase(), name: 'A' }, { name: 'B' }];
  assert.deepEqual(canonicalCasualtyEdits(sent, [GONE.toUpperCase()]), {
    casualties: [{ id: KEPT, name: 'A' }, { name: 'B' }],
    removedIds: [GONE],
  });
});

test('a casualty sent twice, or both kept and removed, refuses the edit', () => {
  assert.equal(canonicalCasualtyEdits([{ id: KEPT }, { id: KEPT }], []), null);
  assert.equal(canonicalCasualtyEdits([{ id: KEPT }, { id: KEPT.toUpperCase() }], []), null);
  assert.equal(canonicalCasualtyEdits([{ id: KEPT }], [KEPT]), null);
  assert.equal(canonicalCasualtyEdits([{ id: KEPT.toUpperCase() }], [KEPT]), null);
});

test('new casualties and ids removed twice are not a clash', () => {
  assert.deepEqual(canonicalCasualtyEdits([{ id: KEPT }, {}, {}], [GONE, GONE]), {
    casualties: [{ id: KEPT }, {}, {}],
    removedIds: [GONE, GONE],
  });
});
