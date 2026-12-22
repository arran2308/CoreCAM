"""Writes a Windows Installer database (.msi) without Windows.

An .msi is a compound file (a small file system in one file) holding database tables, a summary and a cabinet with
the installed files. This module knows the formats. package.py says what CoreCAM installs.
"""
import struct
import time
import uuid

# ---- column types ----
# Bits 10 and 11 say what a column holds: 0 = long number, 0x400 = short number, 0x800 = binary data, 0xC00 = text.
KEY, NULL, LOCAL = 0x2000, 0x1000, 0x200
_STORED, _SHORT, _TEXT = 0x100, 0x400, 0xC00


def text(size=0, flags=0):
    return _STORED | _TEXT | size | flags


def short(flags=0):
    return _STORED | _SHORT | 2 | flags


def long(flags=0):
    return _STORED | 4 | flags


# ---- cabinet: the files, stored one after another in 32 KB blocks ----
def cabinet(files):
    """files: [(name, bytes)]"""
    now = time.localtime()
    date = (now.tm_year - 1980) << 9 | now.tm_mon << 5 | now.tm_mday
    clock = now.tm_hour << 11 | now.tm_min << 5 | now.tm_sec // 2
    body = b''.join(data for _, data in files)
    blocks = [body[i:i + 0x8000] for i in range(0, len(body), 0x8000)]
    entries, offset = b'', 0
    for name, data in files:
        entries += struct.pack('<IIHHHH', len(data), offset, 0, date, clock, 0x20) + name.encode('ascii') + b'\0'
        offset += len(data)
    first_entry = 36 + 8                                # after the header and the one folder record
    first_block = first_entry + len(entries)
    stored = b''.join(struct.pack('<IHH', 0, len(b), len(b)) + b for b in blocks)
    header = struct.pack('<4sIIIIIBBHHHHH', b'MSCF', 0, first_block + len(stored), 0, first_entry, 0, 3, 1, 1,
                         len(files), 0, 0x5252, 0)
    return header + struct.pack('<IHH', first_block, len(blocks), 0) + entries + stored


# ---- names: Windows Installer squeezes two characters into one ----
_LETTERS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz._'


def stream_name(name, table=False):
    out, i = '\u4840' if table else '', 0
    while i < len(name):
        a = _LETTERS.find(name[i])
        b = _LETTERS.find(name[i + 1]) if i + 1 < len(name) else -1
        if a < 0:
            out += name[i]
        elif b < 0:
            out += chr(0x4800 + a)
        else:
            out += chr(0x3800 + a + (b << 6))
            i += 1
        i += 1
    if len(out) > 31:
        raise ValueError('name too long: ' + name)
    return out


# ---- database: each table is stored a column at a time, with text replaced by numbers in a shared list ----
class Database:
    def __init__(self):
        self.tables, self.files = {}, {}

    def table(self, name, columns, rows):
        """columns: {name: type}; rows: [tuple]"""
        for row in rows:
            if len(row) != len(columns):
                raise ValueError(f'{name}: {row}')
            for (column, kind), value in zip(columns.items(), row):
                if value is None and not kind & NULL:
                    raise ValueError(f'{name}.{column} needs a value')
        self.tables[name] = columns, rows

    def streams(self):
        words = set(self.tables)
        for columns, rows in self.tables.values():
            words.update(columns)
            words.update(v for row in rows for v in row if isinstance(v, str) and v)
        words = sorted(words, key=lambda w: w.encode('cp1252'))
        number, uses = {w: i for i, w in enumerate(words, 1)}, dict.fromkeys(words, 0)

        def pack(columns, rows):
            kinds = list(columns.values())

            def order(row):
                return [number.get(v, 0) if k & _TEXT == _TEXT else (-1 if v is None else v) for k, v in zip(kinds, row) if k & KEY]
            rows, out = sorted(rows, key=order), []
            for i, kind in enumerate(kinds):
                for value in (row[i] for row in rows):
                    if kind & _TEXT == _TEXT:
                        if value:
                            uses[value] += 1
                        out.append(struct.pack('<H', number.get(value, 0)))
                    elif kind & _SHORT:
                        out.append(struct.pack('<H', 0 if value is None else value + 0x8000 & 0xFFFF))
                    else:
                        out.append(struct.pack('<I', 0 if value is None else value + 0x80000000 & 0xFFFFFFFF))
            return b''.join(out)

        listing = [(t, i, column, kind) for t, (columns, _) in self.tables.items() for i, (column, kind) in enumerate(columns.items(), 1)]
        out = {
            stream_name('_Tables', True): pack({'Name': text(64, KEY)}, [(t,) for t in self.tables]),
            stream_name('_Columns', True): pack({'Table': text(64, KEY), 'Number': short(KEY), 'Name': text(64), 'Type': short()}, listing),
        }
        for name, (columns, rows) in self.tables.items():
            if rows:
                out[stream_name(name, True)] = pack(columns, rows)
        coded = [w.encode('cp1252') for w in words]
        out[stream_name('_StringPool', True)] = struct.pack('<HH', 1252, 0) + b''.join(struct.pack('<HH', len(c), uses[w]) for c, w in zip(coded, words))
        out[stream_name('_StringData', True)] = b''.join(coded)
        out.update((stream_name(name), data) for name, data in self.files.items())
        return out


# ---- summary: the properties Windows reads before it opens the database ----
def summary(properties):
    """properties: {id: text, int (32-bit) or ('short', int) or ('time', seconds)}"""
    values, index = b'', b''
    for key, value in properties.items():
        index += struct.pack('<II', key, 8 + 8 * len(properties) + len(values))
        if isinstance(value, str):
            coded = value.encode('cp1252') + b'\0'
            values += struct.pack('<II', 30, len(coded)) + coded + b'\0' * (-len(coded) % 4)
        elif isinstance(value, int):
            values += struct.pack('<Ii', 3, value)
        elif value[0] == 'short':
            values += struct.pack('<Ihxx', 2, value[1])
        else:
            values += struct.pack('<IQ', 64, int((value[1] + 11644473600) * 10_000_000))
    format_id = uuid.UUID('F29F85E0-4FF9-1068-AB91-08002B27B3D9').bytes_le
    return (struct.pack('<HHI16sI', 0xFFFE, 0, 0x20006, b'', 1) + format_id + struct.pack('<I', 48)
            + struct.pack('<II', 8 + len(index) + len(values), len(properties)) + index + values)


# ---- compound file, version 3: 512-byte sectors, with small streams packed together in 64-byte ones ----
_FREE, _END, _FAT, _DIFAT = 0xFFFFFFFF, 0xFFFFFFFE, 0xFFFFFFFD, 0xFFFFFFFC
_INSTALLER = uuid.UUID('000C1084-0000-0000-C000-000000000046').bytes_le


def _words(values):
    return struct.pack(f'<{len(values)}I', *values)


class _Chain:
    """Blocks of one size, and the list that says which block follows which."""

    def __init__(self, size):
        self.size, self.data, self.next = size, [], []

    def add(self, data):
        if not data:
            return _END
        first, count = len(self.next), -(-len(data) // self.size)
        self.data.append(data.ljust(count * self.size, b'\0'))
        self.next += [*range(first + 1, first + count), _END]
        return first


def compound_file(streams):
    """streams: {name: bytes}"""
    names = sorted(streams, key=lambda n: (len(n), n.upper()))
    big, small = _Chain(512), _Chain(64)
    start = {n: small.add(streams[n]) for n in names if len(streams[n]) < 4096}
    start.update((n, big.add(streams[n])) for n in names if len(streams[n]) >= 4096)
    packed = b''.join(small.data)
    packed_start = big.add(packed)
    small_list = _words(small.next + [_FREE] * (-len(small.next) % 128))
    small_list_start = big.add(small_list)

    # The directory is a sorted tree, so Windows can find a name quickly.
    left, right = {}, {}

    def tree(lo, hi):
        if lo > hi:
            return _FREE
        mid = (lo + hi) // 2
        left[mid], right[mid] = tree(lo, mid - 1), tree(mid + 1, hi)
        return mid + 1

    def entry(name, kind, before, after, child, owner, first, size):
        coded = name.encode('utf-16-le') + b'\0\0' if name else b''
        return struct.pack('<64sHBBIII16sI16xIQ', coded, len(coded), kind, 1 if kind else 0, before, after, child, owner, 0, first, size)
    top = tree(0, len(names) - 1)
    directory = [entry('Root Entry', 5, _FREE, _FREE, top, _INSTALLER, packed_start, len(packed))]
    directory += [entry(n, 2, left[i], right[i], _FREE, b'', start[n], len(streams[n])) for i, n in enumerate(names)]
    directory += [entry('', 0, _FREE, _FREE, _FREE, b'', 0, 0)] * (-len(directory) % 4)
    directory_start = big.add(b''.join(directory))

    # The sector list is kept in sectors too, so it has to count itself. Past 109 of them, their places overflow
    # from the header into sectors of their own.
    used, lists, extras = len(big.next), 0, 0
    while True:
        need = -(-(used + lists + extras) // 128)
        more = -(-max(0, need - 109) // 127)
        if (need, more) == (lists, extras):
            break
        lists, extras = need, more
    places = list(range(used, used + lists))
    sectors = big.next + [_FAT] * lists + [_DIFAT] * extras
    sectors += [_FREE] * (lists * 128 - len(sectors))
    overflow = b''
    for i in range(extras):
        chunk = places[109 + 127 * i:109 + 127 * (i + 1)]
        overflow += _words(chunk + [_FREE] * (127 - len(chunk)) + [used + lists + i + 1 if i + 1 < extras else _END])
    header = struct.pack('<8s16x5H6x9I', b'\xD0\xCF\x11\xE0\xA1\xB1\x1A\xE1', 0x3E, 3, 0xFFFE, 9, 6, 0, lists, directory_start, 0, 4096,
                         small_list_start, len(small_list) // 512, used + lists if extras else _END, extras)
    header += _words((places + [_FREE] * 109)[:109])
    return header + b''.join(big.data) + _words(sectors) + overflow
