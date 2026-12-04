"""Build CoreCAM-<version>-x64.msi: a per-machine install suitable for Group Policy software installation."""
import os, sys, uuid, struct
sys.path.insert(0, os.path.dirname(__file__))
from msiwriter import Database, S, I2, I4, make_cab, write_cfb, summary_info, filetime

VERSION = sys.argv[1] if len(sys.argv) > 1 else '1.1.7'
EXE = sys.argv[2]
PDF = sys.argv[3]
OUT = sys.argv[4]

NS = uuid.UUID('7d0c3f52-0b5e-4f3e-9a51-5a9f3d6c1b20')
g = lambda name: '{' + str(uuid.uuid5(NS, name)).upper() + '}'
UPGRADE_CODE = g('upgrade-code')                 # never changes: ties every version together
PRODUCT_CODE = g('product-corecam-' + VERSION)           # new for each version (major upgrade)
PACKAGE_CODE = '{' + str(uuid.uuid4()).upper() + '}'

exe = open(EXE, 'rb').read()
pdf = open(PDF, 'rb').read()

db = Database()
db.table('Property', [('Property', S(72, key=True)), ('Value', S(0, loc=True))], [
    ('ProductCode', PRODUCT_CODE), ('ProductName', 'CoreCAM'), ('ProductVersion', VERSION),
    ('Manufacturer', 'CoreCAM'), ('ProductLanguage', '1033'), ('UpgradeCode', UPGRADE_CODE),
    ('ALLUSERS', '1'), ('ARPNOMODIFY', '1'), ('ARPCOMMENTS', 'CNC job setup and machine control for GRBL routers'),
    ('DESKTOP_SHORTCUT', '1'), ('SecureCustomProperties', 'OLDERFOUND;NEWERFOUND'),
])
db.table('Directory', [('Directory', S(72, key=True)), ('Directory_Parent', S(72, null=True)), ('DefaultDir', S(255, loc=True))], [
    ('TARGETDIR', None, 'SourceDir'),
    ('ProgramFiles64Folder', 'TARGETDIR', '.'),
    ('INSTALLDIR', 'ProgramFiles64Folder', 'CORECAM|CoreCAM'),
    ('ProgramMenuFolder', 'TARGETDIR', '.'),
    ('DesktopFolder', 'TARGETDIR', '.'),
])
C64, CREG = 256, 256 | 4
db.table('Component', [('Component', S(72, key=True)), ('ComponentId', S(38, null=True)), ('Directory_', S(72)),
                       ('Attributes', I2()), ('Condition', S(255, null=True)), ('KeyPath', S(72, null=True))], [
    ('CExe', g('corecam-c-exe'), 'INSTALLDIR', C64, None, 'fExe'),
    ('CManual', g('corecam-c-manual'), 'INSTALLDIR', C64, None, 'fManual'),
    ('CStartMenu', g('corecam-c-startmenu'), 'ProgramMenuFolder', CREG, None, 'rStartMenu'),
    ('CDesktop', g('corecam-c-desktop'), 'DesktopFolder', CREG, 'DESKTOP_SHORTCUT="1"', 'rDesktop'),
])
db.table('Feature', [('Feature', S(38, key=True)), ('Feature_Parent', S(38, null=True)), ('Title', S(64, null=True, loc=True)),
                     ('Description', S(255, null=True, loc=True)), ('Display', I2(null=True)), ('Level', I2()),
                     ('Directory_', S(72, null=True)), ('Attributes', I2())], [
    ('Main', None, 'CoreCAM', 'CoreCAM and its manual', 1, 1, 'INSTALLDIR', 0),
])
db.table('FeatureComponents', [('Feature_', S(38, key=True)), ('Component_', S(72, key=True))],
         [('Main', c) for c in ('CExe', 'CManual', 'CStartMenu', 'CDesktop')])
db.table('File', [('File', S(72, key=True)), ('Component_', S(72)), ('FileName', S(255, loc=True)), ('FileSize', I4()),
                  ('Version', S(72, null=True)), ('Language', S(20, null=True)), ('Attributes', I2(null=True)), ('Sequence', I2())], [
    ('fExe', 'CExe', 'CORECAM.EXE|CoreCAM.exe', len(exe), VERSION + '.0', '2057', 512, 1),
    ('fManual', 'CManual', 'CORECA~1.PDF|CoreCAM Manual.pdf', len(pdf), None, None, 512, 2),
])
db.table('Media', [('DiskId', I2(key=True)), ('LastSequence', I2()), ('DiskPrompt', S(64, null=True, loc=True)),
                   ('Cabinet', S(255, null=True)), ('VolumeLabel', S(32, null=True)), ('Source', S(72, null=True))], [
    (1, 2, None, '#rr.cab', None, None),
])
db.streams['rr.cab'] = make_cab([('fExe', exe), ('fManual', pdf)])
db.table('Shortcut', [('Shortcut', S(72, key=True)), ('Directory_', S(72)), ('Name', S(128, loc=True)), ('Component_', S(72)),
                      ('Target', S(72)), ('Arguments', S(255, null=True)), ('Description', S(255, null=True, loc=True)),
                      ('Hotkey', I2(null=True)), ('Icon_', S(72, null=True)), ('IconIndex', I2(null=True)),
                      ('ShowCmd', I2(null=True)), ('WkDir', S(72, null=True))], [
    ('sStart', 'ProgramMenuFolder', 'CORECAM|CoreCAM', 'CStartMenu', '[#fExe]', None, 'Set up CNC jobs and run the router', None, None, None, None, 'INSTALLDIR'),
    ('sManual', 'ProgramMenuFolder', 'CORECA~1|CoreCAM Manual', 'CStartMenu', '[#fManual]', None, 'Instruction manual for CoreCAM and the Genmitsu 4040-PRO MAX', None, None, None, None, 'INSTALLDIR'),
    ('sDesktop', 'DesktopFolder', 'CORECAM|CoreCAM', 'CDesktop', '[#fExe]', None, 'Set up CNC jobs and run the router', None, None, None, None, 'INSTALLDIR'),
])
db.table('Registry', [('Registry', S(72, key=True)), ('Root', I2()), ('Key', S(255, loc=True)), ('Name', S(255, null=True, loc=True)),
                      ('Value', S(0, null=True, loc=True)), ('Component_', S(72))], [
    ('rStartMenu', 2, r'Software\CoreCAM', 'StartMenuShortcuts', '1', 'CStartMenu'),
    ('rDesktop', 2, r'Software\CoreCAM', 'DesktopShortcut', '1', 'CDesktop'),
])
db.table('Upgrade', [('UpgradeCode', S(38, key=True)), ('VersionMin', S(20, key=True, null=True)), ('VersionMax', S(20, key=True, null=True)),
                     ('Language', S(255, key=True, null=True)), ('Attributes', I4(key=True)), ('Remove', S(255, null=True)),
                     ('ActionProperty', S(72))], [
    (UPGRADE_CODE, '0.0.0', VERSION, None, 0x300, None, 'OLDERFOUND'),          # older versions, and Router Ready 1.0.0 (same number, old name): removed first
    (UPGRADE_CODE, '1.9.0', '1.9.255', None, 0x300, None, 'OLDERFOUND'),        # early test builds 1.9.x (before the 1.0 renumbering): removed too
    (UPGRADE_CODE, VERSION, '1.9.0', None, 0x002, None, 'NEWERFOUND'),          # newer 1.x present: detect only
])
db.table('LaunchCondition', [('Condition', S(255, key=True)), ('Description', S(255, loc=True))], [
    ('NOT NEWERFOUND', 'A newer version of CoreCAM is already installed.'),
    ('VersionNT64', 'CoreCAM needs 64-bit Windows.'),
])
SEQ = [('Action', S(72, key=True)), ('Condition', S(255, null=True)), ('Sequence', I2(null=True))]
db.table('InstallExecuteSequence', SEQ, [
    ('FindRelatedProducts', None, 25), ('LaunchConditions', None, 100), ('ValidateProductID', None, 700),
    ('CostInitialize', None, 800), ('FileCost', None, 900), ('CostFinalize', None, 1000), ('MigrateFeatureStates', None, 1200),
    ('InstallValidate', None, 1400), ('InstallInitialize', None, 1500), ('RemoveExistingProducts', None, 1501),
    ('ProcessComponents', None, 1600), ('UnpublishFeatures', None, 1800), ('RemoveRegistryValues', None, 2600),
    ('RemoveShortcuts', None, 3200), ('RemoveFiles', None, 3500), ('InstallFiles', None, 4000), ('CreateShortcuts', None, 4500),
    ('WriteRegistryValues', None, 5000), ('RegisterUser', None, 6000), ('RegisterProduct', None, 6100),
    ('PublishFeatures', None, 6300), ('PublishProduct', None, 6400), ('InstallFinalize', None, 6600),
])
db.table('InstallUISequence', SEQ, [
    ('FindRelatedProducts', None, 25), ('LaunchConditions', None, 100), ('ValidateProductID', None, 700),
    ('CostInitialize', None, 800), ('FileCost', None, 900), ('CostFinalize', None, 1000), ('MigrateFeatureStates', None, 1200),
    ('ExecuteAction', None, 1300),
])
db.table('AdminExecuteSequence', SEQ, [
    ('CostInitialize', None, 800), ('FileCost', None, 900), ('CostFinalize', None, 1000), ('InstallValidate', None, 1400),
    ('InstallInitialize', None, 1500), ('InstallAdminPackage', None, 3900), ('InstallFiles', None, 4000), ('InstallFinalize', None, 6600),
])
db.table('AdminUISequence', SEQ, [
    ('CostInitialize', None, 800), ('FileCost', None, 900), ('CostFinalize', None, 1000), ('ExecuteAction', None, 1300),
])
db.table('AdvtExecuteSequence', SEQ, [
    ('CostInitialize', None, 800), ('CostFinalize', None, 1000), ('InstallValidate', None, 1400), ('InstallInitialize', None, 1500),
    ('CreateShortcuts', None, 4500), ('RegisterProduct', None, 6100), ('PublishFeatures', None, 6300), ('PublishProduct', None, 6400),
    ('InstallFinalize', None, 6600),
])

streams = db.build_streams()
streams['\x05SummaryInformation'] = summary_info([
    (1, 2, 1252),                                   # codepage
    (2, 30, 'Installation Database'),               # title
    (3, 30, 'CoreCAM'),                        # subject
    (4, 30, 'CoreCAM'),                        # author
    (5, 30, 'Installer, CNC, GRBL'),                # keywords
    (6, 30, 'CoreCAM ' + VERSION + ' for 64-bit Windows'),
    (7, 30, 'x64;1033'),                            # template: platform;language
    (9, 30, PACKAGE_CODE),                          # revision number = package code
    (12, 64, filetime()), (13, 64, filetime()),     # created, saved
    (14, 3, 200),                                   # page count = minimum installer version (2.0, needed for x64)
    (15, 3, 2),                                     # word count: long file names, compressed (files in a cabinet)
    (18, 30, 'CoreCAM build script'),          # creating application
    (19, 3, 2),                                     # security: read-only recommended
])
open(OUT, 'wb').write(write_cfb(streams))
print(f'wrote {OUT}: {os.path.getsize(OUT):,} bytes, product {PRODUCT_CODE}, upgrade {UPGRADE_CODE}')
