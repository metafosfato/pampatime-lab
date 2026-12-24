import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findConflicts, ScheduleStore, DomainError } from '../src/server/store.js';
import { exampleOperations, seedLessons } from '../src/server/seed.js';
import type { Lesson, Operation } from '../src/shared.js';
import { layoutDay } from '../src/client/layout.js';

const sample = seedLessons[0];
const errorCode = (code: string) => (error: unknown) => error instanceof DomainError && error.code === code;

test('parallel lessons use separate calendar lanes while later lessons regain full width', () => {
  const parallel: Lesson = { ...sample, id: 'parallel', start: sample.start + 20, end: sample.end + 20 };
  const later: Lesson = { ...sample, id: 'later', start: parallel.end, end: parallel.end + 60 };
  const result = layoutDay([later, parallel, sample]);
  assert.deepEqual(result.map(item => ({ id: item.lesson.id, lane: item.lane, lanes: item.lanes })), [
    { id: sample.id, lane: 0, lanes: 2 }, { id: parallel.id, lane: 1, lanes: 2 }, { id: later.id, lane: 0, lanes: 1 },
  ]);
});

test('conflict detection distinguishes room, teacher and group; adjacent slots are permitted', () => {
  const overlapping: Lesson = { ...sample, id: 'candidate', title: 'Outra aula' };
  assert.deepEqual(findConflicts(overlapping, [sample]).map(conflict => conflict.kind), ['room', 'teacher', 'group']);
  assert.equal(findConflicts({ ...overlapping, start: sample.end, end: sample.end + 60 }, [sample]).length, 0);
  assert.equal(findConflicts({ ...overlapping, day: 1 }, [sample]).length, 0);
});

test('staging and finishing never write to the official schedule, even with a conflicting proposal', () => {
  const store = new ScheduleStore();
  try {
    const session = store.open('Planejamento');
    const a = store.stage(session.id, '1', exampleOperations[0]);
    assert.equal(a.proposals[0].conflicts[0].kind, 'room');
    const b = store.stage(session.id, '2', exampleOperations[1]);
    const ready = store.finish(session.id);
    assert.equal(ready.state, 'READY');
    assert.equal(b.revision, 2);
    assert.equal(store.workspace().version, 1);
    assert.deepEqual(store.workspace().lessons.map(lesson => lesson.id).sort(), seedLessons.map(lesson => lesson.id).sort());
  } finally { store.close(); }
});

test('request idempotency preserves one proposal and refuses a changed operation for the same key', () => {
  const store = new ScheduleStore();
  try {
    const session = store.open('Planejamento');
    const first = store.stage(session.id, 'request', exampleOperations[1]);
    const repeated = store.stage(session.id, 'request', exampleOperations[1]);
    assert.equal(first.revision, repeated.revision);
    assert.equal(repeated.proposals.length, 1);
    assert.throws(() => store.stage(session.id, 'request', exampleOperations[2]), errorCode('IDEMPOTENCY_CONFLICT'));
  } finally { store.close(); }
});

test('invalid interval, unknown catalog and duplicate target are rejected before staging', () => {
  const store = new ScheduleStore();
  try {
    const session = store.open('Planejamento');
    assert.throws(() => store.stage(session.id, 'x', { kind: 'create', lesson: { ...sample, end: sample.start } }), errorCode('INVALID_INTERVAL'));
    assert.throws(() => store.stage(session.id, 'x', { kind: 'create', lesson: { ...sample, teacherId: 'unknown' } }), errorCode('INVALID_CATALOG'));
    store.stage(session.id, 'x', exampleOperations[2]);
    assert.throws(() => store.stage(session.id, 'y', exampleOperations[2]), errorCode('DUPLICATE_TARGET'));
    assert.equal(store.review(session.id).proposals.length, 1);
  } finally { store.close(); }
});

test('approval applies the selected valid proposals atomically and is idempotent', () => {
  const store = new ScheduleStore();
  try {
    const session = store.open('Planejamento');
    exampleOperations.forEach((operation, index) => store.stage(session.id, String(index), operation));
    const ready = store.finish(session.id);
    const [blocked, accepted, moved] = ready.proposals;
    assert.throws(() => store.merge(ready.id, ready.revision, [blocked.id, accepted.id]), errorCode('SCHEDULE_CONFLICT'));
    assert.equal(store.workspace().version, 1);
    assert.equal(store.workspace().lessons.length, seedLessons.length);
    const result = store.merge(ready.id, ready.revision, [accepted.id, moved.id]);
    assert.equal(result.state, 'MERGED');
    assert.deepEqual(result.proposals.map(proposal => proposal.status), ['REJECTED', 'APPROVED', 'APPROVED']);
    const workspace = store.workspace();
    assert.equal(workspace.version, 2);
    assert.equal(workspace.lessons.length, seedLessons.length + 1);
    assert.equal(workspace.lessons.find(lesson => lesson.id === moved.after.id)?.day, moved.after.day);
    assert.equal(workspace.audit.filter(entry => entry.action === 'session.merged').length, 1);
    assert.equal(store.merge(ready.id, ready.revision, [accepted.id, moved.id]).state, 'MERGED');
    assert.equal(store.workspace().version, 2);
  } finally { store.close(); }
});

test('two proposals which independently fit cannot be approved together if they conflict with each other', () => {
  const store = new ScheduleStore();
  try {
    const session = store.open('Planejamento');
    const valid = exampleOperations[1] as Extract<Operation, { kind: 'create' }>;
    store.stage(session.id, 'a', valid);
    store.stage(session.id, 'b', { kind: 'create', lesson: { ...valid.lesson, title: 'Outro projeto' } });
    const ready = store.finish(session.id);
    assert.ok(ready.proposals.every(proposal => proposal.conflicts.length === 0));
    assert.throws(() => store.merge(ready.id, ready.revision, ready.proposals.map(proposal => proposal.id)), errorCode('SCHEDULE_CONFLICT'));
    assert.equal(store.workspace().version, 1);
    assert.equal(store.review(session.id).state, 'READY');
  } finally { store.close(); }
});

test('a stale session cannot overwrite a changed official schedule and can be discarded', () => {
  const store = new ScheduleStore();
  try {
    const first = store.open('Primeira');
    const second = store.open('Segunda');
    store.stage(first.id, '1', exampleOperations[1]);
    store.stage(second.id, '2', exampleOperations[2]);
    const a = store.finish(first.id); const b = store.finish(second.id);
    store.merge(a.id, a.revision, [a.proposals[0].id]);
    assert.equal(store.review(b.id).stale, true);
    assert.throws(() => store.merge(b.id, b.revision, [b.proposals[0].id]), errorCode('STALE_SESSION'));
    assert.equal(store.discard(b.id, b.revision).state, 'DISCARDED');
    assert.equal(store.workspace().version, 2);
  } finally { store.close(); }
});

test('a reopened SQLite file retains the official version and audit trail without reseeding', () => {
  const directory = mkdtempSync(join(tmpdir(), 'pampa-lab-test-'));
  const filename = join(directory, 'schedule.sqlite');
  let store = new ScheduleStore(filename);
  try {
    const session = store.open('Persistência');
    store.stage(session.id, '1', exampleOperations[1]);
    const ready = store.finish(session.id);
    store.merge(ready.id, ready.revision, [ready.proposals[0].id]);
    store.close();
    store = new ScheduleStore(filename);
    assert.equal(store.workspace().version, 2);
    assert.equal(store.workspace().lessons.length, seedLessons.length + 1);
    assert.equal(store.workspace().audit.filter(entry => entry.action === 'session.merged').length, 1);
  } finally { store.close(); unlinkSync(filename); rmdirSync(directory); }
});
