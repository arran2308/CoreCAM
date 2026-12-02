"""Independent reader used to check a .msi: parses the compound file (FAT, DIFAT, mini stream, directory
tree), decodes stream names, the string pool, _Tables/_Columns and every table, and the embedded cabinet."""
import struct, sys

FREESECT, ENDOFCHAIN, FATSECT, DIFSECT = 0xFFFFFFFF, 0xFFFFFFFE, 0xFFFFFFFD, 0xFFFFFFFC
MIME = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz._'

def decode_name(s):
    out, table = '', False
    for ch in s:
        c = ord(ch)
        if c == 0x4840:
            table = True
        elif 0x3800 <= c < 0x4800:
            c -= 0x3800
            out += MIME[c & 0x3F] + MIME[(c >> 6) & 0x3F]
        elif 0x4800 <= c < 0x4840:
            out += MIME[c - 0x4800]
        else:
            out += ch
    return out, table

def read_cfb(b):
    assert b[:8] == b'\xD0\xCF\x11\xE0\xA1\xB1\x1A\xE1', 'bad signature'
    minor, major, order, ssh, mssh = struct.unpack_from('<HHHHH', b, 24)
    assert (major, order, ssh, mssh) == (3, 0xFFFE, 9, 6), (major, order, ssh, mssh)
    ndir, nfat, dir1, trans, cutoff, mf1, nmf, dif1, ndif = struct.unpack_from('<9I', b, 40)
    assert ndir == 0 and cutoff == 4096
    S = 512
    sec = lambda i: b[512 + i * S: 512 + (i + 1) * S]
    assert (len(b) - 512) % S == 0, 'file not a whole number of sectors'
    nsec = (len(b) - 512) // S
    fatsecs = [v for v in struct.unpack_from('<109I', b, 76) if v != FREESECT]
    d = dif1
    for _ in range(ndif):
        vals = struct.unpack('<128I', sec(d))
        fatsecs += [v for v in vals[:127] if v != FREESECT]
        d = vals[127]
    assert len(fatsecs) == nfat, (len(fatsecs), nfat)
    fat = []
    for f in fatsecs:
        fat += struct.unpack('<128I', sec(f))
    for f in fatsecs:
        assert fat[f] == FATSECT
    def chain(start):
        out, seen = [], set()
        while start != ENDOFCHAIN:
            assert start < nsec and start not in seen, ('bad chain', start)
            seen.add(start); out.append(start); start = fat[start]
        return out
    dirdata = b''.join(sec(i) for i in chain(dir1))
    ents = []
    for i in range(len(dirdata) // 128):
        e = dirdata[i * 128:(i + 1) * 128]
        nl = struct.unpack_from('<H', e, 64)[0]
        name = e[:max(0, nl - 2)].decode('utf-16-le')
        typ, color = e[66], e[67]
        l, r, c = struct.unpack_from('<III', e, 68)
        start, size = struct.unpack_from('<IQ', e, 116)
        ents.append(dict(name=name, typ=typ, l=l, r=r, c=c, start=start, size=size, clsid=e[80:96]))
    root = ents[0]
    assert root['typ'] == 5
    ministream = b''.join(sec(i) for i in chain(root['start']))[:root['size']] if root['size'] else b''
    minifat = []
    if nmf:
        mfd = b''.join(sec(i) for i in chain(mf1))
        minifat = list(struct.unpack('<%dI' % (len(mfd) // 4), mfd))
    def key(n): return (len(n), n.upper())
    # walk the tree, checking it is a binary search tree
    streams = {}
    def walk(i, lo, hi):
        if i == 0xFFFFFFFF:
            return
        e = ents[i]
        k = key(e['name'])
        assert (lo is None or lo < k) and (hi is None or k < hi), ('tree order', e['name'])
        walk(e['l'], lo, k); walk(e['r'], k, hi)
        assert e['typ'] == 2
        if e['size'] < 4096:
            data, m = b'', e['start']
            while m != ENDOFCHAIN and len(data) < e['size']:
                data += ministream[m * 64:(m + 1) * 64]; m = minifat[m]
        else:
            data = b''.join(sec(s) for s in chain(e['start']))
        assert len(data) >= e['size'], e['name']
        streams[e['name']] = data[:e['size']]
    walk(root['c'], None, None)
    return root, streams

def main(path):
    b = open(path, 'rb').read()
    root, raw = read_cfb(b)
    import uuid
    print('root clsid', uuid.UUID(bytes_le=root['clsid']))
    st = {}
    for n, d in raw.items():
        dn, table = decode_name(n)
        st[('T:' if table else 'S:') + dn] = d
    print('streams:', sorted(st))
    pool, data = st['T:_StringPool'], st['T:_StringData']
    cp, flags = struct.unpack_from('<HH', pool)
    strings, off = [None], 0
    for i in range(4, len(pool), 4):
        ln, refs = struct.unpack_from('<HH', pool, i)
        strings.append(data[off:off + ln].decode('cp1252')); off += ln
        assert refs > 0, ('unreferenced string', strings[-1])
    assert off == len(data)
    print('codepage', cp, 'strings', len(strings) - 1)
    def table(stream, types):
        d = st.get('T:' + stream, b'')
        width = sum(2 if (t & 0x800) or (t & 0xFF) == 2 else 4 for t in types)
        assert len(d) % width == 0, (stream, len(d), width)
        n = len(d) // width
        cols, off = [], 0
        for t in types:
            w = 2 if (t & 0x800) or (t & 0xFF) == 2 else 4
            vals = []
            for r in range(n):
                v = struct.unpack_from('<H' if w == 2 else '<I', d, off + r * w)[0]
                if t & 0x800:
                    vals.append(strings[v] if v else None)
                elif v == 0:
                    vals.append(None)
                else:
                    vals.append(v - (0x8000 if w == 2 else 0x80000000))
            cols.append(vals); off += n * w
        return [tuple(c[r] for c in cols) for r in range(n)]
    tables = [r[0] for r in table('_Tables', [0x2D40])]
    cols = table('_Columns', [0x2D40, 0x2502, 0x0D40, 0x0502])
    print('tables:', tables)
    schema = {}
    for t, num, name, typ in cols:
        schema.setdefault(t, []).append((num, name, typ))
    for t in tables:
        sc = sorted(schema[t])
        assert [x[0] for x in sc] == list(range(1, len(sc) + 1))
        rows = table(t, [x[2] for x in sc])
        keyidx = [i for i, x in enumerate(sc) if x[2] & 0x2000]
        print(f'\n== {t} ({len(rows)} rows)  ' + ', '.join(f'{x[1]}:{x[2]:#06x}' for x in sc))
        for r in rows:
            for i, x in enumerate(sc):
                if r[i] is None:
                    assert x[2] & 0x1000, (t, x[1], 'null in NOT NULL column')
            print('  ', r)
    # summary information
    si = st['S:\x05SummaryInformation']
    off = struct.unpack_from('<I', si, 44)[0]
    size, count = struct.unpack_from('<II', si, off)
    print('\nsummary:')
    for k in range(count):
        pid, po = struct.unpack_from('<II', si, off + 8 + 8 * k)
        vt = struct.unpack_from('<I', si, off + po)[0]
        if vt == 30:
            n = struct.unpack_from('<I', si, off + po + 4)[0]; v = si[off + po + 8: off + po + 8 + n - 1].decode('cp1252')
        elif vt == 2: v = struct.unpack_from('<h', si, off + po + 4)[0]
        elif vt == 3: v = struct.unpack_from('<i', si, off + po + 4)[0]
        else: v = '(vt %d)' % vt
        print('  ', pid, v)
    # cabinet
    cab = st['S:rr.cab']
    sig, _, total, _, coff_files, _, vmin, vmaj, nfold, nfiles = struct.unpack_from('<4sIIIIIBBHH', cab)
    assert sig == b'MSCF' and total == len(cab), (sig, total, len(cab))
    data_off, ndata, comp = struct.unpack_from('<IHH', cab, 36)
    p, files = coff_files, []
    for _ in range(nfiles):
        size, fo, fold, dd, tt, att = struct.unpack_from('<IIHHHH', cab, p); p += 16
        e = cab.index(b'\0', p); files.append((cab[p:e].decode(), size, fo)); p = e + 1
    blob, p = b'', data_off
    for _ in range(ndata):
        cs, cb, cu = struct.unpack_from('<IHH', cab, p); assert cb == cu; blob += cab[p + 8:p + 8 + cb]; p += 8 + cb
    assert p == len(cab)
    print('\ncabinet:', [(n, s) for n, s, _ in files])
    return files, blob

if __name__ == '__main__':
    files, blob = main(sys.argv[1])
    for extra in sys.argv[2:]:
        name, path = extra.split('=')
        f = next(x for x in files if x[0] == name)
        assert blob[f[2]:f[2] + f[1]] == open(path, 'rb').read(), name
        print('cabinet file matches:', name)
