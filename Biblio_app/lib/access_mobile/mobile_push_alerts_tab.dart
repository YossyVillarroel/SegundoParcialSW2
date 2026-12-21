import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import '../services/notification_service.dart';
import 'mobile_session.dart';

class PushEventRecord {
  const PushEventRecord({
    required this.title,
    required this.body,
    required this.timestamp,
  });

  final String title;
  final String body;
  final DateTime timestamp;
}

class MobilePushAlertsTab extends StatelessWidget {
  const MobilePushAlertsTab({
    super.key,
    required this.session,
    required this.events,
    required this.occupancyThreshold,
    required this.lastKnownOccupancy,
    required this.checkingServer,
    required this.onThresholdChanged,
    required this.onCheckServerOccupancy,
    required this.onTriggerTestPush,
  });

  final MobileSession session;
  final List<PushEventRecord> events;
  final int occupancyThreshold;
  final int? lastKnownOccupancy;
  final bool checkingServer;
  final ValueChanged<int> onThresholdChanged;
  final Future<void> Function() onCheckServerOccupancy;
  final Future<void> Function() onTriggerTestPush;

  static String resolveAnalyticsBaseUrl() {
    const explicit = String.fromEnvironment('ANALYTICS_URL');
    if (explicit.isNotEmpty) return explicit.replaceAll(RegExp(r'/+$'), '');
    const nest = MobileSession.nest;
    final uri = Uri.tryParse(nest);
    if (uri != null && uri.hasAuthority) {
      if (uri.host == 'localhost' || uri.host == '127.0.0.1' || uri.host == '10.0.2.2') {
        return '${uri.scheme}://${uri.host}:8003';
      }
      return '${uri.scheme}://${uri.authority}/api/analitica';
    }
    return 'http://localhost:8003';
  }

  static Future<int?> fetchCurrentOccupancy(MobileSession session) async {
    if (!session.active) return null;
    final token = await session.token();
    final base = resolveAnalyticsBaseUrl();
    final res = await http
        .get(
          Uri.parse('$base/ocupacion'),
          headers: {'Authorization': 'Bearer $token'},
        )
        .timeout(const Duration(seconds: 8));
    if (res.statusCode != 200) return null;
    final body = jsonDecode(res.body) as Map<String, dynamic>;
    final val = body['ocupacion'];
    return val is int ? val : int.tryParse(val?.toString() ?? '');
  }

  static Future<PushEventRecord> dispatchNativePush({
    required int id,
    required String title,
    required String body,
    String? payload,
  }) async {
    try {
      await NotificationService.showNotification(
        id: id,
        title: title,
        body: body,
        payload: payload,
      );
    } catch (_) {
      // Ignorar en tests de widget sin canal nativo.
    }
    return PushEventRecord(
      title: title,
      body: body,
      timestamp: DateTime.now(),
    );
  }

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Canal de Notificaciones Push Operativas',
                  style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                ),
                const SizedBox(height: 6),
                const Text(
                  'Recibe alertas nativas en la barra del sistema (con sonido y vibración) cuando se sincronizan accesos offline o cuando el aforo en MS3 supera el umbral.',
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    const Text('Umbral alerta ocupación: '),
                    DropdownButton<int>(
                      value: occupancyThreshold,
                      items: const [1, 5, 10, 20, 35, 50]
                          .map((v) => DropdownMenuItem(value: v, child: Text('$v visitas')))
                          .toList(),
                      onChanged: (v) {
                        if (v != null) onThresholdChanged(v);
                      },
                    ),
                    const Spacer(),
                    if (lastKnownOccupancy != null)
                      Chip(label: Text('Aforo actual: $lastKnownOccupancy')),
                  ],
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 10,
                  runSpacing: 8,
                  children: [
                    ElevatedButton.icon(
                      onPressed: onTriggerTestPush,
                      icon: const Icon(Icons.notifications_active),
                      label: const Text('Probar Notificación Push'),
                    ),
                    OutlinedButton.icon(
                      onPressed: checkingServer || !session.active
                          ? null
                          : onCheckServerOccupancy,
                      icon: const Icon(Icons.cloud_sync),
                      label: Text(
                        checkingServer ? 'Verificando MS3...' : 'Verificar Aforo en MS3',
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),
        const Text(
          'Historial de notificaciones Push recibidas',
          style: TextStyle(fontWeight: FontWeight.bold),
        ),
        const SizedBox(height: 6),
        if (events.isEmpty)
          const Text('Aún no se dispararon notificaciones en esta sesión.')
        else
          ...events.map(
            (ev) => Card(
              child: ListTile(
                leading: const Icon(Icons.notifications),
                title: Text(ev.title),
                subtitle: Text(
                  '${ev.body}\n${ev.timestamp.toIso8601String().substring(11, 19)}',
                ),
                isThreeLine: true,
              ),
            ),
          ),
      ],
    );
  }
}
