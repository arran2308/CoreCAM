"""Builds the CoreCAM installer:  python3 package.py VERSION CoreCAM.exe "CoreCAM Guide.pdf" out.msi

It installs for every user of the computer, silently if asked, so Group Policy can assign it.
"""
import os
import sys
import time
import uuid

from msi import KEY, LOCAL, NULL, Database, cabinet, compound_file, long, short, summary, text

ABOUT = 'Turns DXF drawings into G-code for the Genmitsu 4040-PRO MAX and Warco DNC18'
# These identify CoreCAM to Windows. Changing any of them breaks upgrades from versions already installed.
FAMILY = uuid.UUID('7d0c3f52-0b5e-4f3e-9a51-5a9f3d6c1b20')


def code(name):
    return '{' + str(uuid.uuid5(FAMILY, name)).upper() + '}'


def build(version, exe, guide):
    upgrade = code('upgrade-code')
    db = Database()

    db.table('Property', {'Property': text(72, KEY), 'Value': text(0, LOCAL)}, [
        ('ProductName', 'CoreCAM'), ('ProductVersion', version), ('Manufacturer', 'CoreCAM'), ('ProductLanguage', '1033'),
        ('ProductCode', code('product-corecam-' + version)), ('UpgradeCode', upgrade),
        ('ALLUSERS', '1'), ('ARPNOMODIFY', '1'), ('ARPCOMMENTS', ABOUT), ('DESKTOP_SHORTCUT', '1'),
        ('SecureCustomProperties', 'OLDERFOUND;NEWERFOUND'),
    ])
    db.table('LaunchCondition', {'Condition': text(255, KEY), 'Description': text(255, LOCAL)}, [
        ('VersionNT64', 'CoreCAM needs 64-bit Windows.'),
        ('NOT NEWERFOUND', 'A newer version of CoreCAM is already installed.'),
    ])
    # Every older version is removed first. A newer one stops the installation.
    db.table('Upgrade', {'UpgradeCode': text(38, KEY), 'VersionMin': text(20, KEY | NULL), 'VersionMax': text(20, KEY | NULL),
                         'Language': text(255, KEY | NULL), 'Attributes': long(KEY), 'Remove': text(255, NULL), 'ActionProperty': text(72)}, [
        (upgrade, '0.0.0', version, None, 0x300, None, 'OLDERFOUND'),
        (upgrade, version, None, None, 0x002, None, 'NEWERFOUND'),
    ])

    # What goes where. The short names before the bar are for old 8.3 file systems.
    db.table('Directory', {'Directory': text(72, KEY), 'Directory_Parent': text(72, NULL), 'DefaultDir': text(255, LOCAL)}, [
        ('TARGETDIR', None, 'SourceDir'),
        ('ProgramFiles64Folder', 'TARGETDIR', '.'), ('INSTALLDIR', 'ProgramFiles64Folder', 'CORECAM|CoreCAM'),
        ('ProgramMenuFolder', 'TARGETDIR', '.'), ('DesktopFolder', 'TARGETDIR', '.'),
    ])
    x64, x64_registry = 0x100, 0x104
    components = [
        ('CExe', code('corecam-c-exe'), 'INSTALLDIR', x64, None, 'fExe'),
        ('CManual', code('corecam-c-manual'), 'INSTALLDIR', x64, None, 'fManual'),
        ('CStartMenu', code('corecam-c-startmenu'), 'ProgramMenuFolder', x64_registry, None, 'rStartMenu'),
        ('CDesktop', code('corecam-c-desktop'), 'DesktopFolder', x64_registry, 'DESKTOP_SHORTCUT="1"', 'rDesktop'),
    ]
    db.table('Component', {'Component': text(72, KEY), 'ComponentId': text(38, NULL), 'Directory_': text(72), 'Attributes': short(),
                           'Condition': text(255, NULL), 'KeyPath': text(72, NULL)}, components)
    db.table('Feature', {'Feature': text(38, KEY), 'Feature_Parent': text(38, NULL), 'Title': text(64, NULL | LOCAL), 'Description': text(255, NULL | LOCAL),
                         'Display': short(NULL), 'Level': short(), 'Directory_': text(72, NULL), 'Attributes': short()}, [
        ('Main', None, 'CoreCAM', 'CoreCAM and its guide', 1, 1, 'INSTALLDIR', 0),
    ])
    db.table('FeatureComponents', {'Feature_': text(38, KEY), 'Component_': text(72, KEY)}, [('Main', c[0]) for c in components])

    vital = 512
    db.table('File', {'File': text(72, KEY), 'Component_': text(72), 'FileName': text(255, LOCAL), 'FileSize': long(), 'Version': text(72, NULL),
                      'Language': text(20, NULL), 'Attributes': short(NULL), 'Sequence': short()}, [
        ('fExe', 'CExe', 'CORECAM.EXE|CoreCAM.exe', len(exe), version + '.0', '2057', vital, 1),
        ('fManual', 'CManual', 'CORECA~1.PDF|CoreCAM Guide.pdf', len(guide), None, None, vital, 2),
    ])
    db.table('Media', {'DiskId': short(KEY), 'LastSequence': short(), 'DiskPrompt': text(64, NULL | LOCAL), 'Cabinet': text(255, NULL),
                       'VolumeLabel': text(32, NULL), 'Source': text(72, NULL)}, [(1, 2, None, '#rr.cab', None, None)])
    db.files['rr.cab'] = cabinet([('fExe', exe), ('fManual', guide)])

    # A shortcut's component needs a registry value to show that it is installed.
    purpose = 'Turn a DXF drawing into CNC files'
    db.table('Shortcut', {'Shortcut': text(72, KEY), 'Directory_': text(72), 'Name': text(128, LOCAL), 'Component_': text(72), 'Target': text(72),
                          'Arguments': text(255, NULL), 'Description': text(255, NULL | LOCAL), 'Hotkey': short(NULL), 'Icon_': text(72, NULL),
                          'IconIndex': short(NULL), 'ShowCmd': short(NULL), 'WkDir': text(72, NULL)}, [
        (name, folder, label, component, target, None, tip, None, None, None, None, 'INSTALLDIR') for name, folder, label, component, target, tip in [
            ('sStart', 'ProgramMenuFolder', 'CORECAM|CoreCAM', 'CStartMenu', '[#fExe]', purpose),
            ('sManual', 'ProgramMenuFolder', 'CORECA~1|CoreCAM Guide', 'CStartMenu', '[#fManual]', 'How to use CoreCAM, the Genmitsu and the Warco DNC18'),
            ('sDesktop', 'DesktopFolder', 'CORECAM|CoreCAM', 'CDesktop', '[#fExe]', purpose),
        ]])
    machine_wide = 2
    db.table('Registry', {'Registry': text(72, KEY), 'Root': short(), 'Key': text(255, LOCAL), 'Name': text(255, NULL | LOCAL),
                          'Value': text(0, NULL | LOCAL), 'Component_': text(72)}, [
        ('rStartMenu', machine_wide, r'Software\CoreCAM', 'StartMenuShortcuts', '1', 'CStartMenu'),
        ('rDesktop', machine_wide, r'Software\CoreCAM', 'DesktopShortcut', '1', 'CDesktop'),
    ])

    # What Windows Installer does, in order, each way it can be run.
    check = {'FindRelatedProducts': 25, 'LaunchConditions': 100, 'ValidateProductID': 700}
    cost = {'CostInitialize': 800, 'FileCost': 900, 'CostFinalize': 1000}
    begin = {'InstallValidate': 1400, 'InstallInitialize': 1500}
    publish = {'RegisterProduct': 6100, 'PublishFeatures': 6300, 'PublishProduct': 6400}
    sequences = {
        'InstallExecuteSequence': {**check, **cost, 'MigrateFeatureStates': 1200, **begin, 'RemoveExistingProducts': 1501, 'ProcessComponents': 1600,
                                   'UnpublishFeatures': 1800, 'RemoveRegistryValues': 2600, 'RemoveShortcuts': 3200, 'RemoveFiles': 3500,
                                   'InstallFiles': 4000, 'CreateShortcuts': 4500, 'WriteRegistryValues': 5000, 'RegisterUser': 6000, **publish,
                                   'InstallFinalize': 6600},
        'InstallUISequence': {**check, **cost, 'MigrateFeatureStates': 1200, 'ExecuteAction': 1300},
        'AdminExecuteSequence': {**cost, **begin, 'InstallAdminPackage': 3900, 'InstallFiles': 4000, 'InstallFinalize': 6600},
        'AdminUISequence': {**cost, 'ExecuteAction': 1300},
        'AdvtExecuteSequence': {'CostInitialize': 800, 'CostFinalize': 1000, **begin, 'CreateShortcuts': 4500, **publish, 'InstallFinalize': 6600},
    }
    for name, actions in sequences.items():
        db.table(name, {'Action': text(72, KEY), 'Condition': text(255, NULL), 'Sequence': short(NULL)}, [(a, None, n) for a, n in actions.items()])

    now = time.time()
    streams = db.streams()
    streams['\x05SummaryInformation'] = summary({
        1: ('short', 1252), 2: 'Installation Database', 3: 'CoreCAM', 4: 'CoreCAM', 5: 'Installer, CNC, CAM, GRBL, DDCS',
        6: f'CoreCAM {version} for 64-bit Windows', 7: 'x64;1033', 9: '{' + str(uuid.uuid4()).upper() + '}',
        12: ('time', now), 13: ('time', now), 14: 200, 15: 2, 18: 'CoreCAM build script', 19: 2,
    })                                      # 14: needs Windows Installer 2.0; 15: files are in a cabinet; 19: read-only advised
    return compound_file(streams)


if __name__ == '__main__':
    version, exe, guide, out = sys.argv[1:]
    with open(exe, 'rb') as e, open(guide, 'rb') as g, open(out, 'wb') as o:
        o.write(build(version, e.read(), g.read()))
    print(f'{os.path.basename(out)}: {os.path.getsize(out):,} bytes')
