#!/bin/sh
# Lance un test .mjs qui importe du code de src/ (imports sans extension) : python3-free, via esbuild.
# usage : sh docs/tests-factures/run-bundled.sh docs/tests-factures/vat-export.test.mjs
out=/tmp/claude-0/bundled-$(basename "$1" .mjs).mjs
{ echo "globalThis.localStorage = { getItem: () => 'fr', setItem() {}, removeItem() {} }; globalThis.window = globalThis; globalThis.document = { documentElement: {} };"; } > /dev/null
npx esbuild "$1" --bundle --platform=node --format=esm --outfile="$out" --log-level=error --banner:js="globalThis.localStorage={getItem:()=>'fr',setItem(){},removeItem(){}};globalThis.window=globalThis;globalThis.document={documentElement:{}};" && node "$out"
