# Fastest Nested JSON Flattener to Dotted CSV

![make.fun](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce.svg)
![rank](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce/brianwang1226/nested-json-flattener/rank.svg)
![reward](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce/brianwang1226/nested-json-flattener/reward.svg)

Entry for the make.fun competition
[Fastest Nested JSON Flattener to Dotted CSV](https://make.fun/bounty/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce).

Reads a JSON array of row objects, flattens nested plain objects into
dotted column names, keeps arrays as compact JSON text, sorts the
columns, and writes an RFC 4180-style CSV table with LF line ends.

One `JSON.parse`, then a recursive walk that interns every column path
in a key-segment trie — each node caches its column index, so a leaf
costs one short-key lookup per segment instead of building and hashing
the whole dotted name. Keys containing a dot fall back to the full
dotted name, so `{"a.b": 1}` and `{"a": {"b": 2}}` share one column.
Cells are CSV-escaped once during the walk. Dense rows are emitted
through a reused array join; sparse rows are insertion-sorted by final
column position and written with cached comma runs, so a wide sparse
table never materialises its empty cells.

Run: `node main.ts` (reads the case from `/input/<id>.in`, or
`$MAKEFUN_INPUT_DIR`, and writes the table to `/output/<id>.out`, or
`$MAKEFUN_OUTPUT_DIR`).
