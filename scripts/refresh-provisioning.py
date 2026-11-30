#!/usr/bin/env python3
"""Remove only Groovy's development profile while Xcode is closed."""
import json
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
    for process in ['Xcode', 'xcodebuild']:
        running = subprocess.run(['/usr/bin/pgrep', '-x', process], capture_output=True)
        if running.returncode != 1:
            print('Quit Xcode and stop active xcodebuild commands before refreshing profiles; a build may already have selected one.', file=sys.stderr)
            return 1
    project = Path(__file__).resolve().parents[1] / 'ios/App/App.xcodeproj/project.pbxproj'
    try:
        decoded = subprocess.run(['/usr/bin/plutil', '-convert', 'json', '-o', '-', str(project)],
                                 capture_output=True, check=True)
        objects = json.loads(decoded.stdout)['objects']
        target = next(value for value in objects.values() if value.get('isa') == 'PBXNativeTarget' and value.get('name') == 'App')
        configs = objects[target['buildConfigurationList']]['buildConfigurations']
        settings = next(objects[key]['buildSettings'] for key in configs if objects[key]['name'] == 'Debug')
        bundle_id = settings.get('PRODUCT_BUNDLE_IDENTIFIER', '')
        team_id = settings.get('DEVELOPMENT_TEAM', '')
        if bundle_id != 'com.naveenv92.groovy' or not team_id or settings.get('CODE_SIGN_STYLE') != 'Automatic':
            raise ValueError('Unexpected signing settings')
    except (subprocess.SubprocessError, OSError, ValueError, KeyError, StopIteration):
        print('Could not read Groovy automatic signing settings; no profiles removed.', file=sys.stderr)
        return 1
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
