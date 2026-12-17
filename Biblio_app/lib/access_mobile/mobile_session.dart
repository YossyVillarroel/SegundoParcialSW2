import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:flutter_appauth/flutter_appauth.dart';
import 'access_operation.dart';

class MobileSession implements AccessSession {
  static const keycloak = String.fromEnvironment('KEYCLOAK_URL');
  static const nest = String.fromEnvironment('NESTJS_URL');
  static const clientId = 'biblioteca-mobile';
  static const callback = 'bo.biblioteca.operador:/oauthredirect';
  final FlutterAppAuth _auth = const FlutterAppAuth();
  String? _access, _refresh, _id;
  DateTime? _expires;
  String? _owner;
  @override
  String? get owner => _owner;
  bool get active => _access != null;

  static String? configurationError() {
    for (final value in [keycloak, nest]) {
      final uri = Uri.tryParse(value);
      if (uri == null || !uri.hasAuthority || uri.userInfo.isNotEmpty ||
          uri.query.isNotEmpty || uri.fragment.isNotEmpty ||
          !['https', if (kDebugMode) 'http'].contains(uri.scheme)) {
        return 'Define KEYCLOAK_URL y NESTJS_URL sin credenciales ni barra final. HTTP solo se admite en debug.';
      }
      if (value.endsWith('/')) return 'Las URLs no deben terminar en /.';
    }
    return null;
  }

  AuthorizationServiceConfiguration get _config => AuthorizationServiceConfiguration(
    authorizationEndpoint: '$keycloak/realms/biblioteca/protocol/openid-connect/auth',
    tokenEndpoint: '$keycloak/realms/biblioteca/protocol/openid-connect/token',
    endSessionEndpoint: '$keycloak/realms/biblioteca/protocol/openid-connect/logout',
  );

  void _accept(String? access, String? refresh, String? id, DateTime? expires, {String? expectedOwner}) {
    if (access == null) throw StateError('Keycloak no devolvió un token de acceso.');
    final claims = jsonDecode(utf8.decode(base64Url.decode(base64Url.normalize(access.split('.')[1])))) as Map<String, dynamic>;
    final roles = (claims['realm_access'] as Map<String, dynamic>?)?['roles'] as List<dynamic>? ?? [];
    // Solo controla la interfaz: NestJS verifica firma, issuer, audience y rol.
    if (!roles.contains('OPERADOR')) throw StateError('Esta aplicación requiere el rol OPERADOR.');
    final subject = claims['sub'];
    final issuer = claims['iss'];
    if (subject is! String || subject.isEmpty || issuer is! String || issuer.isEmpty) {
      throw StateError('La sesion no contiene un identificador estable de cuenta.');
    }
    final account = jsonEncode([issuer, subject]);
    if (expectedOwner != null && account != expectedOwner) throw StateError('La identidad de la sesion cambio. Inicia sesion nuevamente.');
    _owner = account;
    _access = access; _refresh = refresh; _id = id; _expires = expires;
  }

  Future<void> login() async {
    // Un cambio/cancelacion de cuenta no debe enviar con el token de la cuenta anterior.
    _access = null; _refresh = null; _id = null; _expires = null; _owner = null;
    final result = await _auth.authorizeAndExchangeCode(AuthorizationTokenRequest(
      clientId, callback, serviceConfiguration: _config,
      scopes: ['openid', 'profile'], allowInsecureConnections: kDebugMode,
      promptValues: ['select_account'],
    ));
    if (result == null) throw StateError('Inicio de sesión cancelado.');
    _accept(result.accessToken, result.refreshToken, result.idToken, result.accessTokenExpirationDateTime);
  }

  Future<String> token() async {
    if (_access == null) throw StateError('Inicia sesión como OPERADOR.');
    if (_expires == null || DateTime.now().add(const Duration(seconds: 30)).isAfter(_expires!)) {
      try {
        final result = await _auth.token(TokenRequest(clientId, callback,
          refreshToken: _refresh, serviceConfiguration: _config,
          allowInsecureConnections: kDebugMode));
        if (result == null) throw StateError('Sesión vencida.');
        _accept(result.accessToken, result.refreshToken ?? _refresh, result.idToken ?? _id, result.accessTokenExpirationDateTime, expectedOwner: _owner);
      } catch (_) {
        // Una caida de red no borra la sesion en memoria ni la cola persistida.
        throw StateError('No se pudo renovar la sesion. Reconecta o vuelve a iniciar sesion.');
      }
    }
    return _access!;
  }

  @override
  Future<AccessAuthorization> authorize() async {
    final access = await token();
    final account = _owner;
    if (account == null) throw StateError('Inicia sesion como OPERADOR.');
    return AccessAuthorization(account, access);
  }

  Future<void> logout() async {
    final id = _id;
    _access = null; _refresh = null; _id = null; _expires = null; _owner = null;
    if (id != null) await _auth.endSession(EndSessionRequest(
      idTokenHint: id, postLogoutRedirectUrl: callback,
      serviceConfiguration: _config, allowInsecureConnections: kDebugMode));
  }
}
