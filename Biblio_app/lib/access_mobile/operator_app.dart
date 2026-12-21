import 'dart:async';
import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter/material.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'package:sensors_plus/sensors_plus.dart';
import '../presentation/widgets/qr/qr_scanner_widget.dart' show QrScannerOverlayShape;
import 'access_client.dart';
import 'access_queue_store.dart';
import 'access_synchronizer.dart';
import 'device_resources_service.dart';
import 'mobile_ai_tab.dart';
import 'mobile_push_alerts_tab.dart';
import 'mobile_session.dart';

class OperatorApp extends StatelessWidget {
  const OperatorApp({super.key});
  @override
  Widget build(BuildContext context) =>
      const MaterialApp(title: 'Control de Accesos', home: OperatorScreen());
}

class OperatorScreen extends StatefulWidget {
  const OperatorScreen({super.key});
  @override
  State<OperatorScreen> createState() => _OperatorScreenState();
}

class _OperatorScreenState extends State<OperatorScreen> with WidgetsBindingObserver {
  final _session = MobileSession();
  final _client = AccessClient(MobileSession.nest);
  final _device = DeviceResourcesService();

  AccessQueueStore? _store;
  AccessSynchronizer? _synchronizer;
  Timer? _timer;
  StreamSubscription<List<ConnectivityResult>>? _netSub;
  StreamSubscription<AccelerometerEvent>? _accelSub;

  int _tabIndex = 0;
  String? _owner;
  List<AccessOperation> _operations = [];
  bool _syncing = false, _foreground = true;
  AccessAction? _action;
  bool _busy = false, _scanning = false;
  String? _message;

  // Estado de recursos de hardware (GPS, Biometría, Acelerómetro, Conectividad)
  String _networkLabel = 'Verificando red...';
  bool _deviceStable = true;
  double _accelDelta = 0.0;
  bool _biometricVerified = false;
  CheckpointLocation? _checkpointLocation;

  // Estado de notificaciones Push
  final List<PushEventRecord> _pushEvents = [];
  int _occupancyThreshold = 10;
  int? _lastKnownOccupancy;
  bool _checkingOccupancy = false;
  int _pushSeq = 1000;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    unawaited(_initialize());
    _timer = Timer.periodic(const Duration(seconds: 10), (_) {
      if (_foreground) unawaited(_sync());
    });
  }

  Future<void> _initialize() async {
    final initialNet = await _device.checkNetworkLabel();
    if (mounted) setState(() => _networkLabel = initialNet);

    _netSub = _device.listenConnectivity((label, isOnline) {
      if (!mounted) return;
      setState(() => _networkLabel = label);
      if (isOnline && _foreground) {
        unawaited(_sync());
      }
    });

    try {
      final store = await AccessQueueStore.open();
      if (!mounted) {
        await store.close();
        return;
      }
      _store = store;
      _synchronizer = AccessSynchronizer(store, _client, _session);
      _owner = await store.lastOwner();
      await _reload();
      await _sync();
    } catch (_) {
      if (mounted) {
        setState(() => _message =
            'No se pudo abrir SQLite. No se registraran lecturas sin guardarlas.');
      }
    }
  }

  void _toggleScanner(bool active) {
    _accelSub?.cancel();
    _accelSub = null;
    if (active) {
      _accelSub = _device.listenDeviceStability((stable, delta) {
        if (mounted && _scanning) {
          setState(() {
            _deviceStable = stable;
            _accelDelta = delta;
          });
        }
      });
    }
    setState(() {
      _scanning = active;
      if (active) _message = null;
    });
  }

  Future<void> _reload() async {
    final account = _owner;
    final rows = account == null
        ? <AccessOperation>[]
        : await _store!.list(account, MobileSession.nest);
    if (mounted && account == _owner) setState(() => _operations = rows);
  }

  Future<void> _sync() async {
    if (!mounted ||
        _busy ||
        _syncing ||
        _synchronizer == null ||
        !_session.active ||
        MobileSession.configurationError() != null) {
      return;
    }
    final pendingBefore =
        _operations.where((op) => op.status == AccessStatus.pending).length;

    setState(() => _syncing = true);
    try {
      await _synchronizer!.sync();
      if (mounted && _synchronizer!.notice != null) {
        setState(() => _message = _synchronizer!.notice);
      }
      await _reload();

      final pendingAfter =
          _operations.where((op) => op.status == AccessStatus.pending).length;
      if (pendingBefore > pendingAfter) {
        await _device.vibrateSuccess();
        final resolved = pendingBefore - pendingAfter;
        final ev = await MobilePushAlertsTab.dispatchNativePush(
          id: ++_pushSeq,
          title: 'Sincronización de Accesos Completada',
          body: 'Se sincronizaron $resolved operaciones pendientes con NestJS.',
          payload: 'sync_completed',
        );
        if (mounted) setState(() => _pushEvents.insert(0, ev));
      }
    } catch (_) {
      if (mounted) {
        setState(() => _message =
            'No se pudo completar la sincronizacion. Los pendientes se conservan.');
      }
    } finally {
      if (mounted) setState(() => _syncing = false);
    }
  }

  Future<void> _checkServerOccupancyAndNotify() async {
    if (_checkingOccupancy || !_session.active) return;
    setState(() => _checkingOccupancy = true);
    try {
      final occ = await MobilePushAlertsTab.fetchCurrentOccupancy(_session);
      if (!mounted) return;
      setState(() => _lastKnownOccupancy = occ);
      if (occ != null && occ >= _occupancyThreshold) {
        await _device.vibrateAlert();
        final ev = await MobilePushAlertsTab.dispatchNativePush(
          id: ++_pushSeq,
          title: '⚠️ Alerta de Aforo en Biblioteca',
          body:
              'Ocupación actual ($occ visitas) alcanzó el umbral configurado ($_occupancyThreshold).',
          payload: 'occupancy_alert',
        );
        if (mounted) setState(() => _pushEvents.insert(0, ev));
      }
    } catch (_) {
      if (mounted) {
        setState(() => _message = 'No se pudo consultar el aforo en MS3.');
      }
    } finally {
      if (mounted) setState(() => _checkingOccupancy = false);
    }
  }

  Future<void> _triggerTestPush() async {
    await _device.vibrateSuccess();
    final ev = await MobilePushAlertsTab.dispatchNativePush(
      id: ++_pushSeq,
      title: '🔔 Notificación Push Operativa',
      body: 'Canal Push activo en dispositivo móvil para alertas de aforo y accesos.',
      payload: 'test_push',
    );
    if (mounted) setState(() => _pushEvents.insert(0, ev));
  }

  Future<void> _verifyBiometrics() async {
    final (ok, msg) = await _device.authenticateBiometrics();
    if (!mounted) return;
    setState(() {
      if (ok) _biometricVerified = true;
      _message = msg;
    });
  }

  Future<void> _captureGps() async {
    final (loc, msg) = await _device.captureGpsCheckpoint();
    if (!mounted) return;
    setState(() {
      if (loc != null) _checkpointLocation = loc;
      _message = msg;
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    _foreground = state == AppLifecycleState.resumed;
    if (_foreground) {
      unawaited(_sync());
    } else if (mounted && _scanning) {
      _toggleScanner(false);
    }
  }

  Future<void> _login() async {
    setState(() {
      _busy = true;
      _message = null;
    });
    try {
      await _session.login();
      _owner = _session.owner;
      await _store!.rememberOwner(_owner!);
      await _reload();
    } catch (e) {
      _message = e is StateError
          ? e.message.toString()
          : 'No se pudo iniciar sesión. Revisa la conexión o vuelve a intentarlo.';
    } finally {
      if (mounted) setState(() => _busy = false);
    }
    await _sync();
  }

  Future<void> _scan(String code) async {
    if (_busy || !_scanning || _action == null) return;
    _toggleScanner(false);
    setState(() {
      _busy = true;
      _message = null;
    });
    try {
      await _store!.enqueue(_owner!, MobileSession.nest, _action!, code);
      await _device.vibrateLight();
      final gpsNote = _checkpointLocation != null
          ? ' [GPS: ${_checkpointLocation!.latitude.toStringAsFixed(4)}, ${_checkpointLocation!.longitude.toStringAsFixed(4)}]'
          : '';
      _message =
          'Pendiente: guardado en SQLite$gpsNote; aun no es un acceso confirmado.';
      await _reload();
    } catch (e) {
      _message = e is StateError
          ? e.message.toString()
          : 'No se completo el guardado en SQLite. Revisa la cola antes de repetir la lectura.';
    } finally {
      if (mounted) setState(() => _busy = false);
    }
    await _sync();
  }

  Future<void> _logout() async {
    _toggleScanner(false);
    setState(() {
      _busy = true;
      _biometricVerified = false;
    });
    try {
      await _store!.forgetOwner();
      _owner = null;
      _operations = [];
      await _session.logout();
      _message = 'Sesion cerrada. Los pendientes se conservan para su cuenta.';
    } catch (_) {
      _message = 'No se completo el cierre. Los pendientes se conservan.';
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Widget _buildQrAccessTab(String? error) {
    return Padding(
      padding: const EdgeInsets.all(16),
      child: ListView(
        children: [
          if (error != null)
            Text(error)
          else ...[
            ElevatedButton(
              onPressed: _busy || _syncing || _store == null ? null : _login,
              child: Text(
                _session.active
                    ? 'Cambiar o renovar sesion'
                    : 'Iniciar sesion con Keycloak (OPERADOR)',
              ),
            ),
            if (_owner != null && !_session.active)
              const Text(
                'Referencia local de la ultima cuenta: solo permite capturar Pendiente. Inicia sesion con esa cuenta para sincronizar.',
              ),
          ],
          const SizedBox(height: 10),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Recursos del Dispositivo (Red, Biometría, GPS y Acelerómetro)',
                    style: TextStyle(fontWeight: FontWeight.bold),
                  ),
                  const SizedBox(height: 6),
                  Text('Red: $_networkLabel'),
                  if (_checkpointLocation != null)
                    Text('Punto control GPS: ${_checkpointLocation!.formatted}'),
                  if (_biometricVerified)
                    const Text(
                      'Biometría: Operador verificado con huella/rostro',
                      style: TextStyle(color: Colors.green),
                    ),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 8,
                    runSpacing: 6,
                    children: [
                      OutlinedButton.icon(
                        onPressed: _verifyBiometrics,
                        icon: const Icon(Icons.fingerprint, size: 18),
                        label: const Text('Verificar Huella/Biometría'),
                      ),
                      OutlinedButton.icon(
                        onPressed: _captureGps,
                        icon: const Icon(Icons.location_on, size: 18),
                        label: const Text('Registrar GPS Puerta'),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
          if (error == null && _store != null && _owner != null) ...[
            DropdownButton<AccessAction>(
              value: _action,
              hint: const Text('Elige Ingreso o Egreso'),
              items: AccessAction.values
                  .map((a) => DropdownMenuItem(
                        value: a,
                        child: Text(a == AccessAction.ingreso ? 'Ingreso' : 'Egreso'),
                      ))
                  .toList(),
              onChanged:
                  _busy || _scanning ? null : (a) => setState(() => _action = a),
            ),
            ElevatedButton(
              onPressed: _busy || _scanning || _action == null
                  ? null
                  : () => _toggleScanner(true),
              child: const Text('Escanear otro QR'),
            ),
            if (_scanning) ...[
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 6),
                child: Text(
                  _deviceStable
                      ? 'Acelerómetro: Dispositivo estable (Δg=${_accelDelta.toStringAsFixed(2)} m/s²)'
                      : '⚠️ Acelerómetro: Teléfono en movimiento brusco, estabiliza para leer mejor el QR',
                  style: TextStyle(
                    color: _deviceStable ? Colors.teal : Colors.orange.shade800,
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
              SizedBox(height: 270, child: _AccessScanner(onRead: _scan)),
              TextButton(
                onPressed: () => _toggleScanner(false),
                child: const Text('Cancelar escaneo'),
              ),
            ],
          ],
          if (_busy) const CircularProgressIndicator(),
          if (_syncing) const LinearProgressIndicator(),
          if (_owner != null && _store != null) ...[
            const Text('Operaciones de esta cuenta'),
            const Text(
              'Pendiente no acredita un ingreso o egreso. No repitas la lectura para reintentar: usa Sincronizar.',
            ),
            TextButton(
              onPressed: !_session.active || _busy || _syncing ? null : _sync,
              child: const Text('Sincronizar pendientes'),
            ),
            if (_operations.isEmpty)
              const Text('Sin operaciones locales para esta cuenta y destino.'),
            ..._operations.map(
              (operation) => ListTile(
                title: Text(
                  '${operation.action == AccessAction.ingreso ? 'Ingreso' : 'Egreso'} - ${operation.status.label}',
                ),
                subtitle: Text(
                  '${operation.createdAt}\n${operation.detail ?? 'Pendiente de respuesta del servidor.'}',
                ),
                isThreeLine: true,
              ),
            ),
          ],
          if (_message != null)
            Padding(
              padding: const EdgeInsets.all(16),
              child: Text(_message!, semanticsLabel: _message),
            ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final error = MobileSession.configurationError();
    final titles = ['Control de Accesos', 'IA Operativa y Visión', 'Notificaciones Push'];
    return Scaffold(
      appBar: AppBar(
        title: Text(titles[_tabIndex]),
        actions: [
          if (_session.active || _owner != null)
            TextButton(
              onPressed: _busy || _syncing ? null : _logout,
              child: const Text('Cerrar sesion'),
            ),
        ],
      ),
      body: SafeArea(
        child: IndexedStack(
          index: _tabIndex,
          children: [
            _buildQrAccessTab(error),
            MobileAiTab(session: _session),
            MobilePushAlertsTab(
              session: _session,
              events: _pushEvents,
              occupancyThreshold: _occupancyThreshold,
              lastKnownOccupancy: _lastKnownOccupancy,
              checkingServer: _checkingOccupancy,
              onThresholdChanged: (val) => setState(() => _occupancyThreshold = val),
              onCheckServerOccupancy: _checkServerOccupancyAndNotify,
              onTriggerTestPush: _triggerTestPush,
            ),
          ],
        ),
      ),
      bottomNavigationBar: BottomNavigationBar(
        currentIndex: _tabIndex,
        onTap: (idx) {
          if (_scanning && idx != 0) _toggleScanner(false);
          setState(() => _tabIndex = idx);
        },
        items: const [
          BottomNavigationBarItem(
            icon: Icon(Icons.qr_code_scanner),
            label: 'Escáner QR',
          ),
          BottomNavigationBarItem(
            icon: Icon(Icons.psychology),
            label: 'Asistente IA',
          ),
          BottomNavigationBarItem(
            icon: Icon(Icons.notifications_active),
            label: 'Alertas Push',
          ),
        ],
      ),
    );
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _timer?.cancel();
    _netSub?.cancel();
    _accelSub?.cancel();
    unawaited(_release());
    super.dispose();
  }

  Future<void> _release() async {
    try {
      await _synchronizer?.idle;
    } catch (_) {}
    _client.dispose();
    await _store?.close();
  }
}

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
        MobileScanner(
          controller: _controller,
          onDetect: (capture) {
            if (_read) return;
            for (final barcode in capture.barcodes) {
              final code = barcode.rawValue;
              if (code != null && code.isNotEmpty) {
                _read = true;
                widget.onRead(code);
                break;
              }
            }
          },
          errorBuilder: (context, error, child) => const Center(
            child: Text(
              'No se pudo abrir la cámara. Revisa el permiso de cámara en Ajustes.',
            ),
          ),
        ),
        const Positioned.fill(
          child: IgnorePointer(
            child: DecoratedBox(
              decoration: ShapeDecoration(shape: QrScannerOverlayShape(cutOutSize: 220)),
            ),
          ),
        ),
      ]);
  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }
}
