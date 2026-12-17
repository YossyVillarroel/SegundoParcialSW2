import 'dart:async';
import 'package:flutter/material.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import '../presentation/widgets/qr/qr_scanner_widget.dart' show QrScannerOverlayShape;
import 'access_client.dart';
import 'mobile_session.dart';
import 'access_queue_store.dart';
import 'access_synchronizer.dart';

class OperatorApp extends StatelessWidget {
  const OperatorApp({super.key});
  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'Control de Accesos', home: const OperatorScreen());
}

class OperatorScreen extends StatefulWidget {
  const OperatorScreen({super.key});
  @override
  State<OperatorScreen> createState() => _OperatorScreenState();
}

class _OperatorScreenState extends State<OperatorScreen> with WidgetsBindingObserver {
  final _session = MobileSession();
  final _client = AccessClient(MobileSession.nest);
  AccessQueueStore? _store;
  AccessSynchronizer? _synchronizer;
  Timer? _timer;
  String? _owner;
  List<AccessOperation> _operations = [];
  bool _syncing = false, _foreground = true;
  AccessAction? _action;
  bool _busy = false, _scanning = false;
  String? _message;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    unawaited(_initialize());
    _timer = Timer.periodic(const Duration(seconds: 10), (_) { if (_foreground) unawaited(_sync()); });
  }
  Future<void> _initialize() async {
    try {
      final store = await AccessQueueStore.open();
      if (!mounted) { await store.close(); return; }
      _store = store;
      _synchronizer = AccessSynchronizer(store, _client, _session);
      _owner = await store.lastOwner();
      await _reload();
      await _sync();
    } catch (_) { if (mounted) setState(() => _message = 'No se pudo abrir SQLite. No se registraran lecturas sin guardarlas.'); }
  }
  Future<void> _reload() async {
    final account = _owner;
    final rows = account == null ? <AccessOperation>[] : await _store!.list(account, MobileSession.nest);
    if (mounted && account == _owner) setState(() => _operations = rows);
  }
  Future<void> _sync() async {
    if (!mounted || _busy || _syncing || _synchronizer == null || !_session.active || MobileSession.configurationError() != null) return;
    setState(() => _syncing = true);
    try {
      await _synchronizer!.sync();
      if (mounted && _synchronizer!.notice != null) setState(() => _message = _synchronizer!.notice);
      await _reload();
    } catch (_) { if (mounted) setState(() => _message = 'No se pudo completar la sincronizacion. Los pendientes se conservan.'); }
    finally { if (mounted) setState(() => _syncing = false); }
  }
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    _foreground = state == AppLifecycleState.resumed;
    if (_foreground) unawaited(_sync());
    else if (mounted && _scanning) setState(() => _scanning = false);
  }

  Future<void> _login() async {
    setState(() { _busy = true; _message = null; });
    try {
      await _session.login();
      _owner = _session.owner;
      await _store!.rememberOwner(_owner!);
      await _reload();
    }
    catch (e) { _message = e is StateError ? e.message.toString() : 'No se pudo iniciar sesión. Revisa la conexión o vuelve a intentarlo.'; }
    finally { if (mounted) setState(() => _busy = false); }
    await _sync();
  }

  Future<void> _scan(String code) async {
    if (_busy || !_scanning || _action == null) return;
    setState(() { _busy = true; _scanning = false; _message = null; });
    try {
      await _store!.enqueue(_owner!, MobileSession.nest, _action!, code);
      _message = 'Pendiente: guardado en SQLite; aun no es un acceso confirmado.';
      await _reload();
    }
    catch (e) { _message = e is StateError ? e.message.toString() : 'No se completo el guardado en SQLite. Revisa la cola antes de repetir la lectura.'; }
    finally { if (mounted) setState(() => _busy = false); }
    await _sync();
  }

  Future<void> _logout() async {
    setState(() { _busy = true; _scanning = false; });
    try {
      // No borrar la cola de ninguna cuenta al cerrar sesion.
      await _store!.forgetOwner();
      _owner = null; _operations = [];
      await _session.logout();
      _message = 'Sesion cerrada. Los pendientes se conservan para su cuenta.';
    } catch (_) { _message = 'No se completo el cierre. Los pendientes se conservan.'; }
    finally { if (mounted) setState(() => _busy = false); }
  }

  @override
  Widget build(BuildContext context) {
    final error = MobileSession.configurationError();
    return Scaffold(
      appBar: AppBar(title: const Text('Control de Accesos'), actions: [
        if (_session.active || _owner != null) TextButton(onPressed: _busy || _syncing ? null : _logout, child: const Text('Cerrar sesion')),
      ]),
      body: SafeArea(child: Padding(padding: const EdgeInsets.all(16), child: ListView(children: [
        if (error != null) Text(error)
        else ...[
          ElevatedButton(onPressed: _busy || _syncing || _store == null ? null : _login,
            child: Text(_session.active ? 'Cambiar o renovar sesion' : 'Iniciar sesion con Keycloak (OPERADOR)')),
          if (_owner != null && !_session.active) const Text('Referencia local de la ultima cuenta: solo permite capturar Pendiente. Inicia sesion con esa cuenta para sincronizar.'),
        ],
        if (error == null && _store != null && _owner != null) ...[
          DropdownButton<AccessAction>(value: _action, hint: const Text('Elige Ingreso o Egreso'),
            items: AccessAction.values.map((a) => DropdownMenuItem(value: a,
              child: Text(a == AccessAction.ingreso ? 'Ingreso' : 'Egreso'))).toList(),
            onChanged: _busy || _scanning ? null : (a) => setState(() => _action = a)),
          ElevatedButton(onPressed: _busy || _scanning || _action == null ? null : () => setState(() {
            _scanning = true; _message = null;
          }), child: const Text('Escanear otro QR')),
          if (_scanning) SizedBox(height: 270, child: _AccessScanner(onRead: _scan)),
          if (_scanning) TextButton(onPressed: () => setState(() => _scanning = false), child: const Text('Cancelar escaneo')),
        ],
        if (_busy) const CircularProgressIndicator(),
        if (_syncing) const LinearProgressIndicator(),
        if (_owner != null && _store != null) ...[
          const Text('Operaciones de esta cuenta'),
          const Text('Pendiente no acredita un ingreso o egreso. No repitas la lectura para reintentar: usa Sincronizar.'),
          TextButton(onPressed: !_session.active || _busy || _syncing ? null : _sync, child: const Text('Sincronizar pendientes')),
          if (_operations.isEmpty) const Text('Sin operaciones locales para esta cuenta y destino.'),
          ..._operations.map((operation) => ListTile(
            title: Text('${operation.action == AccessAction.ingreso ? 'Ingreso' : 'Egreso'} - ${operation.status.label}'),
            subtitle: Text('${operation.createdAt}\n${operation.detail ?? 'Pendiente de respuesta del servidor.'}'),
            isThreeLine: true,
          )),
        ],
        if (_message != null) Padding(padding: const EdgeInsets.all(16), child: Text(_message!, semanticsLabel: _message)),
      ]))),
    );
  }
  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this); _timer?.cancel();
    // Esperar la escritura en curso antes de cerrar el archivo SQLite.
    unawaited(_release());
    super.dispose();
  }
  Future<void> _release() async {
    try { await _synchronizer?.idle; } catch (_) { /* La cola durable se recupera al abrir. */ }
    _client.dispose(); await _store?.close();
  }
}

// Reutiliza mobile_scanner y el marco del escáner existente, sin el BLoC GraphQL legacy.
class _AccessScanner extends StatefulWidget {
  const _AccessScanner({required this.onRead});
  final Future<void> Function(String) onRead;
  @override
  State<_AccessScanner> createState() => _AccessScannerState();
}
class _AccessScannerState extends State<_AccessScanner> {
  final _controller = MobileScannerController();
  bool _read = false;
  @override
  Widget build(BuildContext context) => Stack(children: [
    MobileScanner(controller: _controller, onDetect: (capture) {
      if (_read) return;
      for (final barcode in capture.barcodes) {
        final code = barcode.rawValue;
        if (code != null && code.isNotEmpty) {
          _read = true;
          widget.onRead(code);
          break;
        }
      }
    }, errorBuilder: (context, error, child) => const Center(
      child: Text('No se pudo abrir la cámara. Revisa el permiso de cámara en Ajustes.'))),
    const Positioned.fill(child: IgnorePointer(child: DecoratedBox(
      decoration: ShapeDecoration(shape: QrScannerOverlayShape(cutOutSize: 220))))),
  ]);
  @override
  void dispose() { _controller.dispose(); super.dispose(); }
}
