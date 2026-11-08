// lib/services/groq_ocr_service.dart

import 'dart:convert';
import 'dart:io';
import 'package:http/http.dart' as http;
import '../config/groq_config.dart';
import '../models/student_id_data.dart';

/// Servicio para procesar carnets estudiantiles usando Groq Vision API
class GroqOcrService {
  /// Procesa una imagen de carnet estudiantil y extrae los datos
  Future<StudentIdData> processStudentId(File imageFile) async {
    if (!GroqConfig.isConfigured) {
      return StudentIdData.error(GroqConfig.unavailableMessage);
    }

    try {
      // Validar archivo
      _validateImageFile(imageFile);

      // Convertir imagen a base64
      final imageBase64 = await _convertImageToBase64(imageFile);

      // Llamar a Groq Vision API
      final extractedData = await _analyzeImageWithGroq(imageBase64);

      return extractedData;
    } catch (e) {
      print('❌ Error procesando carnet: $e');
      return StudentIdData.error(e.toString());
    }
  }

  /// Valida el archivo de imagen
  void _validateImageFile(File file) {
    if (!file.existsSync()) {
      throw Exception('El archivo no existe');
    }

    final fileSize = file.lengthSync();
    if (fileSize > GroqConfig.maxImageSize) {
      throw Exception(
          'La imagen es demasiado grande. Máximo: ${GroqConfig.maxImageSize ~/ (1024 * 1024)}MB');
    }

    // Validar extensión
    final extension = file.path.split('.').last.toLowerCase();
    final validExtensions = ['jpg', 'jpeg', 'png', 'webp'];
    if (!validExtensions.contains(extension)) {
      throw Exception('Formato no soportado. Use: JPG, PNG o WebP');
    }
  }

  /// Convierte la imagen a base64
  Future<String> _convertImageToBase64(File file) async {
    try {
      final bytes = await file.readAsBytes();
      return base64Encode(bytes);
    } catch (e) {
      throw Exception('Error al leer la imagen: $e');
    }
  }

  /// Analiza la imagen con Groq Vision API
  Future<StudentIdData> _analyzeImageWithGroq(String imageBase64) async {
    try {
      print('🤖 Enviando imagen a Groq Vision...');

      final prompt = _buildVisionPrompt();

      final requestBody = {
        'model': GroqConfig.model,
        'messages': [
          {
            'role': 'user',
            'content': [
              {'type': 'text', 'text': prompt},
              {
                'type': 'image_url',
                'image_url': {'url': 'data:image/jpeg;base64,$imageBase64'}
              }
            ]
          }
        ],
        'temperature': 0.1,
        'max_tokens': 1000,
      };

      final response = await http
          .post(
            Uri.parse(GroqConfig.apiUrl),
            headers: {
              'Authorization': 'Bearer ${GroqConfig.apiKey}',
              'Content-Type': 'application/json',
            },
            body: jsonEncode(requestBody),
          )
          .timeout(GroqConfig.requestTimeout);

      if (response.statusCode != 200) {
        throw Exception(
            'Error de Groq API: ${response.statusCode} - ${response.body}');
      }

      final data = jsonDecode(response.body);
      final content = data['choices']?[0]?['message']?['content'] ?? '';

      print('✅ Respuesta de Groq recibida');

      return _parseGroqResponse(content);
    } catch (e) {
      print('❌ Error en Groq API: $e');
      throw Exception('Error al procesar la imagen con IA: $e');
    }
  }

  /// Construye el prompt para Groq Vision
  String _buildVisionPrompt() {
    return '''
Analiza esta imagen de carnet estudiantil universitario y extrae la siguiente información:

CAMPOS A EXTRAER:
1. Nombre Completo del estudiante
2. Registro Universitario (código de 9 dígitos)
3. Número de Documento (CI o cédula de identidad)

INSTRUCCIONES:
- Extrae SOLO la información solicitada
- El Registro Universitario debe ser un código numérico de 9 dígitos
- Si no puedes identificar algún campo claramente, omítelo
- Devuelve SOLO un JSON válido sin explicaciones adicionales

FORMATO DE RESPUESTA (JSON):
{
  "nombreCompleto": "Nombre completo del estudiante",
  "registroUniversitario": "123456789",
  "numeroDocumento": "12345678"
}

Si la imagen NO es un carnet estudiantil o no puedes extraer los datos, devuelve:
{
  "error": "No se pudo procesar el carnet estudiantil"
}

Analiza la imagen y devuelve SOLO el JSON.
'''.trim();
  }

  /// Parsea la respuesta de Groq
  StudentIdData _parseGroqResponse(String responseText) {
    try {
      // Limpiar respuesta si contiene texto adicional
      final jsonMatch = RegExp(r'\{[\s\S]*\}').firstMatch(responseText);
      if (jsonMatch == null) {
        throw Exception('No se encontró JSON en la respuesta');
      }

      final jsonText = jsonMatch.group(0)!;
      final data = jsonDecode(jsonText) as Map<String, dynamic>;

      // Verificar si hay error
      if (data.containsKey('error')) {
        return StudentIdData.error(data['error'] as String);
      }

      // Extraer campos
      final nombreCompleto = data['nombreCompleto'] as String?;
      final registroUniversitario = data['registroUniversitario'] as String?;
      final numeroDocumento = data['numeroDocumento'] as String?;

      // Validar que al menos tengamos nombre y registro
      if (nombreCompleto == null || nombreCompleto.isEmpty) {
        return StudentIdData.error(
            'No se pudo extraer el nombre del carnet');
      }

      if (registroUniversitario == null || registroUniversitario.isEmpty) {
        return StudentIdData.error(
            'No se pudo extraer el registro universitario');
      }

      return StudentIdData.success(
        nombreCompleto: nombreCompleto,
        registroUniversitario: registroUniversitario,
        numeroDocumento: numeroDocumento,
      );
    } catch (e) {
      print('❌ Error parseando respuesta: $e');
      return StudentIdData.error('Error al procesar la respuesta de IA');
    }
  }
}
