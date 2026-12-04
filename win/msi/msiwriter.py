"""Minimal Windows Installer (.msi) writer.

Writes an uncompressed cabinet, the MSI database tables (string pool + column-major table streams),
the summary information stream, and packs everything into an OLE compound file (MS-CFB, version 3).
Only what a simple per-machine file + shortcut installer needs.
"""
import struct, uuid, time

# ---------------------------------------------------------------- cabinet (no compression)
def dos_datetime(t):
    lt = time.localtime(t)
    d = ((lt.tm_year - 1980) << 9) | (lt.tm_mon << 5) | lt.tm_mday
    tm = (lt.tm_hour << 11) | (lt.tm_min << 5) | (lt.tm_sec // 2)
    return d, tm

def make_cab(files, set_id=0x5252):
    """files: list of (name_in_cab, bytes). Returns cabinet bytes (one folder, stored, no checksums)."""
    now = time.time()
    d, tm = dos_datetime(now)
    blob = b''.join(data for _, data in files)
    blocks = [blob[i:i + 0x8000] for i in range(0, len(blob), 0x8000)] or [b'']
    hdr_size, folder_size = 36, 8
    cffiles = b''
    off = 0
    for name, data in files:
        cffiles += struct.pack('<IIHHHH', len(data), off, 0, d, tm, 0x20) + name.encode('ascii') + b'\0'
        off += len(data)
    coff_files = hdr_size + folder_size
    coff_data = coff_files + len(cffiles)
    cfdata = b''.join(struct.pack('<IHH', 0, len(b), len(b)) + b for b in blocks)
    total = coff_data + len(cfdata)
    header = struct.pack('<4sIIIIIBBHHHHH', b'MSCF', 0, total, 0, coff_files, 0, 3, 1, 1, len(files), 0, set_id, 0)
    folder = struct.pack('<IHH', coff_data, len(blocks), 0)
    out = header + folder + cffiles + cfdata
    assert len(out) == total
    return out

# ---------------------------------------------------------------- MSI stream names
MIME = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz._'

def encode_stream_name(name, table):
    out = [chr(0x4840)] if table else []
    i = 0
    while i < len(name):
        c = name[i]
        m = MIME.find(c) if ord(c) < 0x80 else -1
        if m >= 0:
            if i + 1 < len(name) and ord(name[i + 1]) < 0x80 and MIME.find(name[i + 1]) >= 0:
                out.append(chr(0x3800 + m + (MIME.find(name[i + 1]) << 6)))
                i += 2
                continue
            out.append(chr(0x4800 + m))
        else:
            out.append(c)
        i += 1
    s = ''.join(out)
    assert len(s) <= 31, name
    return s

# ---------------------------------------------------------------- column types
VALID, LOCAL, STRING, NULLABLE, KEY = 0x100, 0x200, 0x800, 0x1000, 0x2000

def S(n=0, key=False, null=False, loc=False): return VALID | STRING | n | (KEY if key else 0) | (NULLABLE if null else 0) | (LOCAL if loc else 0)
def I2(key=False, null=False): return VALID | 2 | (KEY if key else 0) | (NULLABLE if null else 0)
def I4(key=False, null=False): return VALID | 4 | (KEY if key else 0) | (NULLABLE if null else 0)

def is_string(t): return bool(t & STRING)
def int_size(t): return t & 0xFF

# ---------------------------------------------------------------- database
class Database:
    def __init__(self, codepage=1252):
        self.codepage = codepage
        self.tables = {}   # name -> (columns [(name, type)], rows [tuple])
        self.streams = {}  # raw stream name (not encoded) -> bytes, e.g. 'rr.cab'

    def table(self, name, columns, rows):
        for r in rows:
            assert len(r) == len(columns), (name, r)
        self.tables[name] = (columns, list(rows))

    def build_streams(self):
        """Return {encoded stream name: bytes} for all database streams."""
        # string pool: every string used in the tables, plus table and column names
        strings = set()
        for tname, (cols, rows) in self.tables.items():
            strings.add(tname)
            for cname, ctype in cols:
                strings.add(cname)
            for r in rows:
                for (cname, ctype), v in zip(cols, r):
                    if is_string(ctype) and v is not None:
                        assert isinstance(v, str), (tname, cname, v)
                        strings.add(v)
        strings.discard('')
        ordered = sorted(strings, key=lambda s: s.encode('cp1252'))
        sid = {s: i + 1 for i, s in enumerate(ordered)}
        refs = {s: 0 for s in ordered}

        def ref(s):
            if s is None or s == '':
                return 0
            refs[s] += 1
            return sid[s]

        out = {}

        def encode_table(cols, rows):
            # rows sorted by primary key (stored values, string ids sort like the strings themselves)
            def key(r):
                k = []
                for (cname, ctype), v in zip(cols, r):
                    if ctype & KEY:
                        if is_string(ctype):
                            k.append(sid.get(v, 0) if v else 0)
                        else:
                            k.append(-1 << 40 if v is None else v)
                return k
            rows = sorted(rows, key=key)
            data = b''
            for ci, (cname, ctype) in enumerate(cols):
                for r in rows:
                    v = r[ci]
                    if is_string(ctype):
                        data += struct.pack('<H', ref(v))
                    elif int_size(ctype) == 2:
                        if v is None:
                            assert ctype & NULLABLE, cname
                            data += struct.pack('<H', 0)
                        else:
                            data += struct.pack('<H', (v + 0x8000) & 0xFFFF)
                    else:
                        if v is None:
                            assert ctype & NULLABLE, cname
                            data += struct.pack('<I', 0)
                        else:
                            data += struct.pack('<I', (v + 0x80000000) & 0xFFFFFFFF)
            return data

        tnames = sorted(self.tables, key=lambda s: sid[s])
        # _Tables and _Columns describe the user tables
        out[encode_stream_name('_Tables', True)] = encode_table([('Name', S(64, key=True))], [(t,) for t in tnames])
        colrows = []
        for t in tnames:
            for i, (cname, ctype) in enumerate(self.tables[t][0]):
                colrows.append((t, i + 1, cname, ctype - 0x8000 if ctype >= 0x8000 else ctype))
        out[encode_stream_name('_Columns', True)] = encode_table(
            [('Table', S(64, key=True)), ('Number', I2(key=True)), ('Name', S(64)), ('Type', I2())], colrows)
        for t in tnames:
            cols, rows = self.tables[t]
            if rows:
                out[encode_stream_name(t, True)] = encode_table(cols, rows)
        # string pool and data (after every reference has been counted)
        pool = struct.pack('<HH', self.codepage, 0)
        sdata = b''
        for s in ordered:
            b = s.encode('cp1252')
            assert len(b) < 0x10000
            pool += struct.pack('<HH', len(b), min(refs[s], 0xFFFF))
            sdata += b
        out[encode_stream_name('_StringPool', True)] = pool
        out[encode_stream_name('_StringData', True)] = sdata
        for name, data in self.streams.items():
            out[encode_stream_name(name, False)] = data
        return out

# ---------------------------------------------------------------- summary information
def summary_info(props):
    """props: list of (pid, vt, value). Returns the \x05SummaryInformation stream."""
    FMTID = uuid.UUID('F29F85E0-4FF9-1068-AB91-08002B27B3D9').bytes_le
    values = b''
    offsets = []
    base = 8 + 8 * len(props)
    for pid, vt, v in props:
        offsets.append((pid, base + len(values)))
        if vt == 2:      # VT_I2
            b = struct.pack('<Ih2x', 2, v)
        elif vt == 3:    # VT_I4
            b = struct.pack('<Ii', 3, v)
        elif vt == 30:   # VT_LPSTR
            s = v.encode('cp1252') + b'\0'
            b = struct.pack('<II', 30, len(s)) + s
            b += b'\0' * (-len(b) % 4)
        elif vt == 64:   # VT_FILETIME
            b = struct.pack('<IQ', 64, v)
        else:
            raise ValueError(vt)
        values += b
    section = struct.pack('<II', base + len(values), len(props)) + b''.join(struct.pack('<II', p, o) for p, o in offsets) + values
    header = struct.pack('<HHI16sI', 0xFFFE, 0, 0x00020006, b'\0' * 16, 1) + FMTID + struct.pack('<I', 48)
    return header + section

def filetime(t=None):
    return int(((t or time.time()) + 11644473600) * 10_000_000)

# ---------------------------------------------------------------- compound file (MS-CFB v3)
FREESECT, ENDOFCHAIN, FATSECT, DIFSECT, NOSTREAM = 0xFFFFFFFF, 0xFFFFFFFE, 0xFFFFFFFD, 0xFFFFFFFC, 0xFFFFFFFF
MSI_CLSID = uuid.UUID('000C1084-0000-0000-C000-000000000046').bytes_le

def cfb_name_key(n):
    return (len(n), n.upper())

def write_cfb(streams, root_clsid=MSI_CLSID):
    """streams: {name: bytes}, all directly under the root storage."""
    SEC, MINI, CUTOFF = 512, 64, 4096
    names = sorted(streams, key=cfb_name_key)
    sectors = []          # list of 512-byte chunks
    fat = []              # next pointers

    def alloc(data):
        if not data:
            return ENDOFCHAIN
        start = len(sectors)
        n = (len(data) + SEC - 1) // SEC
        data = data + b'\0' * (n * SEC - len(data))
        for i in range(n):
            sectors.append(data[i * SEC:(i + 1) * SEC])
            fat.append(start + i + 1 if i < n - 1 else ENDOFCHAIN)
        return start

    # mini stream for small streams
    mini = b''
    minifat = []
    starts = {}
    for n in names:
        d = streams[n]
        if 0 < len(d) < CUTOFF:
            first = len(mini) // MINI
            k = (len(d) + MINI - 1) // MINI
            mini += d + b'\0' * (k * MINI - len(d))
            for i in range(k):
                minifat.append(first + i + 1 if i < k - 1 else ENDOFCHAIN)
            starts[n] = first
    for n in names:
        d = streams[n]
        if len(d) >= CUTOFF:
            starts[n] = alloc(d)
        elif not d:
            starts[n] = ENDOFCHAIN
    mini_start = alloc(mini) if mini else ENDOFCHAIN
    minifat_bytes = b''.join(struct.pack('<I', v) for v in minifat)
    minifat_bytes += struct.pack('<I', FREESECT) * (-len(minifat) % (SEC // 4))
    minifat_start = alloc(minifat_bytes) if minifat else ENDOFCHAIN
    n_minifat = len(minifat_bytes) // SEC if minifat else 0

    # directory: root + one entry per stream, as a balanced binary tree (all black is allowed)
    ids = {n: i + 1 for i, n in enumerate(names)}
    left, right = {}, {}

    def build(lo, hi):
        if lo > hi:
            return NOSTREAM
        mid = (lo + hi) // 2
        n = names[mid]
        left[n] = build(lo, mid - 1)
        right[n] = build(mid + 1, hi)
        return ids[n]
    root_child = build(0, len(names) - 1)

    def entry(name, typ, l, r, child, clsid, start, size):
        nb = name.encode('utf-16-le') + b'\0\0' if name is not None else b''
        assert len(nb) <= 64, name
        return (nb + b'\0' * (64 - len(nb)) + struct.pack('<HBB', len(nb), typ, 1 if typ else 0) +
                struct.pack('<III', l, r, child) + clsid + struct.pack('<I', 0) + struct.pack('<QQ', 0, 0) +
                struct.pack('<IQ', start, size))
    dirents = [entry('Root Entry', 5, NOSTREAM, NOSTREAM, root_child, root_clsid, mini_start, len(mini))]
    for n in names:
        dirents.append(entry(n, 2, left[n], right[n], NOSTREAM, b'\0' * 16, starts[n], len(streams[n])))
    while len(dirents) % 4:
        dirents.append(entry(None, 0, NOSTREAM, NOSTREAM, NOSTREAM, b'\0' * 16, 0, 0))
    dir_start = alloc(b''.join(dirents))

    # FAT and DIFAT sectors
    data_sectors = len(sectors)
    nfat = ndifat = 0
    while True:
        total = data_sectors + nfat + ndifat
        need_fat = (total + 127) // 128
        need_difat = 0 if need_fat <= 109 else (need_fat - 109 + 126) // 127
        if need_fat == nfat and need_difat == ndifat:
            break
        nfat, ndifat = need_fat, need_difat
    fat_ids = list(range(data_sectors, data_sectors + nfat))
    difat_ids = list(range(data_sectors + nfat, data_sectors + nfat + ndifat))
    fat += [FATSECT] * nfat + [DIFSECT] * ndifat
    fat += [FREESECT] * (nfat * 128 - len(fat))
    fat_bytes = b''.join(struct.pack('<I', v) for v in fat)
    for i in range(nfat):
        sectors.append(fat_bytes[i * SEC:(i + 1) * SEC])
    rest = fat_ids[109:]
    for i in range(ndifat):
        chunk = rest[i * 127:(i + 1) * 127]
        chunk += [FREESECT] * (127 - len(chunk))
        nxt = difat_ids[i + 1] if i + 1 < ndifat else ENDOFCHAIN
        sectors.append(b''.join(struct.pack('<I', v) for v in chunk) + struct.pack('<I', nxt))
    head_difat = fat_ids[:109] + [FREESECT] * (109 - min(109, len(fat_ids)))
    header = (b'\xD0\xCF\x11\xE0\xA1\xB1\x1A\xE1' + b'\0' * 16 + struct.pack('<HHHHH', 0x3E, 3, 0xFFFE, 9, 6) + b'\0' * 6 +
              struct.pack('<IIIIIIIII', 0, nfat, dir_start, 0, CUTOFF, minifat_start, n_minifat,
                          difat_ids[0] if ndifat else ENDOFCHAIN, ndifat) +
              b''.join(struct.pack('<I', v) for v in head_difat))
    assert len(header) == 512
    return header + b''.join(sectors)
