// Fails when en.json / es.json drift apart or when the code uses a message key that does not exist.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const flat = (o, p = "", out = {}) => {
  for (const [k, v] of Object.entries(o)) typeof v === "string" ? (out[p + k] = v) : flat(v, `${p}${k}.`, out);
  return out;
};
const load = (l) => flat(JSON.parse(readFileSync(`src/messages/${l}.json`, "utf8")));
const en = load("en"), es = load("es");
let errors = 0;
const fail = (m) => { console.error("✗", m); errors++; };

for (const k of Object.keys(en)) if (!(k in es)) fail(`missing in es.json: ${k}`);
for (const k of Object.keys(es)) if (!(k in en)) fail(`missing in en.json: ${k}`);
for (const k of Object.keys(en)) {
  const ph = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
  if (k in es && ph(en[k]) !== ph(es[k])) fail(`placeholders differ in ${k}`);
}

const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
for (const file of walk("src").filter((f) => /\.tsx?$/.test(f))) {
  for (const m of readFileSync(file, "utf8").matchAll(/\bt\(\s*["'`]([a-zA-Z]+\.[\w.]+)["'`]/g)) {
    if (!(m[1] in en)) fail(`${file}: unknown message key "${m[1]}"`);
  }
}
if (errors) process.exit(1);
console.log(`messages OK (${Object.keys(en).length} keys in en/es)`);
