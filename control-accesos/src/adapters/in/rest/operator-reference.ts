// Los clientes locales pueden omitir sub. sid es una referencia de sesion firmada,
// no una credencial ni una afirmacion de identidad de cuenta.
export function operatorReference(payload: { sub?: unknown; sid?: unknown }): string | undefined {
  if (typeof payload.sub === 'string' && payload.sub.length) return payload.sub;
  if (typeof payload.sid === 'string' && payload.sid.length) return 'sesion:' + payload.sid;
  return undefined;
}
