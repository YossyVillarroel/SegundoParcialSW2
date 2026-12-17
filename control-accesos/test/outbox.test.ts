import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OutboxRelay, type AccessEvent } from '../src/application/outbox.js';
const event: AccessEvent = { eventId: 'stable-id', tipo: 'IngresoConfirmado', visitaId: 'visit-id', fecha: '2026-11-10T12:00:00.000Z' };
test('no marca enviado antes de confirmacion y bloquea flush simultaneo', async () => {
  let confirm!: () => void;
  let published = 0, marked = 0;
  const relay = new OutboxRelay({ pendingEvents: async () => [event], markSent: async () => { marked++; } },
    { publish: async () => { published++; await new Promise<void>(resolve => { confirm = resolve; }); } });
  const flushing = relay.flush();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(marked, 0);
  await relay.flush();
  assert.equal(published, 1);
  confirm(); await flushing;
  assert.equal(marked, 1);
});
test('fallo del broker conserva pendiente y mismo eventId al recuperar', async () => {
  const ids: string[] = []; let pending = true;
  const relay = new OutboxRelay({ pendingEvents: async () => pending ? [event] : [],
    markSent: async id => { assert.equal(id, event.eventId); pending = false; } },
    { publish: async e => { ids.push(e.eventId); if (ids.length === 1) throw new Error('broker caido'); } });
  await assert.rejects(relay.flush()); assert.equal(pending, true);
  await relay.flush(); assert.equal(pending, false);
  assert.deepEqual(ids, ['stable-id', 'stable-id']);
});
test('confirmado sin marcar en Mongo se reenvia con igual ID', async () => {
  const ids: string[] = []; let fail = true;
  const relay = new OutboxRelay({ pendingEvents: async () => [event], markSent: async () => {
    if (fail) { fail = false; throw new Error('Mongo no disponible'); }
  } }, { publish: async e => { ids.push(e.eventId); } });
  await assert.rejects(relay.flush()); await relay.flush();
  assert.deepEqual(ids, ['stable-id', 'stable-id']);
});
