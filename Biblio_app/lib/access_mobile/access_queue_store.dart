import 'package:path/path.dart' as path;
import 'package:sqflite/sqflite.dart';
import 'package:uuid/uuid.dart';
import 'access_operation.dart';

class AccessQueueStore {
  AccessQueueStore._(this._db);
  final Database _db;
  static Future<AccessQueueStore> open({DatabaseFactory? factory, String? file}) async {
    final driver = factory ?? databaseFactory;
    final filename = file ?? path.join(await driver.getDatabasesPath(), 'access_queue.sqlite');
    final db = await driver.openDatabase(filename, options: OpenDatabaseOptions(
      version: 1,
      onConfigure: (db) async { await db.execute('PRAGMA synchronous = FULL'); },
      onCreate: (db, version) async {
        await db.execute('''CREATE TABLE access_operations (
          sequence INTEGER PRIMARY KEY AUTOINCREMENT,
          operation_id TEXT NOT NULL UNIQUE,
          owner TEXT NOT NULL,
          destination TEXT NOT NULL,
          action TEXT NOT NULL CHECK(action IN ('ingreso','egreso')),
          qr_code TEXT,
          created_at TEXT NOT NULL,
          status TEXT NOT NULL CHECK(status IN ('pending','confirmed','rejected')),
          detail TEXT,
          visit_id TEXT,
          CHECK((status = 'pending' AND qr_code IS NOT NULL) OR
                (status <> 'pending' AND qr_code IS NULL))
        )''');
        await db.execute('CREATE INDEX owner_queue ON access_operations(owner,destination,status,sequence)');
        await db.execute('CREATE TABLE access_metadata (name TEXT PRIMARY KEY, value TEXT NOT NULL)');
      },
    ));
    return AccessQueueStore._(db);
  }
  Future<String?> lastOwner() async {
    final rows = await _db.query('access_metadata', where: 'name = ?', whereArgs: ['last_owner']);
    return rows.isEmpty ? null : rows.single['value'] as String;
  }
  Future<void> rememberOwner(String owner) async {
    await _db.insert('access_metadata', {'name': 'last_owner', 'value': owner}, conflictAlgorithm: ConflictAlgorithm.replace);
  }
  Future<void> forgetOwner() async {
    await _db.delete('access_metadata', where: 'name = ?', whereArgs: ['last_owner']);
  }
  Future<AccessOperation> enqueue(String owner, String destination, AccessAction action, String qrCode) async {
    if (owner.isEmpty || destination.isEmpty || !RegExp(r'^[A-Za-z0-9_-]{43}$').hasMatch(qrCode)) {
      throw StateError('Cuenta, destino o QR no valido. No se guardo la lectura.');
    }
    // insert termina despues del commit. El envio siempre ocurre despues de esta Future.
    final id = const Uuid().v4();
    final sequence = await _db.insert('access_operations', {
      'operation_id': id, 'owner': owner, 'destination': destination,
      'action': action.name, 'qr_code': qrCode,
      'created_at': DateTime.now().toUtc().toIso8601String(), 'status': AccessStatus.pending.name,
    });
    return AccessOperation.fromRow((await _db.query('access_operations', where: 'sequence = ?', whereArgs: [sequence])).single);
  }
  Future<List<AccessOperation>> list(String owner, String destination, {bool pendingOnly = false}) async {
    final rows = await _db.query('access_operations',
      where: 'owner = ? AND destination = ?${pendingOnly ? " AND status = 'pending'" : ""}',
      whereArgs: [owner, destination], orderBy: 'sequence ASC');
    return rows.map(AccessOperation.fromRow).toList();
  }
  Future<void> finish(AccessOperation operation, AccessDelivery delivery) async {
    if (delivery.status == AccessStatus.pending) return;
    await _db.update('access_operations', {
      'status': delivery.status.name, 'detail': delivery.detail, 'visit_id': delivery.visitId, 'qr_code': null,
    }, where: 'operation_id = ? AND owner = ? AND destination = ? AND status = ?',
      whereArgs: [operation.operationId, operation.owner, operation.destination, AccessStatus.pending.name]);
  }
  Future<void> close() => _db.close();
}
