import { test, expect, Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const env = Object.fromEntries(fs.readFileSync(path.resolve(__dirname, '../../.env.keycloak'), 'utf8')
  .split(/\r?\n/).filter(l => l && !l.startsWith('#')).map(l => {
    const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1)];
  }));
const endpoint = 'http://localhost:8082/graphql';
let memberId: string;
let adminToken: string;
const mutation = 'mutation($id: ID!, $habilitado: Boolean!) { cambiarHabilitacionMiembro(id: $id, habilitado: $habilitado) { id habilitado } }';

async function graphql(query: string, variables: object, token: string) {
  const response = await fetch(endpoint, { method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({ query, variables }) });
  return response.json();
}

test.beforeAll(async () => {
  const response = await fetch('http://localhost:8180/realms/biblioteca/protocol/openid-connect/token', {
    method: 'POST', body: new URLSearchParams({ grant_type: 'password', client_id: 'biblioteca-backend',
      username: 'admin.prueba', password: env['KEYCLOAK_TEST_ADMIN_PASSWORD'] }) });
  adminToken = (await response.json()).access_token;
  expect(!!adminToken).toBe(true);
  const result = await graphql('mutation($input: MiembroInput!) { crearMiembroSinAuth(input: $input) { id habilitado } }', {
    input: { nombre: 'PruebaOIDC', apellido: 'Navegador', direccion: 'Fixture temporal', telefono: '0000000',
      email: 'oidc-' + crypto.randomUUID() + '@example.invalid', password: crypto.randomBytes(24).toString('base64url') }
  }, adminToken);
  memberId = result.data?.crearMiembroSinAuth?.id;
  expect(!!memberId).toBe(true);
});

test.afterAll(async () => {
  if (memberId) {
    const result = await graphql('mutation($id: ID!) { eliminarMiembro(id: $id) }', { id: memberId }, adminToken);
    expect(result.data?.eliminarMiembro).toBe(true);
  }
});

async function signIn(page: Page, username: string, password: string) {
  page.on('dialog', dialog => dialog.accept());
  await page.goto('/login');
  await page.getByRole('button', { name: 'Ingresar con Keycloak' }).click();
  await page.locator('#username').waitFor();
  const authUrl = new URL(page.url());
  expect(authUrl.searchParams.get('client_id')).toBe('biblioteca-angular');
  expect(authUrl.searchParams.get('response_type')).toBe('code');
  expect(authUrl.searchParams.get('code_challenge_method')).toBe('S256');
  expect(!!authUrl.searchParams.get('code_challenge')).toBe(true);
  await page.locator('#username').fill(username);
  await page.locator('#password').fill(password);
  const request = page.waitForRequest(r => r.url() === endpoint &&
    (r.postData() || '').includes('ObtenerMiembros'));
  await page.locator('#kc-login').click();
  await expect(page).toHaveURL(/localhost:4200\/dashboard\/miembros/);
  const observed = await request;
  console.log('GraphQL observado en Chrome: ' + observed.url());
  const header = observed.headers()['authorization'];
  expect(!!header?.startsWith('Bearer ')).toBe(true);
  expect(await page.evaluate(() => localStorage.getItem('token'))).toBeNull();
  await expect(page.locator('tr[data-member-id="' + memberId + '"]')).toBeVisible();
  return header.slice(7);
}

async function logoutProtectsPanel(page: Page) {
  await page.getByRole('button', { name: /Cerrar Sesi/ }).click();
  await expect(page).toHaveURL(/localhost:4200\/login/);
  await expect(page.getByRole('button', { name: 'Ingresar con Keycloak' })).toBeVisible();
  await page.goto('/dashboard/miembros');
  await expect(page).toHaveURL(/localhost:4200\/login/);
  await expect(page.locator('app-miembros')).toHaveCount(0);
}

test('ADMINISTRADOR: PKCE, cambio persistente, recarga y cierre de sesion', async ({ page }) => {
  await signIn(page, 'admin.prueba', env['KEYCLOAK_TEST_ADMIN_PASSWORD']);
  const row = page.locator('tr[data-member-id="' + memberId + '"]');
  await expect(row.locator('.mat-column-habilitado')).toHaveText('Deshabilitado');
  await row.getByRole('button', { name: 'Habilitar', exact: true }).click();
  await expect(row.locator('.mat-column-habilitado')).toHaveText('Habilitado');
  await page.reload();
  await expect(row.locator('.mat-column-habilitado')).toHaveText('Habilitado');
  // El fixture se creo deshabilitado: restaurar ese estado antes de terminar.
  await row.getByRole('button', { name: 'Deshabilitar', exact: true }).click();
  await expect(row.locator('.mat-column-habilitado')).toHaveText('Deshabilitado');
  await page.reload();
  await expect(row.locator('.mat-column-habilitado')).toHaveText('Deshabilitado');
  await logoutProtectsPanel(page);
});

test('OPERADOR: listado sin accion, mutation directa rechazada y sesion protegida', async ({ page, request }) => {
  const token = await signIn(page, 'operador.prueba', env['KEYCLOAK_TEST_OPERATOR_PASSWORD']);
  await page.reload();
  const row = page.locator('tr[data-member-id="' + memberId + '"]');
  await expect(row).toBeVisible();
  await expect(page.getByRole('button', { name: /^(Habilitar|Deshabilitar)$/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Emitir o reemplazar QR', exact: true })).toHaveCount(0);
  const readState = async () => {
    const result = await graphql('query($id: ID!) { miembro(id: $id) { habilitado } }', { id: memberId }, token);
    expect(typeof result.data?.miembro?.habilitado).toBe('boolean');
    return result.data.miembro.habilitado;
  };
  const before = await readState();
  const denied = await request.post(endpoint, { headers: { Authorization: 'Bearer ' + token },
    data: { query: mutation, variables: { id: memberId, habilitado: !before } } });
  const result = await denied.json();
  expect(!!result.errors?.length).toBe(true);
  expect(await readState()).toBe(before);
  await logoutProtectsPanel(page);
});
