import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:path/path.dart' as path;
import 'package:sqflite_common_ffi/sqflite_ffi.dart';
import 'package:biblio_app/access_mobile/access_client.dart';
import 'package:biblio_app/access_mobile/access_queue_store.dart';
import 'package:biblio_app/access_mobile/access_synchronizer.dart';

class TestSession implements AccessSession {
  @override
  String? owner = 'issuer|a';
  bool valid = true;
  String? authorizedOwner;
  @override
  Future<AccessAuthorization> authorize() async {
    if (!valid || owner == null) throw StateError('Sin sesion');
    return AccessAuthorization(authorizedOwner ?? owner!, 'test-token');
  }
}
const destination = 'https://accesos.example';
const qr = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
http.Response accepted(http.Request request) => http.Response(jsonEncode({
  'id': '0123456789abcdef01234567', 'abierta': request.url.path.endsWith('/ingreso'),
}), request.url.path.endsWith('/ingreso') ? 201 : 200);

void main() {
  sqfliteFfiInit();
  late Directory directory;
  late String file;
  late AccessQueueStore store;
  late TestSession session;
  final clients = <AccessClient>[];
  setUp(() async {
    directory = await Directory.systemTemp.createTemp('biblio-access-test-');
    file = path.join(directory.path, 'queue.sqlite');
    store = await AccessQueueStore.open(factory: databaseFactoryFfi, file: file);
    session = TestSession();
  });
  tearDown(() async {
    for (final client in clients) { client.dispose(); }
    clients.clear();
    await store.close();
    await directory.delete(recursive: true);
  });
  AccessClient client(Future<http.Response> Function(http.Request) send) {
    final value = AccessClient(destination, client: MockClient(send)); clients.add(value); return value;
  }
  Future<List<AccessOperation>> list() => store.list('issuer|a', destination);
  Future<void> reopen() async {
    await store.close();store = await AccessQueueStore.open(factory: databaseFactoryFfi, file: file);
  }

  test('persistencia real: cierre/reapertura conserva UUID, QR y orden', () async {
    await store.rememberOwner('issuer|a');
    final first = await store.enqueue('issuer|a', destination, AccessAction.ingreso, qr);
    final second = await store.enqueue('issuer|a', destination, AccessAction.egreso, qr);
    expect(first.operationId, matches(RegExp(r'^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$')));
    expect(first.operationId == second.operationId, false);
    await reopen();
    expect(await store.lastOwner(), 'issuer|a');
    final rows = await list();expect(rows.map((r) => r.operationId), [first.operationId, second.operationId]);
    expect(rows.every((r) => r.status == AccessStatus.pending && r.qrCode == qr), true);
  });
  test('se guarda antes del primer envio; fallo red detiene FIFO; reconexion confirma en orden', () async {
    final first = await store.enqueue('issuer|a', destination, AccessAction.ingreso, qr);
    final second = await store.enqueue('issuer|a', destination, AccessAction.egreso, qr);
    var online = false;final sent = <String>[];
    final transport = client((request) async {
      final persisted = await list();expect(persisted.length, 2);
      final id = (jsonDecode(request.body) as Map<String, dynamic>)['operationId'] as String;
      sent.add(id);
      if (!online) throw const SocketException('Sin red');
      return accepted(request);
    });
    final sync = AccessSynchronizer(store, transport, session);
    await sync.sync();expect(sent, [first.operationId]);
    expect((await list()).every((r) => r.status == AccessStatus.pending), true);
    online = true;await sync.sync();
    expect(sent, [first.operationId, first.operationId, second.operationId]);
    expect((await list()).every((r) => r.status == AccessStatus.confirmed && r.qrCode == null), true);
  });
  test('respuesta perdida + reapertura: servidor simulado aplica una sola vez por ID', () async {
    final op = await store.enqueue('issuer|a', destination, AccessAction.ingreso, qr);
    final receipts = <String, http.Response>{};var effects = 0, lose = true;
    final transport = client((request) async {
      final id = (jsonDecode(request.body) as Map<String, dynamic>)['operationId'] as String;
      final response = receipts.putIfAbsent(id, () { effects++;return accepted(request); });
      if (lose) { lose = false;throw const SocketException('Respuesta perdida tras commit'); }
      return response;
    });
    await AccessSynchronizer(store, transport, session).sync();
    expect((await list()).single.status, AccessStatus.pending);expect(effects, 1);
    await reopen();await AccessSynchronizer(store, transport, session).sync();
    expect((await list()).single.operationId, op.operationId);
    expect((await list()).single.status, AccessStatus.confirmed);expect(effects, 1);
  });
  test('cierre tras respuesta antes del commit local repite el mismo operationId', () async {
    final op = await store.enqueue('issuer|a', destination, AccessAction.ingreso, qr);
    final ids = <String>[];
    final transport = client((request) async { ids.add((jsonDecode(request.body) as Map<String, dynamic>)['operationId'] as String);return accepted(request); });
    // Simula muerte del proceso antes de store.finish.
    await transport.deliver(op, await session.authorize());
    await reopen();await AccessSynchronizer(store, transport, session).sync();
    expect(ids, [op.operationId, op.operationId]);expect((await list()).single.status, AccessStatus.confirmed);
  });
  test('otra cuenta no ve ni envia pendientes ajenos; propietario los recupera', () async {
    final op = await store.enqueue('issuer|a', destination, AccessAction.ingreso, qr);
    await store.forgetOwner();await reopen();session.owner = 'issuer|b';
    var sends = 0;
    final transport = client((request) async { sends++;return accepted(request); });
    expect(await store.lastOwner(), null);
    expect(await store.list('issuer|b', destination), isEmpty);
    await AccessSynchronizer(store, transport, session).sync();expect(sends, 0);
    session.owner = 'issuer|a';await AccessSynchronizer(store, transport, session).sync();
    expect(sends, 1);expect((await list()).single.operationId, op.operationId);
  });
  test('cambio de identidad al autorizar detiene sin enviar', () async {
    await store.enqueue('issuer|a', destination, AccessAction.ingreso, qr);
    session.authorizedOwner = 'issuer|b';var sends = 0;
    final transport = client((request) async { sends++;return accepted(request); });
    await AccessSynchronizer(store, transport, session).sync();
    expect(sends, 0);expect((await list()).single.status, AccessStatus.pending);
  });
  test('sin sesion valida o HTTP 401/503, pendiente intacto y no se adelanta egreso', () async {
    await store.enqueue('issuer|a', destination, AccessAction.ingreso, qr);
    await store.enqueue('issuer|a', destination, AccessAction.egreso, qr);
    var sends = 0, status = 401;
    final transport = client((_) async { sends++;return http.Response('{}', status); });
    final sync = AccessSynchronizer(store, transport, session);
    session.valid = false;await sync.sync();expect(sends, 0);
    session.valid = true;await sync.sync();expect(sends, 1);
    status = 503;await sync.sync();expect(sends, 2);
    expect((await list()).every((r) => r.status == AccessStatus.pending && r.qrCode == qr), true);
  });
  test('rechazo definitivo persiste sin reintentar y permite procesar el siguiente', () async {
    await store.enqueue('issuer|a', destination, AccessAction.ingreso, qr);
    await store.enqueue('issuer|a', destination, AccessAction.egreso, qr);
    var sends = 0;
    final transport = client((request) async { sends++;return sends == 1 ? http.Response('{}', 403) : accepted(request); });
    await AccessSynchronizer(store, transport, session).sync();await reopen();
    final rows = await list();expect(rows.map((r) => r.status), [AccessStatus.rejected, AccessStatus.confirmed]);
    expect(rows.every((r) => r.qrCode == null), true);
    await AccessSynchronizer(store, transport, session).sync();expect(sends, 2);
  });
  test('dos disparadores simultaneos no crean envios paralelos', () async {
    await store.enqueue('issuer|a', destination, AccessAction.ingreso, qr);
    final started = Completer<void>(), release = Completer<void>();var sends = 0;
    final transport = client((request) async { sends++;started.complete();await release.future;return accepted(request); });
    final sync = AccessSynchronizer(store, transport, session);
    final first = sync.sync();await started.future;final second = sync.sync();
    expect(sends, 1);release.complete();await Future.wait([first, second]);expect(sends, 1);
  });
  test('SQLite no disponible no permite guardar ni disparar HTTP', () async {
    await store.close();
    await expectLater(store.enqueue('issuer|a', destination, AccessAction.ingreso, qr), throwsA(anything));
    store = await AccessQueueStore.open(factory: databaseFactoryFfi, file: file);
    expect(await list(), isEmpty);
  });
}
