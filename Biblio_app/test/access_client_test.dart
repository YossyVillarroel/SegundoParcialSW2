import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:biblio_app/access_mobile/access_client.dart';

const owner = 'issuer|operator-a';
const destination = 'https://accesos.example';
const operation = AccessOperation(sequence: 1,
  operationId: 'dd98a358-f152-48ed-9e25-b2c4409fd191', owner: owner,
  destination: destination, action: AccessAction.ingreso, createdAt: '2026-11-10T00:00:00Z',
  status: AccessStatus.pending, qrCode: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA');
const authorization = AccessAuthorization(owner, 'test-token');
void main() {
  test('contrato exacto operationId + QR, sin identificador publico de miembro', () async {
    final client = AccessClient(destination, client: MockClient((request) async {
      expect(request.url.path, '/accesos/ingreso');
      expect(request.headers['Authorization'], 'Bearer test-token');
      expect(jsonDecode(request.body), {'qrCode': operation.qrCode, 'operationId': operation.operationId});
      return http.Response('{"id":"0123456789abcdef01234567","abierta":true}', 201);
    }));
    expect((await client.deliver(operation, authorization)).status, AccessStatus.confirmed);
    client.dispose();
  });
  for (final status in [401, 408, 429, 500, 502, 503]) {
    test('HTTP $status conserva pendiente', () async {
      final client = AccessClient(destination, client: MockClient((_) async => http.Response('{}', status)));
      expect((await client.deliver(operation, authorization)).status, AccessStatus.pending);
      client.dispose();
    });
  }
  for (final status in [400, 403, 404, 409]) {
    test('HTTP $status es rechazo definitivo', () async {
      final client = AccessClient(destination, client: MockClient((_) async => http.Response('{}', status)));
      expect((await client.deliver(operation, authorization)).status, AccessStatus.rejected);
      client.dispose();
    });
  }
  for (final body in ['{}', '<html>Error</html>', '{"id":"0123456789abcdef01234567","abierta":false}']) {
    test('HTTP exitoso incompleto no confirma: $body', () async {
      final client = AccessClient(destination, client: MockClient((_) async => http.Response(body, 201)));
      expect((await client.deliver(operation, authorization)).status, AccessStatus.pending);
      client.dispose();
    });
  }
  test('otra cuenta no genera peticion HTTP', () async {
    var calls = 0;
    final client = AccessClient(destination, client: MockClient((_) async { calls++; return http.Response('{}', 201); }));
    await expectLater(client.deliver(operation, const AccessAuthorization('otro', 'test-token')), throwsStateError);
    expect(calls, 0); client.dispose();
  });
}
