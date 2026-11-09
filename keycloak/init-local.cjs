// Genera credenciales locales sin imprimirlas ni sobrescribir configuracion existente.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const target = path.resolve(__dirname, '..', '.env.keycloak');
if (!fs.existsSync(target)) {
  const password = () => crypto.randomBytes(32).toString('base64url');
  fs.writeFileSync(target, [
    'KEYCLOAK_BOOTSTRAP_ADMIN=bootstrap-' + crypto.randomBytes(6).toString('hex'),
    'KEYCLOAK_BOOTSTRAP_PASSWORD=' + password(),
    'KEYCLOAK_TEST_ADMIN_PASSWORD=' + password(),
    'KEYCLOAK_TEST_OPERATOR_PASSWORD=' + password(),
    ''
  ].join('\n'), { flag: 'wx', mode: 0o600 });
}
console.log('Configuracion local disponible en .env.keycloak (ignorada por Git).');
