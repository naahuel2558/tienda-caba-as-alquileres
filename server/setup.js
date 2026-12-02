import crypto from 'node:crypto';
import readline from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { db } from './db.js';

if (!stdin.isTTY) {
  console.error('Ejecutá npm run setup en una terminal interactiva para crear dos administradores.');
  process.exit(1);
}

const prompt = readline.createInterface({ input: stdin, output: stdout });

try {
  const existing = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
  if (existing) {
    console.log(`Ya existen ${existing} administradores. Sumá otros desde el panel.`);
    process.exit(0);
  }
  console.log('Creación inicial: se necesitan dos cuentas individuales.');
  const users = [];
  for (let number = 1; number <= 2; number++) {
    const name = (await prompt.question(`Nombre del administrador ${number}: `)).trim();
    const email = (await prompt.question(`Correo del administrador ${number}: `)).trim().toLowerCase();
    if (!name || !/^\S+@\S+\.\S+$/.test(email) || users.some((user) => user.email === email)) {
      throw new Error('Datos inválidos o correo repetido. No se guardó ninguna cuenta.');
    }
    const password = crypto.randomBytes(24).toString('base64url');
    const salt = crypto.randomBytes(16).toString('hex');
    users.push({ name, email, password, hash: `${salt}:${crypto.scryptSync(password, salt, 64).toString('hex')}` });
  }
  db.transaction(() => {
    const insert = db.prepare('INSERT INTO users(email,name,password_hash) VALUES (@email,@name,@hash)');
    users.forEach((user) => insert.run(user));
  })();
  console.log('Dos administradores creados. Guardá estas claves: se muestran una sola vez.');
  users.forEach((user) => console.log(`${user.email}: ${user.password}`));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  prompt.close();
  stdin.pause();
  db.close();
  process.exit(process.exitCode || 0);
}
