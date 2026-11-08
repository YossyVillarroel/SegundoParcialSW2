// lib/models/student_id_data.dart

/// Modelo para datos extraídos del carnet estudiantil mediante OCR
class StudentIdData {
  final String? nombreCompleto;
  final String? registroUniversitario;
  final String? numeroDocumento;
  final bool extractedSuccessfully;
  final String? errorMessage;

  StudentIdData({
    this.nombreCompleto,
    this.registroUniversitario,
    this.numeroDocumento,
    this.extractedSuccessfully = false,
    this.errorMessage,
  });

  /// Constructor para caso de éxito
  factory StudentIdData.success({
    required String nombreCompleto,
    required String registroUniversitario,
    String? numeroDocumento,
  }) {
    return StudentIdData(
      nombreCompleto: nombreCompleto,
      registroUniversitario: registroUniversitario,
      numeroDocumento: numeroDocumento,
      extractedSuccessfully: true,
    );
  }

  /// Constructor para caso de error
  factory StudentIdData.error(String message) {
    return StudentIdData(
      extractedSuccessfully: false,
      errorMessage: message,
    );
  }

  /// Divide el nombre completo en nombre y apellido
  /// Asume que el primer token es el nombre y el resto es apellido
  Map<String, String> splitNombreCompleto() {
    if (nombreCompleto == null || nombreCompleto!.trim().isEmpty) {
      return {'nombre': '', 'apellido': ''};
    }

    final parts = nombreCompleto!.trim().split(' ');
    if (parts.length == 1) {
      return {'nombre': parts[0], 'apellido': ''};
    }

    return {
      'nombre': parts[0],
      'apellido': parts.sublist(1).join(' '),
    };
  }

  /// Valida que el registro universitario tenga 9 dígitos
  bool isRegistroValid() {
    if (registroUniversitario == null) return false;
    final cleaned = registroUniversitario!.replaceAll(RegExp(r'\D'), '');
    return cleaned.length == 9;
  }

  /// Obtiene el registro limpio (solo dígitos)
  String? getCleanedRegistro() {
    if (registroUniversitario == null) return null;
    return registroUniversitario!.replaceAll(RegExp(r'\D'), '');
  }

  @override
  String toString() {
    return 'StudentIdData(nombreCompleto: $nombreCompleto, '
        'registroUniversitario: $registroUniversitario, '
        'numeroDocumento: $numeroDocumento, '
        'extractedSuccessfully: $extractedSuccessfully, '
        'errorMessage: $errorMessage)';
  }
}
