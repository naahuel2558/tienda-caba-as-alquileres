import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('administración, solapamientos y datos privados', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cabanas-api-'));
  process.env.DATA_DIR = dataDir;
  process.env.NODE_ENV = 'test';
  const { db, uploadDir } = await import('./db.js');
  const { app } = await import('./app.js');
  const password = 'clave-de-prueba-segura';
  const salt = crypto.randomBytes(16).toString('hex');
  db.prepare('INSERT INTO users(email,name,password_hash) VALUES (?,?,?)')
    .run('admin@example.test', 'Administrador', `${salt}:${crypto.scryptSync(password, salt, 64).toString('hex')}`);
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  let csrf = '';
  async function call(route, method = 'GET', body, authorized = false) {
    const response = await fetch(`${base}${route}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(authorized ? { Cookie: cookie, 'X-CSRF-Token': csrf } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, body: await response.json(), response };
  }

  try {
    assert.equal((await call('/api/admin/cabins')).status, 401);
    const login = await call('/api/admin/login', 'POST', { email: 'admin@example.test', password });
    assert.equal(login.status, 200);
    cookie = login.response.headers.get('set-cookie').split(';')[0];
    csrf = login.body.csrfToken;
    const cabin = await call('/api/admin/cabins', 'POST', {
      slug: 'casa-demo', name: 'Casa demo', capacity: 4, published: true,
    }, true);
    assert.equal(cabin.status, 201);
    const id = cabin.body.id;

    const first = await call('/api/admin/occupancy', 'POST', {
      cabin_id: id, start_date: '2027-01-01', end_date: '2027-01-05',
      kind: 'reservation', status: 'confirmed', private_note: 'Dato privado',
    }, true);
    assert.equal(first.status, 201);
    const overlap = await call('/api/admin/occupancy', 'POST', {
      cabin_id: id, start_date: '2027-01-04', end_date: '2027-01-07',
      kind: 'reservation', status: 'confirmed',
    }, true);
    assert.equal(overlap.status, 409);
    const contiguous = await call('/api/admin/occupancy', 'POST', {
      cabin_id: id, start_date: '2027-01-05', end_date: '2027-01-07',
      kind: 'reservation', status: 'confirmed',
    }, true);
    assert.equal(contiguous.status, 201);

    const note = await call('/api/admin/notes', 'POST', {
      cabin_id: id, text: 'Revisar calefón', category: 'maintenance',
    }, true);
    assert.equal(note.status, 201);
    const publicCabin = await call('/api/cabins/casa-demo');
    const publicOccupancy = await call(`/api/cabins/${id}/occupancy`);
    assert.equal(publicCabin.status, 200);
    assert.equal(publicOccupancy.status, 200);
    assert.deepEqual(publicOccupancy.body, [
      { start_date: '2027-01-01', end_date: '2027-01-05' },
      { start_date: '2027-01-05', end_date: '2027-01-07' },
    ]);
    assert.equal(JSON.stringify(publicCabin.body).includes('Revisar calefón'), false);
    assert.equal(JSON.stringify(publicOccupancy.body).includes('Dato privado'), false);
    assert.equal((await call('/api/admin/notes')).status, 401);
    assert.equal((await call('/api/admin/notes', 'POST', { cabin_id: id, text: 'Sin token' }, false)).status, 401);

    const draft = await call('/api/admin/cabins', 'POST', {
      slug: 'borrador', name: 'Borrador', capacity: 2, published: false,
    }, true);
    assert.equal(draft.status, 201);
    const filename = '00000000-0000-0000-0000-000000000000.jpg';
    fs.writeFileSync(path.join(uploadDir, filename), Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
    db.prepare('INSERT INTO photos(cabin_id,filename,alt) VALUES (?,?,?)').run(draft.body.id, filename, 'Foto de prueba');
    assert.equal((await fetch(`${base}/uploads/${filename}`)).status, 404);
    assert.equal((await fetch(`${base}/uploads/${filename}`, { headers: { Cookie: cookie } })).status, 200);
    assert.equal((await call(`/api/admin/cabins/${draft.body.id}`, 'PUT', { published: true }, true)).status, 200);
    assert.equal((await fetch(`${base}/uploads/${filename}`)).status, 200);

    const changedPassword = 'otra-clave-de-prueba-segura';
    assert.equal((await call('/api/admin/password', 'PUT', {
      current_password: 'incorrecta', new_password: changedPassword,
    }, true)).status, 403);
    assert.equal((await call('/api/admin/password', 'PUT', {
      current_password: password, new_password: changedPassword,
    }, true)).status, 200);
    assert.equal((await call('/api/admin/notes', 'GET', undefined, true)).status, 401);
    assert.equal((await call('/api/admin/login', 'POST', { email: 'admin@example.test', password })).status, 401);
    assert.equal((await call('/api/admin/login', 'POST', { email: 'admin@example.test', password: changedPassword })).status, 200);
  } finally {
    await new Promise(resolve => server.close(resolve));
    db.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
