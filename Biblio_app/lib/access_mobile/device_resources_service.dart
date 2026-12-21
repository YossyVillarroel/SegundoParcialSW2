import 'dart:async';
import 'dart:math' as math;
import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter/services.dart';
import 'package:geolocator/geolocator.dart';
import 'package:local_auth/local_auth.dart';
import 'package:sensors_plus/sensors_plus.dart';

class CheckpointLocation {
  const CheckpointLocation({
    required this.latitude,
    required this.longitude,
    required this.accuracyMeters,
    required this.capturedAt,
  });

  final double latitude;
  final double longitude;
  final double accuracyMeters;
  final DateTime capturedAt;

  String get formatted =>
      'Lat ${latitude.toStringAsFixed(5)}, Lon ${longitude.toStringAsFixed(5)} (±${accuracyMeters.toStringAsFixed(1)}m)';
}

/// Recursos de hardware del dispositivo más allá de cámara y micrófono:
/// 1) Biometría nativa (Huella dactilar / FaceID con local_auth)
/// 2) GPS / Geolocalización del punto de control (geolocator)
/// 3) Acelerómetro físico para estabilidad de lectura (sensors_plus)
/// 4) Monitor nativo de interfaz de red Wi-Fi / 4G (connectivity_plus)
/// 5) Motor háptico de vibración (HapticFeedback)
class DeviceResourcesService {
  final LocalAuthentication _localAuth = LocalAuthentication();
  final Connectivity _connectivity = Connectivity();

  Future<String> checkNetworkLabel() async {
    try {
      final results = await _connectivity.checkConnectivity();
      return _mapConnectivity(results);
    } catch (_) {
      return 'Desconocida';
    }
  }

  StreamSubscription<List<ConnectivityResult>>? listenConnectivity(
    void Function(String label, bool isOnline) onChanged,
  ) {
    try {
      return _connectivity.onConnectivityChanged.listen(
        (results) {
          final label = _mapConnectivity(results);
          final online = !results.contains(ConnectivityResult.none);
          onChanged(label, online);
        },
        onError: (_) {},
      );
    } catch (_) {
      return null;
    }
  }

  String _mapConnectivity(List<ConnectivityResult> results) {
    if (results.contains(ConnectivityResult.wifi)) return 'Wi-Fi activo';
    if (results.contains(ConnectivityResult.mobile)) return 'Datos móviles (4G/5G)';
    if (results.contains(ConnectivityResult.ethernet)) return 'Ethernet';
    if (results.contains(ConnectivityResult.none)) return 'Sin red (Modo Offline)';
    return 'Conectado';
  }

  StreamSubscription<AccelerometerEvent>? listenDeviceStability(
    void Function(bool isStable, double deltaG) onReading,
  ) {
    try {
      return accelerometerEventStream().listen(
        (event) {
          final magnitude = math.sqrt(
            event.x * event.x + event.y * event.y + event.z * event.z,
          );
          final delta = (magnitude - 9.81).abs();
          onReading(delta < 3.2, delta);
        },
        onError: (_) {},
      );
    } catch (_) {
      return null;
    }
  }

  Future<(bool ok, String message)> authenticateBiometrics() async {
    try {
      final supported = await _localAuth.isDeviceSupported();
      final canCheck = await _localAuth.canCheckBiometrics;
      if (!supported || !canCheck) {
        return (
          false,
          'Este dispositivo no tiene huella/biometría configurada en el sistema operativo.'
        );
      }
      final authenticated = await _localAuth.authenticate(
        localizedReason: 'Verifica tu identidad biométrica de Operador de Biblioteca',
        options: const AuthenticationOptions(
          biometricOnly: false,
          stickyAuth: true,
        ),
      );
      if (authenticated) {
        await vibrateSuccess();
        return (true, 'Identidad biométrica verificada correctamente.');
      }
      return (false, 'Verificación biométrica cancelada.');
    } catch (e) {
      return (false, 'Biometría no disponible: $e');
    }
  }

  Future<(CheckpointLocation? location, String message)> captureGpsCheckpoint() async {
    try {
      final serviceEnabled = await Geolocator.isLocationServiceEnabled();
      if (!serviceEnabled) {
        return (null, 'Activa el GPS / Ubicación del dispositivo.');
      }

      var permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied) {
        permission = await Geolocator.requestPermission();
      }
      if (permission == LocationPermission.denied ||
          permission == LocationPermission.deniedForever) {
        return (null, 'Permiso de GPS denegado por el usuario.');
      }

      final pos = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(
          accuracy: LocationAccuracy.high,
          timeLimit: Duration(seconds: 10),
        ),
      );
      await vibrateLight();
      final loc = CheckpointLocation(
        latitude: pos.latitude,
        longitude: pos.longitude,
        accuracyMeters: pos.accuracy,
        capturedAt: DateTime.now(),
      );
      return (loc, 'Punto de control GPS registrado: ${loc.formatted}');
    } catch (e) {
      return (null, 'No se pudo obtener ubicación GPS: $e');
    }
  }

  Future<void> vibrateLight() async {
    try {
      await HapticFeedback.lightImpact();
    } catch (_) {}
  }

  Future<void> vibrateSuccess() async {
    try {
      await HapticFeedback.mediumImpact();
    } catch (_) {}
  }

  Future<void> vibrateAlert() async {
    try {
      await HapticFeedback.heavyImpact();
    } catch (_) {}
  }
}
