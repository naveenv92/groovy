#!/usr/bin/env python3
"""Remove only Groovy's development profile before an automatically signed device build."""
import os
from pathlib import Path
import plistlib
import subprocess
import sys


def matches(profile, bundle_id, team_id):
    if not isinstance(profile, dict):
        return False
    entitlements = profile.get('Entitlements', {})
    teams = profile.get('TeamIdentifier', [])
    if not isinstance(entitlements, dict) or not isinstance(teams, list):
        return False
    identifier = entitlements.get('application-identifier', '')
    return (isinstance(identifier, str)
            and bool(identifier.partition('.')[0])
            and identifier.partition('.')[2] == bundle_id
            and team_id in teams
            and entitlements.get('get-task-allow') is True)


def main():
    if (os.environ.get('PLATFORM_NAME') != 'iphoneos'
            or os.environ.get('CODE_SIGNING_ALLOWED') == 'NO'
            or os.environ.get('CODE_SIGN_STYLE') != 'Automatic'):
        print('Groovy provisioning: skipped (not an automatically signed device build).')
        return 0
    bundle_id = os.environ.get('PRODUCT_BUNDLE_IDENTIFIER', '')
    team_id = os.environ.get('DEVELOPMENT_TEAM', '')
    if bundle_id != 'com.naveenv92.groovy' or not team_id:
        print('Groovy provisioning: skipped (missing or unexpected app signing settings).')
        return 0
    removed = 0
    roots = [Path.home() / 'Library/MobileDevice/Provisioning Profiles',
             Path.home() / 'Library/Developer/Xcode/UserData/Provisioning Profiles']
    for root in roots:
        for path in root.glob('*.mobileprovision'):
            if path.is_symlink() or not path.is_file():
                continue
            try:
                decoded = subprocess.run(['/usr/bin/security', 'cms', '-D', '-i', str(path)],
                                         capture_output=True, timeout=10, check=True)
                profile = plistlib.loads(decoded.stdout)
            except (subprocess.SubprocessError, OSError, ValueError):
                print('warning: Groovy provisioning: could not decode ' + path.name, file=sys.stderr)
                continue
            if matches(profile, bundle_id, team_id):
                try:
                    path.unlink()
                except OSError:
                    print('error: Groovy provisioning: could not remove ' + path.name, file=sys.stderr)
                    return 1
                removed += 1
    print('Groovy provisioning: removed {} matching cached development profile(s).'.format(removed))
    return 0


if __name__ == '__main__':
    sys.exit(main())
