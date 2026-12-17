import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RegisterEntry, RegisterExit } from '../src/application/access.js';
import { MemberDisabled, EligibilityUnavailable } from '../src/domain/visit.js';
import { SpringMemberGateway } from '../src/adapters/out/graphql/member.gateway.js';
import type { VisitRepository } from '../src/application/ports.js';
import { operatorReference } from '../src/adapters/in/rest/operator-reference.js';
const context = { reference: 'fixture', accessToken: 'fixture-token' };
test('miembro deshabilitado: no se llama la persistencia', async () => {
  let called = false;
  const repository = { open: async () => { called = true; } } as unknown as VisitRepository;
  await assert.rejects(new RegisterEntry(repository, { isEnabled: async () => false }).execute('1', context), MemberDisabled);
  assert.equal(called, false);
});
test('fallo de GraphQL: no se llama la persistencia', async () => {
  let called = false;
  const repository = { open: async () => { called = true; } } as unknown as VisitRepository;
  await assert.rejects(new RegisterEntry(repository, { isEnabled: async () => { throw new EligibilityUnavailable(); } }).execute('1', context), EligibilityUnavailable);
  assert.equal(called, false);
});
test('egreso no consulta habilitacion', async () => {
  let called = false;
  const repository: VisitRepository = {
    open: async () => { throw new Error('No debe abrir una visita'); },
    close: async (id, subject) => { called = id === '1' && subject === 'fixture';
      return { id: 'fixture', miembroId: id, entrada: new Date(), salida: new Date(), abierta: false, operadorIngreso: subject, operadorEgreso: subject }; }
  };
  await new RegisterExit(repository).execute('1', context);
  assert.equal(called, true);
});
test('adaptador GraphQL propaga token y valida respuesta estrictamente', async () => {
  const request: typeof fetch = async (_url, init) => {
    assert.equal((init?.headers as Record<string,string>)['Authorization'], 'Bearer fixture-token');
    return new Response(JSON.stringify({ data: { miembro: { id: '1', habilitado: true } } }));
  };
  assert.equal(await new SpringMemberGateway('http://fixture/graphql', request).isEnabled('1', context.accessToken), true);
});
test('HTTP, errores GraphQL, datos incompletos y transporte fallan cerrados', async () => {
  for (const response of [new Response('', { status: 503 }),
    new Response(JSON.stringify({ errors: [{ message: 'fixture' }], data: { miembro: { id: '1', habilitado: true } } })),
    new Response(JSON.stringify({ errors: {}, data: { miembro: { id: '1', habilitado: true } } })),
    new Response(JSON.stringify({ data: { miembro: { id: '1' } } })),
    new Response(JSON.stringify({ data: { miembro: { id: '2', habilitado: true } } }))]) {
    await assert.rejects(new SpringMemberGateway('http://fixture/graphql', async () => response).isEnabled('1', context.accessToken), EligibilityUnavailable);
  }
  await assert.rejects(new SpringMemberGateway('http://fixture/graphql', async () => { throw new Error(); }).isEnabled('1', context.accessToken), EligibilityUnavailable);
});

test('referencia de operador: sub o sid firmado; sin ambos se rechaza', () => {
  assert.equal(operatorReference({ sub: 'cuenta', sid: 'sesion' }), 'cuenta');
  assert.equal(operatorReference({ sid: 'fixture-session' }), 'sesion:fixture-session');
  assert.equal(operatorReference({}), undefined);
});

import { CryptoQrTokens } from '../src/adapters/out/crypto/qr.tokens.js';
import { IssueMemberQr, RegisterQrEntry, RegisterQrExit } from '../src/application/qr.js';
import { UnknownQr } from '../src/domain/visit.js';
import type { MemberQrRepository } from '../src/application/ports.js';
test('QR aleatorio de 256 bits: formato y digest, sin datos del miembro', () => {
  const codec = new CryptoQrTokens();
  const first = codec.generate(), second = codec.generate();
  assert(/^[A-Za-z0-9_-]{43}$/.test(first.code));
  assert(/^[a-f0-9]{64}$/.test(first.hash));
  assert(first.code !== second.code);
  assert(first.hash === codec.hash(first.code));
});
test('emision guarda solo hash y permite miembros existentes deshabilitados', async () => {
  const codec = new CryptoQrTokens(); let stored = '';
  const repo: MemberQrRepository = { resolve: async () => null, replace: async (id, hash, actor) => {
    assert.equal(id, '77'); assert.equal(actor, context.reference); stored = hash;
  } };
  const result = await new IssueMemberQr(repo, codec, { isEnabled: async () => false }).execute('77', context);
  assert(stored === codec.hash(result.qrCode));
  assert(stored !== result.qrCode);
});
test('emision con GraphQL fallido no reemplaza el QR anterior', async () => {
  let changed = false;
  const repo: MemberQrRepository = { resolve: async () => '77', replace: async () => { changed = true; } };
  await assert.rejects(new IssueMemberQr(repo, new CryptoQrTokens(), {
    isEnabled: async () => { throw new EligibilityUnavailable(); }
  }).execute('77', context), EligibilityUnavailable);
  assert.equal(changed, false);
});
test('QR desconocido no consulta habilitacion ni abre/cierra visitas', async () => {
  const repo: MemberQrRepository = { resolve: async () => null, replace: async () => {} };
  let consulted = false, changed = false;
  const visits = { open: async () => { changed = true; return {} as never; }, close: async () => { changed = true; return {} as never; } };
  const codec = new CryptoQrTokens();
  const entry = new RegisterEntry(visits, { isEnabled: async () => { consulted = true; return true; } });
  await assert.rejects(new RegisterQrEntry(repo, codec, entry).execute('opaque-fixture', context), UnknownQr);
  await assert.rejects(new RegisterQrExit(repo, codec, new RegisterExit(visits)).execute('opaque-fixture', context), UnknownQr);
  assert.equal(consulted, false); assert.equal(changed, false);
});
test('el miembro del QR se resuelve en el servidor para ambos casos de uso', async () => {
  const codec = new CryptoQrTokens();
  const repo: MemberQrRepository = { resolve: async hash => { assert(hash === codec.hash('opaque-fixture')); return '77'; }, replace: async () => {} };
  const visits: VisitRepository = {
    open: async id => { assert.equal(id, '77'); return {} as never; },
    close: async id => { assert.equal(id, '77'); return {} as never; }
  };
  await new RegisterQrEntry(repo, codec, new RegisterEntry(visits, { isEnabled: async id => { assert.equal(id, '77'); return true; } })).execute('opaque-fixture', context);
  await new RegisterQrExit(repo, codec, new RegisterExit(visits)).execute('opaque-fixture', context);
});
