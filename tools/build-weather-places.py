"""Build the offline GeoNames index. Pass a directory with cities1000.zip, DE.zip,
admin1CodesASCII.txt from https://download.geonames.org/export/dump/ and
zip/DE.zip as de-post.zip. Attribution and processing notes: /de/datenschutz#weather-sources.
"""
import json
import math
import re
import sys
import unicodedata
from collections import defaultdict
from pathlib import Path
from zipfile import ZipFile

source = Path(sys.argv[1])
output = Path(__file__).resolve().parents[1] / 'assets/data/weather-places'
output.mkdir(exist_ok=True, parents=True)
files = defaultdict(list)

def rows(archive, member):
    with ZipFile(source / archive) as z, z.open(member) as f:
        for line in f:
            yield line.decode('utf-8').rstrip('\r\n').split('\t')

def key(name):
    norm = unicodedata.normalize('NFD', name.lower().replace('ß', 'ss'))
    return ''.join(ch for ch in norm if ch.isalnum())

def bucket(s):
    return 's' + str((ord(s[0])*31+ord(s[1])) % 257)

admin = {row[0]:row[1] for row in (ln.split('\t') for ln in
         (source/'admin1CodesASCII.txt').read_text('utf-8').splitlines()) if len(row)>1}

def add(row):
    name, lat, lon, _, _, _, _, ru, uk = row[:9]
    for part in {bucket(k) for k in map(key, [name, ru, uk, *(row[10] if len(row)>10 else [])]) if len(k)>=2}:
        files[part].append(row)
    # A halo covers settlements across boundaries. Nearby islands may have no match.
    span=min(7, .46 / max(.05,math.cos(math.radians(lat))))
    for y in range(math.floor((lat-.46)/6),math.floor((lat+.46)/6)+1):
        for x in range(math.floor((lon-span)/6),math.floor((lon+span)/6)+1):
            files[f'r{y}_{(x+30)%60-30}'].append(row)

seen = set()
for archive,member in [('cities1000.zip','cities1000.txt'),('de.zip','DE.txt')]:
    for v in rows(archive,member):
        if v[0] in seen or v[6]!='P' or v[7] not in ('PPL','PPLA','PPLA2','PPLA3','PPLA4','PPLC','PPLX','PPLG'): continue
        if archive=='de.zip' and v[7]=='PPL' and not int(v[14] or 0): continue
        if not v[17] or not v[8]:continue
        seen.add(v[0])
        names=[s for s in v[3].split(',') if re.fullmatch(r"[А-Яа-яЁёЄєІіЇїҐґ’' -]{2,52}",s)]
        ru=next((x for x in names if not re.search('[ЄєІіЇїҐґ]',x)),'')
        uk=next((x for x in names if re.search('[ЄєІіЇїҐґ]',x) and not re.search('[ЫыЭэЁё]',x)),'')
        # Unlabelled aliases are for matching only, never for display.
        extra = set(names) - {ru, uk}
        if v[8]=='DE':
            extra.update(s for s in v[3].split(',') if re.fullmatch(r"[a-zA-ZÄÖÜäöüß .-]{3,48}",s) and
                         any(c in s for c in 'ÄÖÜäöüß') and key(s)!=key(v[1]))
        if v[0]=='2911240': extra.add('Хамм')
        aliases = [None,sorted(extra)] if extra else []
        add([v[1],round(float(v[4]),4),round(float(v[5]),4),v[8],admin.get(v[8]+'.'+v[10],''),v[17],int(v[14] or 0),ru,uk]+aliases)
for v in rows('de-post.zip','DE.txt'):
    if not v[9] or not v[10]:continue
    files[bucket(v[1])].append([v[2],float(v[9]),float(v[10]),'DE',v[3],'Europe/Berlin',0,'','',v[1]])
for filename, items in sorted(files.items()):
    items.sort(key=lambda i:-i[6])
    target = output/(filename+'.json')
    data = (json.dumps(items,ensure_ascii=False,separators=(',',':'))+'\n').encode()
    if not target.exists() or target.read_bytes()!=data: target.write_bytes(data)
print('GeoNames',len(seen),'settlements,',len(files),'shards, largest',max(map(len,files.values())))
