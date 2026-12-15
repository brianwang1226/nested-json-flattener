// Fastest Nested JSON Flattener to Dotted CSV (make.fun).
//
// One JSON.parse, then a recursive walk that interns every column path in
// a key-segment trie: each trie node caches its column index, so a leaf
// costs one short-key lookup per path segment instead of building and
// hashing the whole dotted name. Keys that themselves contain a dot fall
// back to the full dotted name, so {"a.b": 1} and {"a": {"b": 2}} share
// one column, as the rules require. Cells are CSV-escaped once, during
// the walk. Output is accumulated as one string: dense rows go through a
// reused array join, sparse rows are insertion-sorted by final column
// position and emitted with cached comma runs, so a wide sparse table
// never materialises its empty cells.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";

const inDir = process.env.MAKEFUN_INPUT_DIR ?? "/input";
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
let name = "";
for (const f of readdirSync(inDir)) if (f.endsWith(".in")) { name = f; break; }
const rows = JSON.parse(readFileSync(inDir + "/" + name, "utf8"));

const NEED = /[,"\n\r]/;
function escStr(v) {
  return NEED.test(v) ? '"' + v.replaceAll('"', '""') + '"' : v;
}
function cell(v) {
  if (v === null) return "";
  const t = typeof v;
  if (t === "string") return escStr(v);
  if (t === "object") {
    // Array: compact JSON text. It can hold a comma or a quote (both
    // force CSV quoting, quotes doubled) but never a literal LF/CR,
    // because JSON.stringify escapes those.
    const s = JSON.stringify(v);
    const q = s.replaceAll('"', '""');
    if (q.length !== s.length) return '"' + q + '"';
    return s.indexOf(",") !== -1 ? '"' + s + '"' : s;
  }
  return "" + v; // number or boolean, exactly as JSON.stringify writes it
}

const colIndex = Object.create(null); // dotted column name -> pre-sort index
const colNames = [];
function colFor(path) {
  let idx = colIndex[path];
  if (idx === undefined) {
    idx = colNames.length;
    colIndex[path] = idx;
    colNames.push(path);
  }
  return idx;
}

// Trie node: children by single key, cached column index (-1 = none yet,
// e.g. a node only ever seen holding a nested object), full dotted path.
const root = { ch: Object.create(null), col: -1, path: "" };
let entries; // current row: flat [preSortIndex, escapedCell, ...]

// Walk under a dotted key, where trie segments no longer match the
// column name: build full dotted paths and intern those directly.
function walkStr(obj, prefix) {
  for (const k in obj) {
    const v = obj[k];
    const path = prefix + "." + k;
    if (v !== null && typeof v === "object" && !Array.isArray(v)) walkStr(v, path);
    else entries.push(colFor(path), cell(v));
  }
}

function walk(obj, node) {
  for (const k in obj) {
    const v = obj[k];
    if (k.indexOf(".") !== -1) {
      const path = node.path === "" ? k : node.path + "." + k;
      if (v !== null && typeof v === "object" && !Array.isArray(v)) walkStr(v, path);
      else entries.push(colFor(path), cell(v));
      continue;
    }
    let child = node.ch[k];
    if (child === undefined) {
      child = {
        ch: Object.create(null),
        col: -1,
        path: node.path === "" ? k : node.path + "." + k,
      };
      node.ch[k] = child;
    }
    if (v !== null && typeof v === "object" && !Array.isArray(v)) {
      walk(v, child); // empty object: no keys, so no column, as required
    } else {
      if (child.col === -1) child.col = colFor(child.path);
      entries.push(child.col, cell(v));
    }
  }
}

const outRows = new Array(rows.length);
for (let r = 0; r < rows.length; r++) {
  entries = [];
  walk(rows[r], root);
  outRows[r] = entries;
}

// Columns in JavaScript's default string order (UTF-16 code units).
const sortedNames = colNames.slice().sort();
const nCols = sortedNames.length;
const remap = new Int32Array(nCols); // pre-sort index -> final position
for (let i = 0; i < nCols; i++) remap[colIndex[sortedNames[i]]] = i;

let out = "";
for (let i = 0; i < nCols; i++) {
  if (i) out += ",";
  out += escStr(sortedNames[i]);
}
out += "\n";

const runs = [""];
const run = (n) => runs[n] ?? (runs[n] = ",".repeat(n));
const dense = new Array(nCols).fill("");

for (let r = 0; r < outRows.length; r++) {
  const e = outRows[r];
  const n = e.length >> 1;
  if (nCols === 0) { out += "\n"; continue; }
  if (n * 4 >= nCols) {
    // Dense row: place cells, join once, then clear only the slots used.
    // A row never holds two values for one column, so clearing is exact.
    for (let i = 0; i < e.length; i += 2) dense[remap[e[i]]] = e[i + 1];
    out += dense.join(",") + "\n";
    for (let i = 0; i < e.length; i += 2) dense[remap[e[i]]] = "";
    continue;
  }
  // Sparse row: remap to final positions, insertion-sort the pairs
  // (few per row), then emit cells separated by cached comma runs.
  for (let i = 0; i < e.length; i += 2) e[i] = remap[e[i]];
  for (let i = 2; i < e.length; i += 2) {
    const idx = e[i], val = e[i + 1];
    let j = i - 2;
    while (j >= 0 && e[j] > idx) { e[j + 2] = e[j]; e[j + 3] = e[j + 1]; j -= 2; }
    e[j + 2] = idx;
    e[j + 3] = val;
  }
  if (n === 0) { out += run(nCols - 1) + "\n"; continue; }
  out += run(e[0]) + e[1];
  let pos = e[0] + 1;
  for (let i = 2; i < e.length; i += 2) {
    out += run(e[i] - pos + 1) + e[i + 1];
    pos = e[i] + 1;
  }
  if (pos < nCols) out += run(nCols - pos);
  out += "\n";
}

const outPath = outDir + "/" + name.slice(0, -3) + ".out";
try {
  writeFileSync(outPath, out);
} catch {
  mkdirSync(outDir, { recursive: true });
  writeFileSync(outPath, out);
}
