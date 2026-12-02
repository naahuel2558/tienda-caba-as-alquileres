import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';

test('backup contains a valid database and its photos', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cabanas-backup-'));
  const dataDir = path.join(root, 'data');
  const backupDir = path.join(root, 'backups');
  const uploads = path.join(dataDir, 'uploads');
  fs.mkdirSync(uploads, { recursive: true });
  const filename = '00000000-0000-0000-0000-000000000000.jpg';
  const photo = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
  fs.writeFileSync(path.join(uploads, filename), photo);
  const source = new Database(path.join(dataDir, 'app.sqlite'));
  source.exec('CREATE TABLE photos (filename TEXT NOT NULL)');
  source.prepare('INSERT INTO photos(filename) VALUES (?)').run(filename);
  source.close();

  try {
    const script = fileURLToPath(new URL('./backup.js', import.meta.url));
    const result = spawnSync(process.execPath, [script], {
      env: { ...process.env, DATA_DIR: dataDir, BACKUP_DIR: backupDir },
      encoding: 'utf8',
    });
    assert.equal(result.status, 0, result.stderr);
    const [folder] = fs.readdirSync(backupDir);
    const destination = path.join(backupDir, folder);
    const saved = new Database(path.join(destination, 'app.sqlite'), { readonly: true });
    try { assert.equal(saved.prepare('SELECT filename FROM photos').get().filename, filename); }
    finally { saved.close(); }
    assert.deepEqual(fs.readFileSync(path.join(destination, 'uploads', filename)), photo);
    assert.equal(JSON.parse(fs.readFileSync(path.join(destination, 'manifest.json'))).photo_count, 1);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
