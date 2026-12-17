import 'dart:convert';
import 'package:http/http.dart' as http;
import 'access_operation.dart';
export 'access_operation.dart';

class AccessClient {
  AccessClient(this.baseUrl, {http.Client? client})
      : _client = client ?? http.Client();
  final String baseUrl;
  final http.Client _client;
  Future<AccessDelivery> deliver(AccessOperation operation, AccessAuthorization authorization) async {
    if (operation.owner != authorization.owner || operation.destination != baseUrl || operation.qrCode == null) {
      throw StateError('La cuenta o el destino no coinciden con el pendiente.');
    }
    try {
      final response = await _client.post(
        Uri.parse('$baseUrl/accesos/${operation.action.name}'),
        headers: {'Authorization': 'Bearer ${authorization.token}', 'Content-Type': 'application/json'},
        body: jsonEncode({'qrCode': operation.qrCode, 'operationId': operation.operationId}),
      ).timeout(const Duration(seconds: 20));
      final expected = operation.action == AccessAction.ingreso ? 201 : 200;
      if (response.statusCode == expected) {
        final body = jsonDecode(response.body);
        if (body is! Map<String, dynamic> || body['id'] is! String ||
            !RegExp(r'^[a-fA-F0-9]{24}$').hasMatch(body['id'] as String) ||
            body['abierta'] != (operation.action == AccessAction.ingreso)) {
          return const AccessDelivery(AccessStatus.pending, 'Respuesta incompleta; se conserva Pendiente.');
        }
        return AccessDelivery(AccessStatus.confirmed,
          operation.action == AccessAction.ingreso ? 'Ingreso confirmado.' : 'Egreso confirmado.', visitId: body['id'] as String);
      }
      if (response.statusCode == 401) return const AccessDelivery(AccessStatus.pending, 'Sesion no valida. Reconecta o inicia sesion con la misma cuenta.');
      if (response.statusCode == 408 || response.statusCode == 429 || response.statusCode >= 500 || response.statusCode < 400) {
        return const AccessDelivery(AccessStatus.pending, 'Fallo temporal; se conserva Pendiente con el mismo operationId.');
      }
      final detail = switch (response.statusCode) {
        403 => 'Miembro deshabilitado o permiso insuficiente.',
        404 => 'QR desconocido o reemplazado.',
        409 => 'Conflicto: visita incompatible u operationId reutilizado. No se cambio la visita.',
        _ => 'Operacion rechazada por el servidor (${response.statusCode}).',
      };
      return AccessDelivery(AccessStatus.rejected, detail);
    } catch (_) {
      return const AccessDelivery(AccessStatus.pending, 'Sin respuesta verificable; se reintentara con el mismo operationId.');
    }
  }
  void dispose() => _client.close();
}
