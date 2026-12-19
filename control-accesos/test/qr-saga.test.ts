import { test } from 'node:test';
import assert from 'node:assert/strict';
import { QrSagaOrchestrator, SagaPending, SagaCancelled, SagaConflict, SagaDefinitiveFailure,
  type QrSaga, type QrSagaState, type SagaStore, type QrParticipant, type ParticipantState,
  type AnalyticsSagaParticipant, type AnalyticsParticipantState, type SagaStepLog } from '../src/application/qr-saga.js';
class Store implements SagaStore {
  saga: QrSaga | null = null; hash: string | null = 'old-hash'; activations = 0;
  async get() { return this.saga; }
  async activeHash() { return this.hash; }
  async prepare(id: string, member: string, hash: string, actor: string) {
    return this.saga ??= { _id: id, miembroId: member, oldHash: this.hash, newHash: hash, actor,
      state: 'PREPARED', activeMember: member, createdAt: new Date(), updatedAt: new Date() };
  }
  async move(_id: string, from: QrSagaState[], to: QrSagaState) {
    if (from.includes(this.saga!.state)) {
      this.saga!.state = to;
      if (to === 'CANCELLED') delete this.saga!.newHash;
    }
    return this.saga!;
  }
  async appendStep(_id: string, entry: SagaStepLog) {
    this.saga!.steps = [...(this.saga!.steps ?? []), entry];
  }
  async activate() {
    if (
      this.saga!.state === 'PG_REGISTERED' ||
      this.saga!.state === 'ANALYTICS_RECORDED' ||
      (this.saga!.state === 'PREPARED' && !this.saga!.oldHash)
    ) {
      this.activations++;this.hash = this.saga!.newHash!;
      this.saga!.state = this.saga!.oldHash ? 'ACTIVATED' : 'COMPLETED';
    }
    return this.saga!;
  }
}
class Participant implements QrParticipant {
  saved: ParticipantState | null = null; prepares = 0; cancels = 0; confirms = 0;
  async status() { return this.saved; }
  async prepare(id: string, member: string) { this.prepares++;return this.saved ??= { sagaId: id, miembroId: member, estado: 'PENDING' }; }
  async cancel(id: string, member: string) { this.cancels++;return this.saved = { sagaId: id, miembroId: member, estado: 'CANCELLED' }; }
  async confirm(id: string, member: string) { this.confirms++;return this.saved = { sagaId: id, miembroId: member, estado: 'CONFIRMED' }; }
}
const actor = { reference: 'fixture', accessToken: 'test-only' };
const members = { isEnabled: async () => false };
const secret = 'a'.repeat(64);
function engine(store: Store, participant: QrParticipant, hook?: () => Promise<void>) {
  return new QrSagaOrchestrator(store, participant, members, secret, hook);
}
test('exito y replay: registro PG unico, activacion unica, solo hash en el estado', async () => {
  const s = new Store(), p = new Participant(), e = engine(s, p);
  const result = await e.execute('saga-1', '1', actor);
  assert.equal(result.estado, 'COMPLETED');assert.equal(p.prepares, 1);assert.equal(s.activations, 1);
  const replay = await e.execute('saga-1', '1', actor);
  assert.equal(result.qrCode === replay.qrCode, true);
  assert.equal(JSON.stringify(s.saga).includes(result.qrCode), false);
  assert.equal(p.prepares, 1);assert.equal(s.activations, 1);
});
test('fallo definitivo tras PG compensa y conserva hash anterior', async () => {
  const s = new Store(), p = new Participant();
  await assert.rejects(engine(s,p,async()=>{throw new SagaDefinitiveFailure();}).execute('saga-2','1',actor),SagaCancelled);
  assert.equal(p.saved!.estado,'CANCELLED');assert.equal(s.saga!.state,'CANCELLED');
  assert.equal(s.hash,'old-hash');assert.equal(s.saga!.newHash,undefined);assert.equal(s.activations,0);
});
test('respuesta de prepare perdida: consulta estado y no compensa registro confirmado', async () => {
  const s = new Store(), p = new Participant();
  const prepare = p.prepare.bind(p);
  p.prepare = async (...args) => { await prepare(...args);throw new Error('respuesta perdida'); };
  await engine(s,p).execute('saga-3','1',actor);
  assert.equal(p.prepares,1);assert.equal(p.cancels,0);assert.equal(s.saga!.state,'COMPLETED');
});
test('respuesta y consulta perdidas: queda PREPARED; nuevo orquestador recupera mismo ID', async () => {
  const s = new Store(), p = new Participant();let reads=0;
  const status = p.status.bind(p), prepare=p.prepare.bind(p);
  p.status = async () => { if(++reads>1)throw new Error('sin red');return status(); };
  p.prepare = async (...args)=>{await prepare(...args);throw new Error('respuesta perdida');};
  await assert.rejects(engine(s,p).execute('saga-4','1',actor),SagaPending);
  assert.equal(s.saga!.state,'PREPARED');assert.equal(s.hash,'old-hash');assert.equal(p.cancels,0);
  p.status=status;p.prepare=prepare;
  await engine(s,p).execute('saga-4','1',actor);
  assert.equal(p.prepares,1);assert.equal(s.saga!.state,'COMPLETED');
});
test('fallo al confirmar despues de activar nunca compensa; recupera CONFIRMED', async () => {
  const s = new Store(), p = new Participant();const confirm=p.confirm.bind(p), status=p.status.bind(p);
  p.confirm=async (...args)=>{await confirm(...args);p.status=async()=>{throw new Error('sin red');};throw new Error('respuesta perdida');};
  await assert.rejects(engine(s,p).execute('saga-5','1',actor),SagaPending);
  assert.equal(s.saga!.state,'ACTIVATED');assert.equal(p.cancels,0);
  p.status=status;await engine(s,p).execute('saga-5','1',actor);
  assert.equal(s.saga!.state,'COMPLETED');assert.equal(s.activations,1);assert.equal(p.cancels,0);
});
test('compensacion interrumpida se retoma sin tocar QR vigente', async () => {
  const s=new Store(),p=new Participant();const cancel=p.cancel.bind(p);
  p.cancel=async()=>{throw new Error('sin red');};
  await assert.rejects(engine(s,p,async()=>{throw new SagaDefinitiveFailure();}).execute('saga-6','1',actor),SagaPending);
  assert.equal(s.saga!.state,'COMPENSATING');assert.equal(s.hash,'old-hash');
  p.cancel=cancel;await assert.rejects(engine(s,p).execute('saga-6','1',actor),SagaCancelled);
  assert.equal(s.saga!.newHash,undefined);assert.equal(p.saved!.estado,'CANCELLED');
});
test('CAS evita compensar si un intento concurrente ya activo', async()=>{
  const s=new Store(),p=new Participant();
  await engine(s,p,async()=>{await s.activate();throw new SagaDefinitiveFailure();}).execute('saga-7','1',actor);
  assert.equal(s.saga!.state,'COMPLETED');assert.equal(p.cancels,0);assert.equal(s.activations,1);
});
test('emision inicial no requiere PG y mantiene replay; ID ajeno es conflicto', async()=>{
  const s=new Store(),p=new Participant();s.hash=null;
  await engine(s,p).execute('saga-8','1',actor);
  assert.equal(s.saga!.state,'COMPLETED');assert.equal(p.prepares,0);
  await assert.rejects(engine(s,p).execute('saga-8','2',actor),SagaConflict);
});

class AnalyticsParticipant implements AnalyticsSagaParticipant {
  saved: AnalyticsParticipantState | null = null; registers = 0; compensations = 0;
  async status() { return this.saved; }
  async register(id: string, member: string) {
    this.registers++;
    return this.saved ??= { sagaId: id, miembroId: member, estado: 'RECORDED' };
  }
  async compensate(id: string, member: string) {
    this.compensations++;
    return this.saved = { sagaId: id, miembroId: member, estado: 'COMPENSATED' };
  }
}

test('SAGA 3 microservicios: T1 (MS2) -> T2 (MS1) -> T3 (MS3) completa COMPLETED con trazabilidad', async () => {
  const s = new Store(), p = new Participant(), a = new AnalyticsParticipant();
  const orch = new QrSagaOrchestrator(s, p, members, secret, undefined, a);
  const result = await orch.execute('saga-3ms-ok', '1', actor);
  assert.equal(result.estado, 'COMPLETED');
  assert.equal(p.prepares, 1);
  assert.equal(p.confirms, 1);
  assert.equal(a.registers, 1);
  assert.equal(a.compensations, 0);
  assert.equal(s.activations, 1);
  const services = new Set((result.steps ?? []).map((st) => st.service));
  assert.deepEqual([...services].sort(), ['MS1', 'MS2', 'MS3']);
});

test('SAGA 3 microservicios: fallo simulado en T3 dispara compensacion C3 (MS3), C2 (MS1) y C1 (MS2)', async () => {
  const s = new Store(), p = new Participant(), a = new AnalyticsParticipant();
  const orch = new QrSagaOrchestrator(s, p, members, secret, undefined, a);
  await assert.rejects(
    orch.execute('saga-3ms-fail-t3', '1', actor, { simulateFailureStep: 'T3' }),
    SagaCancelled
  );
  assert.equal(s.saga!.state, 'CANCELLED');
  assert.equal(s.hash, 'old-hash');
  assert.equal(s.activations, 0);
  assert.equal(p.prepares, 1);
  assert.equal(p.cancels, 1);
  assert.equal(p.saved!.estado, 'CANCELLED');
  assert.equal(a.registers, 0);
  assert.equal(a.compensations, 1);
  assert.equal(a.saved!.estado, 'COMPENSATED');
  const stepNames = (s.saga!.steps ?? []).map((st) => st.step);
  assert.ok(stepNames.includes('T1_MS2_PREPARE'));
  assert.ok(stepNames.includes('T2_MS1_PREPARE'));
  assert.ok(stepNames.includes('T3_MS3_ANALYTICS'));
  assert.ok(stepNames.includes('C3_MS3_COMPENSATE'));
  assert.ok(stepNames.includes('C2_MS1_CANCEL'));
  assert.ok(stepNames.includes('C1_MS2_CANCEL'));
});
