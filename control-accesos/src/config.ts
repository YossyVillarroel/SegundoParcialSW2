export function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error('Falta configuracion requerida: ' + name);
  return value;
}
