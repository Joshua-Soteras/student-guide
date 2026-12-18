// A fingerprint of everything in content/, so the build can tell when the downloadable PDF is out of date.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

export function contentHash(root) {
  const h = createHash('sha1');
  const walk = (dir) => {
    for (const name of readdirSync(dir).filter((n) => !n.startsWith('.')).sort()) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else {
        h.update(p.slice(root.length));
        h.update(readFileSync(p));
      }
    }
  };
  walk(join(root, 'content'));
  return h.digest('hex');
}
