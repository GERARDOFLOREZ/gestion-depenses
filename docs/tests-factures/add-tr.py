#!/usr/bin/env python3
"""Ajoute des traductions (en/es/ar) après chaque ligne « Fonds de côté » : python3 add-tr.py fichier.json  ({"clé fr": ["en","es","ar"]})"""
import json, sys
tr = json.load(open(sys.argv[1]))
p = 'src/i18n/translations.js'
s = open(p).read()
q = lambda x: x.replace('\\', '\\\\').replace('"', '\\"')
out = []; c = -1
for ln in s.split('\n'):
    out.append(ln)
    if ln.startswith('    "Fonds de côté":'):
        c += 1
        for k, v in tr.items():
            if ('    "%s":' % q(k)) in s: continue
            out.append('    "%s": "%s",' % (q(k), q(v[c])))
open(p, 'w').write('\n'.join(out))
