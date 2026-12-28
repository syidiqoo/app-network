import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createNettopoServer, MAX_PROJECT_BYTES } from './app.mjs';

const sample = { format: 'nettopo', version: 1, name: 'Office LAN', nodes: [], edges: [] };
const jsonHeaders = { 'content-type': 'application/json' };

function sessionCookie(response) {
  const raw = response.headers.get('set-cookie') ?? '';
  const match = raw.match(/nettopo_session=[^;]+/);
  return match ? match[0] : '';
}

async function login(base, username, password) {
  return fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ username, password }),
  });
}

async function setupServer(t) {
  const root = await mkdtemp(join(tmpdir(), 'nettopo-server-'));
  const distDir = join(root, 'dist');
  const dataDir = join(root, 'data');
  await mkdir(distDir, { recursive: true });
  await writeFile(join(distDir, 'index.html'), '<!doctype html><title>NetTopo</title>');
  const server = createNettopoServer({ distDir, dataDir, adminUser: 'admin', adminPassword: 'admin1234' });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await rm(root, { recursive: true, force: true });
  });
  return { root, dataDir, base: `http://127.0.0.1:${server.address().port}` };
}

test('server requires login, shares projects with attribution, and manages users', async (t) => {
  const { root, dataDir, base } = await setupServer(t);

  const index = await fetch(`${base}/`);
  assert.equal(index.status, 200);
  assert.match(await index.text(), /NetTopo/);

  assert.equal((await fetch(`${base}/api/projects`)).status, 401);
  assert.equal((await fetch(`${base}/api/auth/me`)).status, 401);
  assert.equal((await login(base, 'admin', 'wrong-pass')).status, 401);

  const adminLogin = await login(base, 'Admin', 'admin1234');
  assert.equal(adminLogin.status, 200);
  const adminBody = await adminLogin.json();
  assert.deepEqual({ username: adminBody.user.username, role: adminBody.user.role }, { username: 'admin', role: 'admin' });
  const adminCookie = sessionCookie(adminLogin);
  assert.ok(adminCookie.startsWith('nettopo_session='));
  assert.match(adminLogin.headers.get('set-cookie') ?? '', /HttpOnly/i);
  assert.match(adminLogin.headers.get('set-cookie') ?? '', /SameSite=Lax/i);
  const adminHeaders = { ...jsonHeaders, cookie: adminCookie };

  const usersRaw = await readFile(join(root, 'users.json'), 'utf8');
  assert.ok(!usersRaw.includes('admin1234'), 'admin password must not be stored in plaintext');
  assert.match(usersRaw, /"hash":/);

  const me = await fetch(`${base}/api/auth/me`, { headers: { cookie: adminCookie } });
  assert.equal(me.status, 200);
  assert.equal((await me.json()).user.username, 'admin');

  assert.deepEqual(await (await fetch(`${base}/api/projects`, { headers: adminHeaders })).json(), []);

  const create = await fetch(`${base}/api/projects`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify(sample),
  });
  assert.equal(create.status, 201);
  const created = await create.json();
  assert.match(created.id, /^office-lan-[a-f0-9]{8}$/);
  assert.equal(created.name, 'Office LAN');
  assert.equal(created.createdBy, 'admin');
  assert.equal(created.updatedBy, 'admin');
  assert.ok(created.updatedAt > 0 && created.size > 0);

  const stored = JSON.parse(await readFile(join(dataDir, `${created.id}.nettopo`), 'utf8'));
  assert.equal(stored.name, 'Office LAN');
  assert.equal(stored.createdBy, 'admin');
  assert.equal(stored.updatedBy, 'admin');

  const list = await (await fetch(`${base}/api/projects`, { headers: adminHeaders })).json();
  assert.equal(list.length, 1);
  assert.equal(list[0].id, created.id);
  assert.equal(list[0].createdBy, 'admin');
  assert.equal(list[0].updatedBy, 'admin');

  const loaded = await fetch(`${base}/api/projects/${created.id}`, { headers: adminHeaders });
  assert.equal(loaded.status, 200);
  assert.equal((await loaded.json()).name, 'Office LAN');

  const replaced = await fetch(`${base}/api/projects/${created.id}`, {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({ ...sample, name: 'Office LAN v2' }),
  });
  assert.equal(replaced.status, 200);
  assert.equal((await replaced.json()).name, 'Office LAN v2');

  const invalid = await fetch(`${base}/api/projects`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ format: 'wrong', version: 1, name: 'x', nodes: [], edges: [] }),
  });
  assert.equal(invalid.status, 400);

  const oversized = await fetch(`${base}/api/projects`, {
    method: 'POST',
    headers: adminHeaders,
    body: ' '.repeat(MAX_PROJECT_BYTES + 1),
  });
  assert.equal(oversized.status, 413);

  const traversal = await fetch(`${base}/api/projects/..%2Fsecret`, { headers: adminHeaders });
  assert.equal(traversal.status, 400);

  const crossOrigin = await fetch(`${base}/api/projects`, {
    method: 'POST',
    headers: { ...adminHeaders, origin: 'http://evil.example' },
    body: JSON.stringify(sample),
  });
  assert.equal(crossOrigin.status, 403);

  const missing = await fetch(`${base}/api/projects/missing-00000000`, {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify(sample),
  });
  assert.equal(missing.status, 404);

  // Admin creates a regular user who shares the workspace.
  const addUser = await fetch(`${base}/api/users`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ username: 'Budi', password: 'rahasia123', role: 'user' }),
  });
  assert.equal(addUser.status, 201);
  const budi = await addUser.json();
  assert.deepEqual({ username: budi.username, role: budi.role }, { username: 'budi', role: 'user' });
  assert.equal(budi.hash, undefined);

  const duplicate = await fetch(`${base}/api/users`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ username: 'budi', password: 'rahasia123', role: 'user' }),
  });
  assert.equal(duplicate.status, 409);

  const budiLogin = await login(base, 'budi', 'rahasia123');
  assert.equal(budiLogin.status, 200);
  let budiCookie = sessionCookie(budiLogin);
  const budiHeaders = { ...jsonHeaders, cookie: budiCookie };

  assert.equal((await fetch(`${base}/api/users`, { headers: budiHeaders })).status, 403);
  const budiList = await (await fetch(`${base}/api/projects`, { headers: budiHeaders })).json();
  assert.equal(budiList.length, 1);
  assert.equal(budiList[0].createdBy, 'admin');

  const budiReplace = await fetch(`${base}/api/projects/${created.id}`, {
    method: 'PUT',
    headers: budiHeaders,
    body: JSON.stringify({ ...sample, name: 'Office LAN v3' }),
  });
  assert.equal(budiReplace.status, 200);
  const budiMeta = await budiReplace.json();
  assert.equal(budiMeta.createdBy, 'admin');
  assert.equal(budiMeta.updatedBy, 'budi');
  const afterEdit = await (await fetch(`${base}/api/projects`, { headers: adminHeaders })).json();
  assert.equal(afterEdit[0].createdBy, 'admin');
  assert.equal(afterEdit[0].updatedBy, 'budi');

  // Guards.
  assert.equal(
    (await fetch(`${base}/api/users/admin`, {
      method: 'DELETE',
      headers: adminHeaders,
    })).status,
    400,
  );
  assert.equal(
    (await fetch(`${base}/api/users/admin`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({ role: 'user' }),
    })).status,
    400,
  );

  // Password reset invalidates the target user's sessions.
  const resetPassword = await fetch(`${base}/api/users/budi`, {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({ password: 'password456' }),
  });
  assert.equal(resetPassword.status, 200);
  assert.equal((await fetch(`${base}/api/projects`, { headers: budiHeaders })).status, 401);
  assert.equal((await login(base, 'budi', 'rahasia123')).status, 401);
  const budiRelogin = await login(base, 'budi', 'password456');
  assert.equal(budiRelogin.status, 200);
  budiCookie = sessionCookie(budiRelogin);

  // Role changes and deletion by admin.
  const promote = await fetch(`${base}/api/users/budi`, {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({ role: 'admin' }),
  });
  assert.equal(promote.status, 200);
  assert.equal((await promote.json()).role, 'admin');
  assert.equal((await fetch(`${base}/api/users`, { headers: { cookie: budiCookie } })).status, 200);
  const removeUser = await fetch(`${base}/api/users/budi`, { method: 'DELETE', headers: adminHeaders });
  assert.equal(removeUser.status, 204);
  assert.equal((await fetch(`${base}/api/users`, { headers: { cookie: budiCookie } })).status, 401);

  const removed = await fetch(`${base}/api/projects/${created.id}`, {
    method: 'DELETE',
    headers: adminHeaders,
  });
  assert.equal(removed.status, 204);
  assert.equal(
    (await fetch(`${base}/api/projects/${created.id}`, { headers: adminHeaders })).status,
    404,
  );
  assert.deepEqual(await (await fetch(`${base}/api/projects`, { headers: adminHeaders })).json(), []);

  const logout = await fetch(`${base}/api/auth/logout`, { method: 'POST', headers: adminHeaders });
  assert.equal(logout.status, 204);
  assert.equal((await fetch(`${base}/api/auth/me`, { headers: { cookie: adminCookie } })).status, 401);
});

test('login attempts are rate limited', async (t) => {
  const { base } = await setupServer(t);
  for (let attempt = 0; attempt < 5; attempt += 1) {
    assert.equal((await login(base, 'admin', 'not-the-password')).status, 401);
  }
  const blocked = await login(base, 'admin', 'admin1234');
  assert.equal(blocked.status, 429);
});
