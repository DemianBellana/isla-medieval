// Lightweight zero-dependency .env loader (server-side only).
// Never overwrites variables already present in process.env and never logs secret values.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';

let loaded = false;

function parseEnvFile(filePath) {
  try {
    if (!existsSync(filePath)) return;
    const raw = readFileSync(filePath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      if (!/^[A-Z0-9_]+$/i.test(key)) continue;
      if (process.env[key] !== undefined && process.env[key] !== '') continue;
      let val = trimmed.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      process.env[key] = val;
    }
  } catch {
    // Ignore unreadable paths (e.g. sandboxed home directory)
  }
}

export function loadServerEnv(projectRoot) {
  if (loaded) return;
  loaded = true;
  if (projectRoot) {
    parseEnvFile(join(projectRoot, '.env.local'));
    parseEnvFile(join(projectRoot, '.env'));
  }
  try {
    const home = homedir();
    if (home) parseEnvFile(join(home, '.env'));
  } catch {}
}
