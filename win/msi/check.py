"""Reads an installer back and checks it:  python3 check.py out.msi CoreCAM.exe "CoreCAM Guide.pdf" VERSION

Shares no code with msi.py, so a mistake in the writer cannot hide itself.
"""
import struct
import sys

END, FREE = 0xFFFFFFFE, 0xFFFFFFFF
LETTERS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz._'


def words(b):
    return struct.unpack(f'<{len(b) // 4}I', b)


def read_streams(b):
    assert b[:8] == bytes.fromhex('d0cf11e0a1b11ae1') and len(b) % 512 == 0
    sector = lambda i: b[512 * (i + 1):512 * (i + 2)]
    lists, directory, _, _, small_start, _, extra, extras = words(b[44:76])
    places = [p for p in words(b[76:512]) if p != FREE]
    while extra != END:
        *more, extra = words(sector(extra))
        places += [p for p in more if p != FREE]
        extras -= 1
    assert len(places) == lists and extras == 0
    follow = [n for p in places for n in words(sector(p))]

    def chain(i, nexts, get):
        out, seen = [], set()
        while i != END:
            assert i not in seen, 'a loop in the file'
            seen.add(i)
            out.append(get(i))
            i = nexts[i]
        return b''.join(out)
    whole = lambda i: chain(i, follow, sector)
    raw = whole(directory)
    entries = [struct.unpack('<64sHBBIII16sI16xIQ', raw[i:i + 128]) for i in range(0, len(raw), 128)]
    packed, small_next = whole(entries[0][9]), words(whole(small_start))
    streams, order = {}, []

    def walk(i):
        if i == FREE:
            return
        coded, size, _, _, left, right, _, _, _, start, length = entries[i]
        name = coded[:size - 2].decode('utf-16-le')
        walk(left)
        order.append((len(name), name.upper()))
        data = chain(start, small_next, lambda k: packed[64 * k:64 * k + 64]) if length < 4096 else whole(start)
        assert len(data) >= length
        streams[name] = data[:length]
        walk(right)
    walk(entries[0][6])
    assert order == sorted(order), 'the directory is out of order'
    return streams


def plain(name):
    out = ''
    for c in map(ord, name):
        if 0x3800 <= c < 0x4800:
            out += LETTERS[c - 0x3800 & 63] + LETTERS[c - 0x3800 >> 6]
        elif 0x4800 <= c < 0x4840:
            out += LETTERS[c - 0x4800]
        else:
            out += '!' if c == 0x4840 else chr(c)
    return out


def read_tables(streams):
    pool, data = streams['!_StringPool'], streams['!_StringData'].decode('cp1252')
    strings, at = [None], 0
    for i in range(4, len(pool), 4):
        size, uses = struct.unpack_from('<HH', pool, i)
        assert uses, 'text that nothing uses'
        strings.append(data[at:at + size])
        at += size
    assert at == len(data)

    def table(name, kinds):
        b, out, at = streams.get('!' + name, b''), [], 0
        assert all(k & 0x100 and k & 0xC00 in (0, 0x400, 0xC00) for k in kinds), f'{name}: a column of an unknown kind'
        assert all(k & 255 == {0: 4, 0x400: 2}.get(k & 0xC00, k & 255) for k in kinds), f'{name}: a number of the wrong size'
        width = [2 if k & 0x400 else 4 for k in kinds]
        assert len(b) % sum(width) == 0, name
        n = len(b) // sum(width)
        for k, w in zip(kinds, width):
            v = struct.unpack_from(f'<{n}{"H" if w == 2 else "I"}', b, at)
            at += n * w
            out.append([strings[x] if k & 0xC00 == 0xC00 else None if x == 0 else x - (1 << 8 * w - 1) for x in v])
            assert k & 0x1000 or None not in out[-1], f'{name}: a value is missing'
        return list(zip(*out))
    columns = {}
    for t, i, c, k in table('_Columns', [0x2D40, 0x2502, 0x0D40, 0x0502]):
        columns.setdefault(t, []).append((i, c, k))
    out = {}
    for (t,) in table('_Tables', [0x2D40]):
        cs = sorted(columns[t])
        out[t] = [dict(zip([c for _, c, _ in cs], row)) for row in table(t, [k for _, _, k in cs])]
    return out


def read_cabinet(b):
    assert b[:4] == b'MSCF' and struct.unpack_from('<I', b, 8)[0] == len(b)
    count = struct.unpack_from('<H', b, 28)[0]
    at, blocks = struct.unpack_from('<IH', b, 36)
    p, entries, body = struct.unpack_from('<I', b, 16)[0], [], b''
    for _ in range(count):
        size, offset = struct.unpack_from('<II', b, p)
        end = b.index(b'\0', p + 16)
        entries.append((b[p + 16:end].decode(), offset, size))
        p = end + 1
    for _ in range(blocks):
        size = struct.unpack_from('<H', b, at + 4)[0]
        body += b[at + 8:at + 8 + size]
        at += 8 + size
    assert at == len(b)
    return {name: body[o:o + s] for name, o, s in entries}


if __name__ == '__main__':
    msi, exe, guide, version = sys.argv[1:]
    streams = {plain(k): v for k, v in read_streams(open(msi, 'rb').read()).items()}
    tables = read_tables(streams)
    files = read_cabinet(streams['rr.cab'])
    assert files == {'fExe': open(exe, 'rb').read(), 'fManual': open(guide, 'rb').read()}, 'the files differ'
    prop = {r['Property']: r['Value'] for r in tables['Property']}
    assert prop['ProductVersion'] == version and prop['ALLUSERS'] == '1'
    assert prop['UpgradeCode'] == '{56A99796-517B-5A41-8E3A-EC6B7F2CE96A}', 'older versions would not be replaced'
    known = {k: {r[c] for r in tables[k]} for k, c in [('Component', 'Component'), ('Directory', 'Directory'), ('File', 'File'), ('Registry', 'Registry')]}
    for r in tables['Component']:
        assert r['Directory_'] in known['Directory'] and r['KeyPath'] in known['File'] | known['Registry']
    for t in ('File', 'Shortcut', 'Registry', 'FeatureComponents'):
        assert all(r['Component_'] in known['Component'] for r in tables[t]), t
    assert {r['Shortcut'] for r in tables['Shortcut']} == {'sStart', 'sManual', 'sDesktop'}
    print(f'installer checked: {len(tables)} tables, {len(files)} files, version {version}')
