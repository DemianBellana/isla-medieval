import { scrypt, randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
const kdf = promisify(scrypt);
const sha = t => createHash('sha256').update(t).digest('hex');
const WEEK = 7 * 864e5;

export function createAuth(db) {
  const find = db.prepare('SELECT * FROM accounts WHERE name=?');
  const insert = db.prepare('INSERT INTO accounts(name,salt,hash) VALUES(?,?,?)');
  const addSession = db.prepare('INSERT INTO sessions VALUES(?,?,?)');
  const getSession = db.prepare('SELECT account FROM sessions WHERE token=? AND expires>?');
  const session = account => {
    const token = randomBytes(24).toString('hex');
    addSession.run(sha(token), account, Date.now() + WEEK);
    return token;
  };
  return {
    async register(name, pass) {
      if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) throw new Error('Usuario: 3 a 16 letras, números o _');
      if (typeof pass !== 'string' || pass.length < 8 || pass.length > 100) throw new Error('La contraseña necesita al menos 8 caracteres');
      if (find.get(name)) throw new Error('Ese usuario ya existe');
      const salt = randomBytes(16);
      const hash = await kdf(pass, salt, 64);
      try { return session(Number(insert.run(name, salt, hash).lastInsertRowid)); }
      catch { throw new Error('Ese usuario ya existe'); }
    },
    async login(name, pass) {
      const a = find.get(String(name));
      const hash = await kdf(String(pass).slice(0, 100), a ? a.salt : Buffer.alloc(16), 64);
      if (!a || !timingSafeEqual(hash, a.hash)) throw new Error('Usuario o contraseña incorrectos');
      return session(a.id);
    },
    verify(token) { return getSession.get(sha(String(token)), Date.now())?.account ?? null; },
  };
}
