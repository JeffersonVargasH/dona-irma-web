import crypto from 'node:crypto';

const password = process.argv[2];

if (!password || password.length < 8) {
  console.error('Uso: npm run hash-password -- "tu-clave-de-al-menos-8-caracteres"');
  process.exit(1);
}

const saltHex = crypto.randomBytes(16).toString('hex');
const derivedHex = crypto.scryptSync(password, saltHex, 64).toString('hex');

console.log(`ADMIN_PASSWORD_HASH=scrypt$${saltHex}$${derivedHex}`);
