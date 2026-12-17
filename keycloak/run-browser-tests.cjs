// Redacta datos sensibles tambien si el navegador informa un error de login.
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const root = path.resolve(__dirname, '..');
const front = path.join(root, 'biblioteca-front');
const secrets = fs.readFileSync(path.join(root, '.env.keycloak'), 'utf8').split(/\r?\n/)
  .filter(l => l && !l.startsWith('#')).map(l => l.slice(l.indexOf('=') + 1)).filter(Boolean);
const result = cp.spawnSync(process.execPath, [path.join(front, 'node_modules/@playwright/test/cli.js'), 'test', ...process.argv.slice(2)],
  { cwd: front, encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });
let output = (result.stdout || '') + (result.stderr || '');
for (const secret of secrets) output = output.split(secret).join('<REDACTED>');
output = output.replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '<REDACTED_TOKEN>');
output = output.replace(/data:image\/[^;]+;base64,[A-Za-z0-9+/=]+/g, '<REDACTED_QR_IMAGE>');
console.log(output);
process.exitCode = result.status ?? 1;
