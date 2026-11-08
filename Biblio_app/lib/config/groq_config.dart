// lib/config/groq_config.dart

/// Configuración para Groq Vision API
/// Utilizado para OCR de carnets estudiantiles
class GroqConfig {
  // Solo pruebas locales en debug. No incluir secretos en APK de distribucion.
  static const String _localApiKey = String.fromEnvironment(
    'GROQ_API_KEY',
    defaultValue: '',
  );
  static const bool _isDebug = !bool.fromEnvironment('dart.vm.product') &&
      !bool.fromEnvironment('dart.vm.profile');
  static const String apiKey = _isDebug ? _localApiKey : '';
  static bool get isConfigured => apiKey.trim().isNotEmpty;
  static const String unavailableMessage =
      'El escaneo de carnet no est? disponible. Vuelve al registro e ingresa tus datos manualmente.';
  
  // URL del endpoint de Groq
  static const String apiUrl = 'https://api.groq.com/openai/v1/chat/completions';
  
  // Modelo con soporte de visión
  static const String model = 'meta-llama/llama-4-scout-17b-16e-instruct';
  
  // Tamaño máximo de imagen (5MB)
  static const int maxImageSize = 5 * 1024 * 1024;
  
  // Formatos soportados
  static const List<String> supportedFormats = [
    'image/jpeg',
    'image/jpg',
    'image/png',
    'image/webp',
  ];
  
  // Timeout para requests
  static const Duration requestTimeout = Duration(seconds: 30);
}
