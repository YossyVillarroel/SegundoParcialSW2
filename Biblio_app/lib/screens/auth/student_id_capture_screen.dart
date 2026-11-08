// lib/screens/auth/student_id_capture_screen.dart

import 'dart:io';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import '../../config/groq_config.dart';
import '../../services/groq_ocr_service.dart';
import '../../models/student_id_data.dart';

/// Pantalla para capturar y procesar carnet estudiantil
class StudentIdCaptureScreen extends StatefulWidget {
  const StudentIdCaptureScreen({super.key});

  @override
  State<StudentIdCaptureScreen> createState() => _StudentIdCaptureScreenState();
}

class _StudentIdCaptureScreenState extends State<StudentIdCaptureScreen> {
  final ImagePicker _picker = ImagePicker();
  final GroqOcrService _ocrService = GroqOcrService();

  File? _selectedImage;
  bool _isProcessing = false;
  String? _errorMessage =
      GroqConfig.isConfigured ? null : GroqConfig.unavailableMessage;

  /// Captura foto con la cámara
  Future<void> _captureFromCamera() async {
    try {
      final XFile? photo = await _picker.pickImage(
        source: ImageSource.camera,
        maxWidth: 1920,
        maxHeight: 1080,
        imageQuality: 85,
      );

      if (photo != null) {
        setState(() {
          _selectedImage = File(photo.path);
          _errorMessage =
              GroqConfig.isConfigured ? null : GroqConfig.unavailableMessage;
        });
      }
    } catch (e) {
      setState(() {
        _errorMessage = 'Error al acceder a la cámara: $e';
      });
    }
  }

  /// Selecciona foto de la galería
  Future<void> _selectFromGallery() async {
    try {
      final XFile? image = await _picker.pickImage(
        source: ImageSource.gallery,
        maxWidth: 1920,
        maxHeight: 1080,
        imageQuality: 85,
      );

      if (image != null) {
        setState(() {
          _selectedImage = File(image.path);
          _errorMessage =
              GroqConfig.isConfigured ? null : GroqConfig.unavailableMessage;
        });
      }
    } catch (e) {
      setState(() {
        _errorMessage = 'Error al acceder a la galería: $e';
      });
    }
  }

  /// Procesa la imagen con OCR
  Future<void> _processImage() async {
    if (!GroqConfig.isConfigured) {
      setState(() {
        _errorMessage = GroqConfig.unavailableMessage;
      });
      return;
    }
    if (_selectedImage == null) return;

    setState(() {
      _isProcessing = true;
      _errorMessage =
              GroqConfig.isConfigured ? null : GroqConfig.unavailableMessage;
    });

    try {
      final result = await _ocrService.processStudentId(_selectedImage!);

      if (!mounted) return;

      if (result.extractedSuccessfully) {
        // Retornar datos extraídos a la pantalla anterior
        Navigator.of(context).pop(result);
      } else {
        setState(() {
          _errorMessage = result.errorMessage ?? 'Error al procesar el carnet';
          _isProcessing = false;
        });
      }
    } catch (e) {
      setState(() {
        _errorMessage = 'Error: $e';
        _isProcessing = false;
      });
    }
  }

  /// Reintentar captura
  void _retry() {
    setState(() {
      _selectedImage = null;
      _errorMessage =
          GroqConfig.isConfigured ? null : GroqConfig.unavailableMessage;
      _isProcessing = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Escanear Carnet Estudiantil'),
        backgroundColor: Colors.transparent,
        elevation: 0,
      ),
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(24.0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              // Instrucciones
              const Text(
                'Captura tu carnet estudiantil',
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontSize: 24,
                  fontWeight: FontWeight.bold,
                ),
              ),
              const SizedBox(height: 8),
              const Text(
                'Asegúrate de que el carnet esté bien iluminado y todos los datos sean legibles',
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontSize: 14,
                  color: Colors.grey,
                ),
              ),
              const SizedBox(height: 32),

              // Vista previa de imagen o placeholder
              Expanded(
                child: _selectedImage != null
                    ? _buildImagePreview()
                    : _buildPlaceholder(),
              ),

              const SizedBox(height: 24),

              // Mensaje de error
              if (_errorMessage != null) ...[
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: Colors.red.shade50,
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(color: Colors.red.shade200),
                  ),
                  child: Row(
                    children: [
                      Icon(Icons.error_outline, color: Colors.red.shade700),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          _errorMessage!,
                          style: TextStyle(color: Colors.red.shade700),
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 16),
              ],

              // Botones de acción
              if (_selectedImage == null) ...[
                // Botones de captura
                ElevatedButton.icon(
                  onPressed: _captureFromCamera,
                  icon: const Icon(Icons.camera_alt),
                  label: const Text('Tomar Foto'),
                  style: ElevatedButton.styleFrom(
                    padding: const EdgeInsets.symmetric(vertical: 16),
                  ),
                ),
                const SizedBox(height: 12),
                OutlinedButton.icon(
                  onPressed: _selectFromGallery,
                  icon: const Icon(Icons.photo_library),
                  label: const Text('Seleccionar de Galería'),
                  style: OutlinedButton.styleFrom(
                    padding: const EdgeInsets.symmetric(vertical: 16),
                  ),
                ),
              ] else ...[
                // Botones de procesamiento
                ElevatedButton(
                  onPressed: _isProcessing ? null : _processImage,
                  child: _isProcessing
                      ? const SizedBox(
                          height: 20,
                          width: 20,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : const Text('Procesar Carnet'),
                  style: ElevatedButton.styleFrom(
                    padding: const EdgeInsets.symmetric(vertical: 16),
                  ),
                ),
                const SizedBox(height: 12),
                OutlinedButton.icon(
                  onPressed: _isProcessing ? null : _retry,
                  icon: const Icon(Icons.refresh),
                  label: const Text('Tomar Otra Foto'),
                  style: OutlinedButton.styleFrom(
                    padding: const EdgeInsets.symmetric(vertical: 16),
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  /// Widget de vista previa de imagen
  Widget _buildImagePreview() {
    return Container(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: Colors.grey.shade300, width: 2),
      ),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(10),
        child: Image.file(
          _selectedImage!,
          fit: BoxFit.contain,
        ),
      ),
    );
  }

  /// Widget placeholder cuando no hay imagen
  Widget _buildPlaceholder() {
    return Container(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: Colors.grey.shade300, width: 2),
        color: Colors.grey.shade50,
      ),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Icon(
            Icons.badge_outlined,
            size: 80,
            color: Colors.grey.shade400,
          ),
          const SizedBox(height: 16),
          Text(
            'No hay imagen seleccionada',
            style: TextStyle(
              fontSize: 16,
              color: Colors.grey.shade600,
            ),
          ),
        ],
      ),
    );
  }
}
