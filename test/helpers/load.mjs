// Loads the browser-free logic modules (src/js/0*.js and 1*.js) into one VM context, the same way the
// browser loads them as consecutive classic scripts sharing one global scope.
import vm from 'node:vm';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

export function loadLogic(extra = {}, only = null) {
  const dir = join(ROOT, 'src', 'js');
  const files = readdirSync(dir).filter(f => /^[01]\d.*\.js$/.test(f) && (!only || only.test(f))).sort();
  const ctx = vm.createContext({
    console, setTimeout, clearTimeout, setInterval, clearInterval, queueMicrotask, structuredClone,
    TextEncoder, TextDecoder, URL, Blob, atob, btoa, performance, CompressionStream, DecompressionStream, Response,
    ...extra,
  });
  for (const f of files) vm.runInContext(readFileSync(join(dir, f), 'utf8'), ctx, { filename: f });
  const cache = new Map();
  return new Proxy({ ctx }, {
    get(target, name) {
      if (name === 'ctx') return ctx;
      if (typeof name !== 'string') return undefined;
      if (!cache.has(name)) cache.set(name, vm.runInContext(`typeof ${name} === 'undefined' ? undefined : ${name}`, ctx));
      return cache.get(name);
    },
  });
}
