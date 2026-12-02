import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const dataDir = path.resolve(process.env.DATA_DIR || 'data');
const backupRootInput = path.resolve(process.env.BACKUP_DIR || 'backups');
const sourceFile = path.join(dataDir, 'app.sqlite');
const sourceUploads = path.join(dataDir, 'uploads');

async function main() {
  if (!fs.existsSync(sourceFile)) throw new Error('No database found. Run setup first.');
  fs.mkdirSync(backupRootInput, { recursive: true });
  const backupRoot = fs.realpathSync(backupRootInput);
  const temporary = fs.mkdtempSync(path.join(backupRoot, '.incomplete-'));
  const name = `backup-${new Date().toISOString().replace(/[:.]/g, '-')}-${crypto.randomBytes(3).toString('hex')}`;
  const finalPath = path.join(backupRoot, name);
  const insideBackupRoot = (target) => {
    const relative = path.relative(backupRoot, target);
    return relative !== '' && relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
  };
  if (!insideBackupRoot(fs.realpathSync(temporary)) || !insideBackupRoot(path.resolve(finalPath))) {
    throw new Error('Backup path is outside the selected directory.');
  }
  const source = new Database(sourceFile, { readonly: true, fileMustExist: true });
  try {
    await source.backup(path.join(temporary, 'app.sqlite'));
    if (fs.existsSync(sourceUploads)) fs.cpSync(sourceUploads, path.join(temporary, 'uploads'), { recursive: true });
    else fs.mkdirSync(path.join(temporary, 'uploads'));

    const snapshot = new Database(path.join(temporary, 'app.sqlite'), { readonly: true, fileMustExist: true });
    let photoCount;
    try {
      const check = snapshot.prepare('PRAGMA quick_check').get();
      if (check.quick_check !== 'ok') throw new Error('Database check failed.');
      const photos = snapshot.prepare('SELECT filename FROM photos').all();
      for (const { filename } of photos) {
        if (!/^[a-f0-9-]{36}\.(?:jpg|png|webp|avif)$/.test(filename) ||
            !fs.existsSync(path.join(temporary, 'uploads', filename))) {
          throw new Error(`Missing photo in backup: ${filename}`);
        }
      }
      photoCount = photos.length;
    } finally { snapshot.close(); }

    fs.writeFileSync(path.join(temporary, 'manifest.json'), JSON.stringify({
      created_at: new Date().toISOString(),
      photo_count: photoCount,
    }, null, 2));
    fs.renameSync(temporary, finalPath);
    console.log(`Backup ready: ${finalPath}`);
  } catch (error) {
    fs.rmSync(temporary, { recursive: true, force: true });
    throw error;
  } finally { source.close(); }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
