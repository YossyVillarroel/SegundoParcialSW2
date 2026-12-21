// lib/main.dart - Con inicialización de notificaciones Push y modo Operador

import 'package:flutter/material.dart';
import 'services/graphql_service.dart';
import 'services/notification_service.dart';
import 'app.dart';
import 'access_mobile/operator_app.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();

  // Inicializar canal nativo de notificaciones Push tanto en modo Operador como Legacy
  try {
    await NotificationService.initialize();
  } catch (_) {
    // En entornos de test sin plugin nativo continúa limpiamente.
  }

  if (!const bool.fromEnvironment('LEGACY_APP')) {
    runApp(const OperatorApp());
    return;
  }

  await GraphQLService.initialize();
  runApp(const App());
}
