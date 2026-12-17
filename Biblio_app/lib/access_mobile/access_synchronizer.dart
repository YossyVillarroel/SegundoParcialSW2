import 'access_client.dart';
import 'access_queue_store.dart';

class AccessSynchronizer {
  AccessSynchronizer(this.store, this.client, this.session);
  final AccessQueueStore store;
  final AccessClient client;
  final AccessSession session;
  bool _running = false;
  Future<void>? _current;
  String? notice;
  bool get running => _running;
  Future<void> get idle => _current ?? Future<void>.value();
  Future<void> sync() {
    if (_running) return _current!;
    _running = true;
    return _current = _flush().whenComplete(() { _running = false; _current = null; });
  }
  Future<void> _flush() async {
    notice = null;
    final owner = session.owner;
    if (owner == null) { notice = 'Inicia sesion con la cuenta propietaria de los pendientes.'; return; }
    for (final operation in await store.list(owner, client.baseUrl, pendingOnly: true)) {
      AccessAuthorization authorization;
      try { authorization = await session.authorize(); }
      catch (_) { notice = 'No se pudo verificar la sesion. Los pendientes se conservan.'; break; }
      if (session.owner != owner || authorization.owner != owner) {
        notice = 'La cuenta cambio; no se enviaron pendientes con otra identidad.'; break;
      }
      final delivery = await client.deliver(operation, authorization);
      notice = delivery.detail;
      if (delivery.status == AccessStatus.pending) break;
      // Si se cierra tras HTTP y antes del commit local, se repetira el mismo ID.
      await store.finish(operation, delivery);
    }
  }
}
