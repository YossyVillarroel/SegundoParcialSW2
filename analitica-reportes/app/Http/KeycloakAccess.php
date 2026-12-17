<?php
namespace App\Http;
use Closure;
use Firebase\JWT\JWT;
use Firebase\JWT\JWK;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;
class KeycloakAccess {
    public function handle(Request $request, Closure $next) {
        $token = $request->bearerToken();
        if (!$token) return response()->json(['error'=>'Sesion requerida'],401);
        try {
            $keys = Http::timeout(5)->get(config('analytics.jwks'))->throw()->json();
            $claims = JWT::decode($token, JWK::parseKeySet($keys, 'RS256'));
            $audience = (array)($claims->aud ?? []);
            if (($claims->iss ?? null) !== config('analytics.issuer') ||
                !in_array(config('analytics.audience'), $audience, true) ||
                !isset($claims->exp, $claims->iat) || $claims->exp <= time() || $claims->iat > time()+30) {
                throw new \RuntimeException();
            }
        } catch (\Throwable) { return response()->json(['error'=>'Token no valido'],401); }
        $roles = (array)($claims->realm_access->roles ?? []);
        if (!array_intersect(['ADMINISTRADOR','OPERADOR'], $roles)) return response()->json(['error'=>'Rol insuficiente'],403);
        return $next($request);
    }
}
