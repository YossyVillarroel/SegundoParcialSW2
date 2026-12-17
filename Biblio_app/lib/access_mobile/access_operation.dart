enum AccessAction { ingreso, egreso }
enum AccessStatus { pending, confirmed, rejected }

extension AccessStatusLabel on AccessStatus {
  String get label => switch (this) {
    AccessStatus.pending => 'Pendiente',
    AccessStatus.confirmed => 'Confirmado',
    AccessStatus.rejected => 'Rechazado',
  };
}
class AccessAuthorization {
  const AccessAuthorization(this.owner, this.token);
  // Issuer + sub, nunca username mutable ni sid de una sesion.
  final String owner;
  final String token;
}
abstract interface class AccessSession {
  String? get owner;
  Future<AccessAuthorization> authorize();
}
class AccessOperation {
  const AccessOperation({required this.sequence, required this.operationId,
    required this.owner, required this.destination, required this.action,
    required this.createdAt, required this.status, this.qrCode, this.detail, this.visitId});
  final int sequence;
  final String operationId, owner, destination, createdAt;
  final AccessAction action;
  final AccessStatus status;
  final String? qrCode, detail, visitId;
  factory AccessOperation.fromRow(Map<String, Object?> row) => AccessOperation(
    sequence: row['sequence'] as int, operationId: row['operation_id'] as String,
    owner: row['owner'] as String, destination: row['destination'] as String,
    action: AccessAction.values.byName(row['action'] as String), createdAt: row['created_at'] as String,
    status: AccessStatus.values.byName(row['status'] as String), qrCode: row['qr_code'] as String?,
    detail: row['detail'] as String?, visitId: row['visit_id'] as String?,
  );
}
class AccessDelivery {
  const AccessDelivery(this.status, this.detail, {this.visitId});
  final AccessStatus status;
  final String detail;
  final String? visitId;
}
