import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:image_picker/image_picker.dart';
import '../services/groq_ocr_service.dart';
import 'mobile_session.dart';

class MobileAiTab extends StatefulWidget {
  const MobileAiTab({super.key, required this.session});
  final MobileSession session;

  static String resolveAgentBaseUrl() {
    const explicit = String.fromEnvironment('AGENT_URL');
    if (explicit.isNotEmpty) return explicit.replaceAll(RegExp(r'/+$'), '');
    const nest = MobileSession.nest;
    final uri = Uri.tryParse(nest);
    if (uri != null && uri.hasAuthority) {
      if (uri.host == 'localhost' || uri.host == '127.0.0.1' || uri.host == '10.0.2.2') {
        return '${uri.scheme}://${uri.host}:3005';
      }
      // En despliegue Cloud con Caddy mismo origen (https://<PUBLIC_DOMAIN>)
      return '${uri.scheme}://${uri.authority}';
    }
    return 'http://localhost:3005';
  }

  @override
  State<MobileAiTab> createState() => _MobileAiTabState();
}

class _MobileAiTabState extends State<MobileAiTab> {
  final TextEditingController _promptCtrl = TextEditingController();
  final ImagePicker _picker = ImagePicker();
  final GroqOcrService _groqOcr = GroqOcrService();

  bool _loadingChat = false;
  bool _loadingOcr = false;
  String? _aiReply;
  List<String> _toolsUsed = [];
  String? _ocrResultText;
  String? _errorText;

  static const _quickQuestions = [
    '¿Cuál es la ocupación actual en sala?',
    '¿Qué libros hay disponibles ahora?',
    '¿Cuántos préstamos vencidos existen?'
  ];

  Future<void> _askAssistant([String? preset]) async {
    final question = (preset ?? _promptCtrl.text).trim();
    if (question.isEmpty || _loadingChat) return;
    if (!widget.session.active) {
      setState(() => _errorText = 'Inicia sesión con Keycloak en la pestaña Escáner QR primero.');
      return;
    }

    setState(() {
      _loadingChat = true;
      _errorText = null;
      if (preset == null) _promptCtrl.clear();
    });

    try {
      final token = await widget.session.token();
      final base = MobileAiTab.resolveAgentBaseUrl();
      final response = await http
          .post(
            Uri.parse('$base/api/agente/asistente-movil'),
            headers: {
              'Authorization': 'Bearer $token',
              'Content-Type': 'application/json',
            },
            body: jsonEncode({'message': question}),
          )
          .timeout(const Duration(seconds: 25));

      final body = jsonDecode(response.body) as Map<String, dynamic>;
      if (response.statusCode != 200) {
        throw StateError(body['error']?.toString() ?? 'Error HTTP ${response.statusCode}');
      }

      if (!mounted) return;
      setState(() {
        _aiReply = body['reply']?.toString() ?? 'Sin respuesta.';
        _toolsUsed = (body['toolsUsed'] as List<dynamic>? ?? [])
            .map((e) => e.toString())
            .toList();
      });
    } catch (e) {
      if (mounted) {
        setState(() => _errorText = 'No se pudo consultar al Asistente IA: $e');
      }
    } finally {
      if (mounted) setState(() => _loadingChat = false);
    }
  }

  Future<void> _scanStudentIdWithAi(ImageSource source) async {
    if (_loadingOcr) return;
    setState(() {
      _loadingOcr = true;
      _errorText = null;
      _ocrResultText = null;
    });

    try {
      final picked = await _picker.pickImage(
        source: source,
        maxWidth: 1400,
        imageQuality: 85,
      );
      if (picked == null) {
        setState(() => _loadingOcr = false);
        return;
      }

      final file = File(picked.path);

      // Si hay sesión Keycloak activa, usar Gemini Vision vía agente-mcp (misma API Key de la nube)
      if (widget.session.active) {
        final token = await widget.session.token();
        final bytes = await file.readAsBytes();
        final b64 = base64Encode(bytes);
        final base = MobileAiTab.resolveAgentBaseUrl();
        final res = await http
            .post(
              Uri.parse('$base/api/agente/ocr-carnet'),
              headers: {
                'Authorization': 'Bearer $token',
                'Content-Type': 'application/json',
              },
              body: jsonEncode({'imageBase64': b64, 'mimeType': 'image/jpeg'}),
            )
            .timeout(const Duration(seconds: 25));

        if (res.statusCode == 200) {
          final parsed = jsonDecode(res.body) as Map<String, dynamic>;
          final datos = parsed['datosExtraidos'] as Map<String, dynamic>? ?? {};
          if (!mounted) return;
          setState(() {
            _ocrResultText =
                'Nombre: ${datos['nombreCompleto'] ?? 'No detectado'}\n'
                'Registro Univ.: ${datos['registroUniversitario'] ?? 'No detectado'}\n'
                'Documento CI: ${datos['numeroDocumento'] ?? 'No detectado'}';
          });
          return;
        }
      }

      // Respaldo con GroqOcrService local si GROQ_API_KEY fue provista
      final groqResult = await _groqOcr.processStudentId(file);
      if (!mounted) return;
      if (groqResult.extractedSuccessfully) {
        setState(() {
          _ocrResultText =
              'Nombre: ${groqResult.nombreCompleto}\n'
              'Registro Univ.: ${groqResult.registroUniversitario}\n'
              'Documento CI: ${groqResult.numeroDocumento ?? 'N/D'}';
        });
      } else {
        setState(() => _errorText = groqResult.errorMessage ?? 'Inicia sesión para usar Visión IA.');
      }
    } catch (e) {
      if (mounted) setState(() => _errorText = 'Error en Visión IA: $e');
    } finally {
      if (mounted) setState(() => _loadingOcr = false);
    }
  }

  @override
  void dispose() {
    _promptCtrl.dispose();
    super.dispose();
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
                  '1. Asistente IA Operativo (Gemini + MCP)',
                  style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                ),
                const SizedBox(height: 6),
                const Text(
                  'Consulta en lenguaje natural métricas reales de ocupación, accesos, libros y préstamos vía servidor MCP.',
                ),
                const SizedBox(height: 10),
                Wrap(
                  spacing: 8,
                  runSpacing: 6,
                  children: _quickQuestions
                      .map((q) => ActionChip(
                            label: Text(q),
                            onPressed: _loadingChat ? null : () => _askAssistant(q),
                          ))
                      .toList(),
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _promptCtrl,
                        decoration: const InputDecoration(
                          labelText: 'Pregunta al Asistente IA...',
                          border: OutlineInputBorder(),
                          isDense: true,
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    ElevatedButton(
                      onPressed: _loadingChat ? null : () => _askAssistant(),
                      child: const Text('Consultar'),
                    ),
                  ],
                ),
                if (_loadingChat) ...[
                  const SizedBox(height: 10),
                  const LinearProgressIndicator(),
                ],
                if (_aiReply != null) ...[
                  const SizedBox(height: 12),
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: Colors.teal.shade50,
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(_aiReply!),
                        if (_toolsUsed.isNotEmpty) ...[
                          const SizedBox(height: 6),
                          Text(
                            'Herramientas MCP: ${_toolsUsed.join(', ')}',
                            style: const TextStyle(fontSize: 12, fontStyle: FontStyle.italic),
                          ),
                        ],
                      ],
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  '2. Lector de Carnet Universitario con Visión IA',
                  style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                ),
                const SizedBox(height: 6),
                const Text(
                  'Extrae automáticamente Nombre, Registro Universitario y CI usando IA multimodal sobre una foto o imagen de galería.',
                ),
                const SizedBox(height: 10),
                Wrap(
                  spacing: 10,
                  children: [
                    ElevatedButton.icon(
                      onPressed: _loadingOcr ? null : () => _scanStudentIdWithAi(ImageSource.camera),
                      icon: const Icon(Icons.camera_alt),
                      label: const Text('Capturar Carnet'),
                    ),
                    OutlinedButton.icon(
                      onPressed: _loadingOcr ? null : () => _scanStudentIdWithAi(ImageSource.gallery),
                      icon: const Icon(Icons.photo_library),
                      label: const Text('Desde Galería'),
                    ),
                  ],
                ),
                if (_loadingOcr) ...[
                  const SizedBox(height: 10),
                  const LinearProgressIndicator(),
                ],
                if (_ocrResultText != null) ...[
                  const SizedBox(height: 12),
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: Colors.blue.shade50,
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Text(_ocrResultText!),
                  ),
                ],
              ],
            ),
          ),
        ),
        if (_errorText != null) ...[
          const SizedBox(height: 10),
          Text(_errorText!, style: const TextStyle(color: Colors.red)),
        ],
      ],
    );
  }
}
