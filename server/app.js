import express from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, uploadDir, audit } from './db.js';
import { validDate, validStay } from './logic.js';

const app = express();
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.PORT || 3000);
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  throw error;
}
function text(value, max = 1000) {
  if (typeof value !== 'string') fail(400, 'Se esperaba texto.');
  return value.trim().slice(0, max);
}
function optionalText(value, max = 1000) {
  return value == null ? '' : text(value, max);
}
function integer(value, fallback, min = 0, max = 1000000) {
  if (value == null || value === '') return fallback;
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || number > max) fail(400, 'Número inválido.');
  return number;
}
function id(value) {
  return integer(value, null, 1);
}
function bool(value, fallback = false) {
  return value == null ? fallback : value === true || value === 1 || value === '1';
}
function list(value) {
  if (value == null) return [];
  if (!Array.isArray(value) || value.length > 50) fail(400, 'Lista de servicios inválida.');
  return value.map((item) => text(item, 80));
}
function slug(value) {
  const normalized = text(value, 100).toLowerCase();
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(normalized)) fail(400, 'La URL de la cabaña debe usar letras minúsculas, números y guiones.');
  return normalized;
}
function parseCabin(body, existing = {}) {
  const data = { ...existing, ...body };
  const name = text(data.name || '', 120);
  if (!name) fail(400, 'El nombre es obligatorio.');
  const price = data.price_amount === '' || data.price_amount == null ? null : Number(data.price_amount);
  if (price !== null && (!Number.isFinite(price) || price < 0 || price > 1e12)) fail(400, 'Precio inválido.');
  return {
    slug: slug(data.slug), name,
    summary: optionalText(data.summary, 300),
    description: optionalText(data.description, 10000),
    capacity: integer(data.capacity, 1, 1, 1000),
    bedrooms: integer(data.bedrooms, 0, 0, 100),
    beds: integer(data.beds, 0, 0, 100),
    bathrooms: integer(data.bathrooms, 0, 0, 100),
    amenities: JSON.stringify(list(data.amenities)),
    rules: optionalText(data.rules, 4000),
    address: optionalText(data.address, 500),
    price_amount: price,
    price_unit: optionalText(data.price_unit || 'noche', 60),
    price_note: optionalText(data.price_note, 300),
    published: bool(data.published) ? 1 : 0,
    sort_order: integer(data.sort_order, 0, -1000000, 1000000),
  };
}
function site() {
  const row = db.prepare('SELECT * FROM site WHERE id = 1').get();
  return { ...row, show_prices: !!row.show_prices };
}
function photoRows(cabinId) {
  return db.prepare('SELECT id, filename, alt, sort_order, is_cover FROM photos WHERE cabin_id = ? ORDER BY is_cover DESC, sort_order, id').all(cabinId)
    .map(({ filename, is_cover, ...photo }) => ({ ...photo, is_cover: !!is_cover, url: `/uploads/${filename}` }));
}
function cabinRow(row, publicView = false) {
  if (!row) return null;
  const result = { ...row, amenities: JSON.parse(row.amenities), published: !!row.published, photos: photoRows(row.id) };
  if (publicView) {
    delete result.archived_at;
    if (!site().show_prices) {
      delete result.price_amount;
      delete result.price_unit;
      delete result.price_note;
    }
  }
  return result;
}
function getCabin(cabinId) {
  const row = db.prepare('SELECT * FROM cabins WHERE id = ?').get(cabinId);
  if (!row) fail(404, 'Cabaña no encontrada.');
  return row;
}
function writeAudit(req, action, entity, entityId) {
  audit(req.user.id, action, entity, entityId);
}

// Same-origin requests plus a session-bound token protect admin mutations.
app.use((req, _res, next) => {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
  const origin = req.get('origin');
  if (origin) {
    try { if (new URL(origin).host !== req.get('host')) return next(Object.assign(new Error('Origen no permitido.'), { status: 403 })); }
    catch { return next(Object.assign(new Error('Origen no permitido.'), { status: 403 })); }
  }
  next();
});

app.get('/api/site', (_req, res) => res.json(site()));
app.get('/api/cabins', (_req, res) => {
  const rows = db.prepare('SELECT * FROM cabins WHERE published = 1 AND archived_at IS NULL ORDER BY sort_order, id').all();
  res.json(rows.map((row) => cabinRow(row, true)));
});
app.get('/api/cabins/:slug', (req, res) => {
  const row = db.prepare('SELECT * FROM cabins WHERE slug = ? AND published = 1 AND archived_at IS NULL').get(req.params.slug);
  if (!row) fail(404, 'Cabaña no encontrada.');
  res.json(cabinRow(row, true));
});
app.get('/api/cabins/:id/occupancy', (req, res) => {
  const cabinId = id(req.params.id);
  const row = getCabin(cabinId);
  if (!row.published || row.archived_at) fail(404, 'Cabaña no encontrada.');
  const from = req.query.from;
  const to = req.query.to;
  if ((from && !validDate(from)) || (to && !validDate(to))) fail(400, 'Fechas inválidas.');
  if (from && to && from >= to) fail(400, 'Rango inválido.');
  let sql = "SELECT start_date, end_date FROM occupancy WHERE cabin_id = ? AND status = 'confirmed'";
  const params = [cabinId];
  if (from) { sql += ' AND end_date > ?'; params.push(from); }
  if (to) { sql += ' AND start_date < ?'; params.push(to); }
  sql += ' ORDER BY start_date';
  res.json(db.prepare(sql).all(...params));
});

function verifyPassword(password, stored) {
  const [salt, value] = stored.split(':');
  if (!salt || !value) return false;
  const actual = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(value, 'hex');
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  return `${salt}:${crypto.scryptSync(password, salt, 64).toString('hex')}`;
}
function tokenHash(token) { return crypto.createHash('sha256').update(token).digest('hex'); }
function readSession(req) {
  const cookie = (req.get('cookie') || '').split(';').map((part) => part.trim()).find((part) => part.startsWith('session='));
  const token = cookie?.slice('session='.length);
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  return db.prepare(`SELECT users.id, users.email, users.name, sessions.csrf_token, sessions.token_hash
    FROM sessions JOIN users ON users.id = sessions.user_id
    WHERE sessions.token_hash = ? AND sessions.expires_at > ?`).get(tokenHash(token), new Date().toISOString()) || null;
}
app.get('/uploads/:filename', (req, res) => {
  const filename = req.params.filename;
  if (!/^[a-f0-9-]{36}\.(?:jpg|png|webp|avif)$/.test(filename)) fail(404, 'Foto no encontrada.');
  const photo = db.prepare(`SELECT cabins.published, cabins.archived_at FROM photos
    JOIN cabins ON cabins.id = photos.cabin_id WHERE photos.filename = ?`).get(filename);
  if (!photo) fail(404, 'Foto no encontrada.');
  const publicPhoto = photo.published && !photo.archived_at;
  if (!publicPhoto && !readSession(req)) fail(404, 'Foto no encontrada.');
  res.set('Cache-Control', publicPhoto ? 'public, max-age=604800' : 'private, no-store');
  res.sendFile(filename, { root: uploadDir, cacheControl: false });
});
function setCookie(res, value, maxAge) {
  res.cookie('session', value, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', path: '/', maxAge });
}
const loginAttempts = new Map();
app.post('/api/admin/login', (req, res) => {
  const email = text(req.body?.email || '', 254).toLowerCase();
  const password = req.body?.password;
  const key = req.ip || 'unknown';
  const current = loginAttempts.get(key);
  if (current && current.until > Date.now() && current.count >= 10) fail(429, 'Demasiados intentos. Probá más tarde.');
  if (typeof password !== 'string' || password.length > 1000) fail(400, 'Contraseña inválida.');
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  const valid = user && verifyPassword(password, user.password_hash);
  if (!valid) {
    const count = current && current.until > Date.now() ? current.count + 1 : 1;
    loginAttempts.set(key, { count, until: Date.now() + 15 * 60 * 1000 });
    fail(401, 'Credenciales incorrectas.');
  }
  loginAttempts.delete(key);
  const old = readSession(req);
  if (old) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(old.token_hash);
  const token = crypto.randomBytes(32).toString('hex');
  const csrf = crypto.randomBytes(32).toString('hex');
  const expires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  db.prepare('INSERT INTO sessions(token_hash, user_id, csrf_token, expires_at) VALUES (?, ?, ?, ?)').run(tokenHash(token), user.id, csrf, expires);
  setCookie(res, token, 7 * 24 * 60 * 60 * 1000);
  res.json({ authenticated: true, user: { id: user.id, email: user.email, name: user.name }, csrfToken: csrf });
});
app.get('/api/admin/session', (req, res) => {
  const session = readSession(req);
  if (!session) return res.json({ authenticated: false });
  res.json({ authenticated: true, user: { id: session.id, email: session.email, name: session.name }, csrfToken: session.csrf_token });
});
app.use('/api/admin', (req, _res, next) => {
  const session = readSession(req);
  if (!session) return next(Object.assign(new Error('Iniciá sesión.'), { status: 401 }));
  req.user = session;
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && req.get('x-csrf-token') !== session.csrf_token) {
    return next(Object.assign(new Error('Token de seguridad inválido.'), { status: 403 }));
  }
  next();
});
app.post('/api/admin/logout', (req, res) => {
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.user.token_hash);
  setCookie(res, '', 0);
  res.json({ ok: true });
});

app.get('/api/admin/site', (_req, res) => res.json(site()));
app.put('/api/admin/site', (req, res) => {
  const old = site();
  const input = { ...old, ...req.body };
  const next = {
    name: text(input.name, 120), location: text(input.location, 120),
    tagline: optionalText(input.tagline, 300), description: optionalText(input.description, 4000),
    whatsapp: optionalText(input.whatsapp, 30), phone: optionalText(input.phone, 50),
    email: optionalText(input.email, 254), address: optionalText(input.address, 500),
    show_prices: bool(input.show_prices) ? 1 : 0, theme: optionalText(input.theme, 80),
    currency: optionalText(input.currency || 'ARS', 3).toUpperCase(),
  };
  if (!next.name || !next.location || !/^[A-Z]{3}$/.test(next.currency) ||
      (next.whatsapp && !/^\d{8,15}$/.test(next.whatsapp))) fail(400, 'Nombre, ubicación, moneda o WhatsApp inválidos.');
  db.prepare(`UPDATE site SET name=@name, location=@location, tagline=@tagline, description=@description,
    whatsapp=@whatsapp, phone=@phone, email=@email, address=@address, show_prices=@show_prices,
    theme=@theme, currency=@currency WHERE id=1`).run(next);
  writeAudit(req, 'update', 'site', 1);
  res.json(site());
});

app.get('/api/admin/cabins', (_req, res) => {
  res.json(db.prepare('SELECT * FROM cabins ORDER BY archived_at IS NOT NULL, sort_order, id').all().map((row) => cabinRow(row)));
});
app.post('/api/admin/cabins', (req, res) => {
  const cabin = parseCabin(req.body || {});
  const result = db.prepare(`INSERT INTO cabins(slug,name,summary,description,capacity,bedrooms,beds,bathrooms,amenities,rules,address,price_amount,price_unit,price_note,published,sort_order)
    VALUES (@slug,@name,@summary,@description,@capacity,@bedrooms,@beds,@bathrooms,@amenities,@rules,@address,@price_amount,@price_unit,@price_note,@published,@sort_order)`).run(cabin);
  writeAudit(req, 'create', 'cabin', result.lastInsertRowid);
  res.status(201).json(cabinRow(getCabin(result.lastInsertRowid)));
});
app.put('/api/admin/cabins/:id', (req, res) => {
  const cabinId = id(req.params.id);
  const old = getCabin(cabinId);
  const cabin = parseCabin(req.body || {}, { ...old, amenities: JSON.parse(old.amenities) });
  db.prepare(`UPDATE cabins SET slug=@slug,name=@name,summary=@summary,description=@description,capacity=@capacity,bedrooms=@bedrooms,beds=@beds,bathrooms=@bathrooms,amenities=@amenities,rules=@rules,address=@address,price_amount=@price_amount,price_unit=@price_unit,price_note=@price_note,published=@published,sort_order=@sort_order WHERE id=@id`).run({ ...cabin, id: cabinId });
  writeAudit(req, 'update', 'cabin', cabinId);
  res.json(cabinRow(getCabin(cabinId)));
});
app.delete('/api/admin/cabins/:id', (req, res) => {
  const cabinId = id(req.params.id);
  getCabin(cabinId);
  db.prepare("UPDATE cabins SET published=0, archived_at=COALESCE(archived_at,CURRENT_TIMESTAMP) WHERE id=?").run(cabinId);
  writeAudit(req, 'archive', 'cabin', cabinId);
  res.json({ ok: true });
});

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } });
function imageExtension(buffer) {
  if (buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return '.jpg';
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return '.png';
  if (buffer.subarray(0, 4).toString() === 'RIFF' && buffer.subarray(8, 12).toString() === 'WEBP') return '.webp';
  if (buffer.subarray(4, 12).toString().startsWith('ftypavif')) return '.avif';
  return null;
}
app.post('/api/admin/cabins/:id/photos', upload.single('file'), (req, res) => {
  const cabinId = id(req.params.id);
  getCabin(cabinId);
  if (!req.file) fail(400, 'Elegí una imagen.');
  const ext = imageExtension(req.file.buffer);
  if (!ext) fail(400, 'Formato de imagen inválido. Usá JPG, PNG, WebP o AVIF.');
  const filename = `${crypto.randomUUID()}${ext}`;
  fs.writeFileSync(path.join(uploadDir, filename), req.file.buffer, { flag: 'wx' });
  try {
    const isCover = db.prepare('SELECT COUNT(*) AS total FROM photos WHERE cabin_id=?').get(cabinId).total === 0 ? 1 : 0;
    const result = db.prepare('INSERT INTO photos(cabin_id,filename,alt,sort_order,is_cover) VALUES (?,?,?,?,?)').run(cabinId, filename, optionalText(req.body?.alt, 300), integer(req.body?.sort_order, 0, -1000000, 1000000), isCover);
    writeAudit(req, 'create', 'photo', result.lastInsertRowid);
    res.status(201).json(photoRows(cabinId).find((photo) => photo.id === result.lastInsertRowid));
  } catch (error) { fs.rmSync(path.join(uploadDir, filename), { force: true }); throw error; }
});
app.put('/api/admin/photos/:id', (req, res) => {
  const photoId = id(req.params.id);
  const old = db.prepare('SELECT * FROM photos WHERE id=?').get(photoId);
  if (!old) fail(404, 'Foto no encontrada.');
  const alt = req.body?.alt == null ? old.alt : optionalText(req.body.alt, 300);
  const sortOrder = integer(req.body?.sort_order, old.sort_order, -1000000, 1000000);
  const isCover = bool(req.body?.is_cover, !!old.is_cover);
  db.transaction(() => {
    if (isCover) db.prepare('UPDATE photos SET is_cover=0 WHERE cabin_id=?').run(old.cabin_id);
    db.prepare('UPDATE photos SET alt=?, sort_order=?, is_cover=? WHERE id=?').run(alt, sortOrder, isCover ? 1 : 0, photoId);
  })();
  writeAudit(req, 'update', 'photo', photoId);
  res.json(photoRows(old.cabin_id).find((photo) => photo.id === photoId));
});
app.delete('/api/admin/photos/:id', (req, res) => {
  const photoId = id(req.params.id);
  const old = db.prepare('SELECT * FROM photos WHERE id=?').get(photoId);
  if (!old) fail(404, 'Foto no encontrada.');
  db.prepare('DELETE FROM photos WHERE id=?').run(photoId);
  if (old.is_cover) db.prepare('UPDATE photos SET is_cover=1 WHERE id=(SELECT id FROM photos WHERE cabin_id=? ORDER BY sort_order,id LIMIT 1)').run(old.cabin_id);
  fs.rmSync(path.join(uploadDir, old.filename), { force: true });
  writeAudit(req, 'delete', 'photo', photoId);
  res.json({ ok: true });
});

function occupancyInput(body, old = {}) {
  const value = { ...old, ...body };
  const cabinId = id(value.cabin_id);
  getCabin(cabinId);
  if (!validStay(value.start_date, value.end_date)) fail(400, 'La salida debe ser posterior a la entrada. Usá AAAA-MM-DD.');
  if (!['reservation', 'maintenance', 'personal'].includes(value.kind)) fail(400, 'Tipo de ocupación inválido.');
  if (!['pending', 'confirmed', 'cancelled'].includes(value.status)) fail(400, 'Estado de ocupación inválido.');
  return {
    cabin_id: cabinId,
    start_date: value.start_date,
    end_date: value.end_date,
    kind: value.kind,
    status: value.status,
    reference: optionalText(value.reference, 200),
    private_note: optionalText(value.private_note, 2000),
  };
}
function ensureNoOverlap(value, exceptId = null) {
  if (value.status !== 'confirmed') return;
  const conflicting = db.prepare(`SELECT id FROM occupancy WHERE cabin_id=? AND status='confirmed'
    AND start_date < ? AND end_date > ? AND (? IS NULL OR id <> ?) LIMIT 1`)
    .get(value.cabin_id, value.end_date, value.start_date, exceptId, exceptId);
  if (conflicting) fail(409, 'Las fechas se superponen con otra ocupación confirmada.');
}
app.get('/api/admin/occupancy', (req, res) => {
  const cabinId = req.query.cabin_id ? id(req.query.cabin_id) : null;
  const rows = cabinId
    ? db.prepare('SELECT * FROM occupancy WHERE cabin_id=? ORDER BY start_date DESC, id DESC').all(cabinId)
    : db.prepare('SELECT * FROM occupancy ORDER BY start_date DESC, id DESC').all();
  res.json(rows);
});
app.post('/api/admin/occupancy', (req, res) => {
  const value = occupancyInput(req.body || {});
  const result = db.transaction(() => {
    ensureNoOverlap(value);
    return db.prepare(`INSERT INTO occupancy(cabin_id,start_date,end_date,kind,status,reference,private_note)
      VALUES (@cabin_id,@start_date,@end_date,@kind,@status,@reference,@private_note)`).run(value);
  })();
  writeAudit(req, 'create', 'occupancy', result.lastInsertRowid);
  res.status(201).json(db.prepare('SELECT * FROM occupancy WHERE id=?').get(result.lastInsertRowid));
});
app.put('/api/admin/occupancy/:id', (req, res) => {
  const occupancyId = id(req.params.id);
  const old = db.prepare('SELECT * FROM occupancy WHERE id=?').get(occupancyId);
  if (!old) fail(404, 'Ocupación no encontrada.');
  const value = occupancyInput(req.body || {}, old);
  db.transaction(() => {
    ensureNoOverlap(value, occupancyId);
    db.prepare(`UPDATE occupancy SET cabin_id=@cabin_id,start_date=@start_date,end_date=@end_date,
      kind=@kind,status=@status,reference=@reference,private_note=@private_note WHERE id=@id`)
      .run({ ...value, id: occupancyId });
  })();
  writeAudit(req, 'update', 'occupancy', occupancyId);
  res.json(db.prepare('SELECT * FROM occupancy WHERE id=?').get(occupancyId));
});
app.delete('/api/admin/occupancy/:id', (req, res) => {
  const occupancyId = id(req.params.id);
  const result = db.prepare("UPDATE occupancy SET status='cancelled' WHERE id=?").run(occupancyId);
  if (!result.changes) fail(404, 'Ocupación no encontrada.');
  writeAudit(req, 'cancel', 'occupancy', occupancyId);
  res.json({ ok: true });
});

function noteInput(body, old = {}) {
  const value = { ...old, ...body };
  const cabinId = id(value.cabin_id);
  getCabin(cabinId);
  const noteText = text(value.text || '', 2000);
  if (!noteText) fail(400, 'La nota no puede estar vacía.');
  const category = optionalText(value.category || 'other', 40);
  const priority = optionalText(value.priority || 'normal', 20);
  const status = optionalText(value.status || 'open', 20);
  if (!['maintenance', 'cleaning', 'shopping', 'other'].includes(category) ||
      !['low', 'normal', 'high'].includes(priority) ||
      !['open', 'done'].includes(status)) fail(400, 'Categoría, prioridad o estado inválido.');
  const dueDate = value.due_date || null;
  if (dueDate && !validDate(dueDate)) fail(400, 'Fecha inválida.');
  return { cabin_id: cabinId, text: noteText, category, priority, status, due_date: dueDate };
}
app.get('/api/admin/notes', (req, res) => {
  const cabinId = req.query.cabin_id ? id(req.query.cabin_id) : null;
  const rows = cabinId
    ? db.prepare('SELECT * FROM notes WHERE cabin_id=? ORDER BY status, due_date, id DESC').all(cabinId)
    : db.prepare('SELECT * FROM notes ORDER BY status, due_date, id DESC').all();
  res.json(rows);
});
app.post('/api/admin/notes', (req, res) => {
  const value = noteInput(req.body || {});
  const result = db.prepare(`INSERT INTO notes(cabin_id,text,category,priority,status,due_date)
    VALUES (@cabin_id,@text,@category,@priority,@status,@due_date)`).run(value);
  writeAudit(req, 'create', 'note', result.lastInsertRowid);
  res.status(201).json(db.prepare('SELECT * FROM notes WHERE id=?').get(result.lastInsertRowid));
});
app.put('/api/admin/notes/:id', (req, res) => {
  const noteId = id(req.params.id);
  const old = db.prepare('SELECT * FROM notes WHERE id=?').get(noteId);
  if (!old) fail(404, 'Nota no encontrada.');
  const value = noteInput(req.body || {}, old);
  db.prepare(`UPDATE notes SET cabin_id=@cabin_id,text=@text,category=@category,
    priority=@priority,status=@status,due_date=@due_date WHERE id=@id`).run({ ...value, id: noteId });
  writeAudit(req, 'update', 'note', noteId);
  res.json(db.prepare('SELECT * FROM notes WHERE id=?').get(noteId));
});
app.delete('/api/admin/notes/:id', (req, res) => {
  const noteId = id(req.params.id);
  const result = db.prepare('DELETE FROM notes WHERE id=?').run(noteId);
  if (!result.changes) fail(404, 'Nota no encontrada.');
  writeAudit(req, 'delete', 'note', noteId);
  res.json({ ok: true });
});

app.get('/api/admin/users', (_req, res) => {
  res.json(db.prepare('SELECT id,email,name,created_at FROM users ORDER BY id').all());
});
app.post('/api/admin/users', (req, res) => {
  const email = text(req.body?.email || '', 254).toLowerCase();
  const name = text(req.body?.name || '', 120);
  const password = req.body?.password;
  if (!/^\S+@\S+\.\S+$/.test(email) || !name || typeof password !== 'string' || password.length < 12 || password.length > 200) {
    fail(400, 'Nombre, correo o contraseña inválidos. La contraseña debe tener al menos 12 caracteres.');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = `${salt}:${crypto.scryptSync(password, salt, 64).toString('hex')}`;
  const result = db.prepare('INSERT INTO users(email,name,password_hash) VALUES (?,?,?)').run(email, name, hash);
  writeAudit(req, 'create', 'user', result.lastInsertRowid);
  res.status(201).json(db.prepare('SELECT id,email,name,created_at FROM users WHERE id=?').get(result.lastInsertRowid));
});
app.put('/api/admin/password', (req, res) => {
  const currentPassword = req.body?.current_password;
  const newPassword = req.body?.new_password;
  if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' ||
      newPassword.length < 12 || newPassword.length > 200 || currentPassword === newPassword) {
    fail(400, 'Ingresá tu contraseña actual y una nueva de al menos 12 caracteres.');
  }
  const user = db.prepare('SELECT password_hash FROM users WHERE id=?').get(req.user.id);
  if (!user || !verifyPassword(currentPassword, user.password_hash)) fail(403, 'La contraseña actual es incorrecta.');
  db.transaction(() => {
    db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(hashPassword(newPassword), req.user.id);
    db.prepare('DELETE FROM sessions WHERE user_id=?').run(req.user.id);
    writeAudit(req, 'change_password', 'user', req.user.id);
  })();
  setCookie(res, '', 0);
  res.json({ ok: true });
});

app.get('/health', (_req, res) => res.json({ ok: true }));
app.use(express.static(path.join(root, 'public'), { extensions: ['html'] }));
app.use((req, _res, next) => {
  if (req.path.startsWith('/api/')) return next(Object.assign(new Error('Ruta no encontrada.'), { status: 404 }));
  next();
});
app.use((error, _req, res, _next) => {
  if (error instanceof multer.MulterError) return res.status(400).json({ error: error.code === 'LIMIT_FILE_SIZE' ? 'La imagen supera 8 MB.' : 'Error al cargar la imagen.' });
  if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') return res.status(409).json({ error: 'Ya existe un registro con ese valor.' });
  if (error.code === 'SQLITE_CONSTRAINT_FOREIGNKEY') return res.status(400).json({ error: 'Referencia inválida.' });
  const status = error.status || 500;
  if (status === 500) console.error(error);
  res.status(status).json({ error: status === 500 ? 'Error interno.' : error.message });
});

if (process.env.NODE_ENV !== 'test') app.listen(port, () => console.log(`Servidor en http://localhost:${port}`));
export { app };
