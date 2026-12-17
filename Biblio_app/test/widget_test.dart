// This is a basic Flutter widget test.
//
// To perform an interaction with a widget in your test, use the WidgetTester
// utility in the flutter_test package. For example, you can send tap and scroll
// gestures. You can also use WidgetTester to find child widgets in the widget
// tree, read text, and verify that the values of widget properties are correct.

import 'package:flutter_test/flutter_test.dart';
import 'package:flutter/material.dart';

import 'package:biblio_app/access_mobile/operator_app.dart';
import 'package:biblio_app/access_mobile/mobile_session.dart';

void main() {
  testWidgets('Operador requiere configuracion y sesion antes de escanear', (WidgetTester tester) async {
    // Build our app and trigger a frame.
    await tester.pumpWidget(const OperatorApp());

    // Verify that we have a login screen initially
    expect(find.text('Control de Accesos'), findsOneWidget);
    final configurationError = MobileSession.configurationError();
    if (configurationError != null) {
      expect(find.text(configurationError), findsOneWidget);
    } else {
      expect(find.text('Iniciar sesion con Keycloak (OPERADOR)'), findsOneWidget);
    }
    expect(find.text('Escanear otro QR'), findsNothing);
    // Desmontar cancela el temporizador de sincronizacion del widget.
    await tester.pumpWidget(const SizedBox.shrink());
  });
}
