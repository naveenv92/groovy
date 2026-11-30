import contextlib
import importlib.util
import io
import os
from pathlib import Path
import plistlib
import subprocess
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('refresh_provisioning', Path(__file__).resolve().parents[1] / 'scripts/refresh-provisioning.py')
refresh = importlib.util.module_from_spec(spec)
spec.loader.exec_module(refresh)


class ProvisioningTests(unittest.TestCase):
    def test_removes_only_matching_development_profiles_from_both_caches(self):
        with tempfile.TemporaryDirectory() as directory:
            home = Path(directory)
            old = home / 'Library/MobileDevice/Provisioning Profiles'
            new = home / 'Library/Developer/Xcode/UserData/Provisioning Profiles'
            old.mkdir(parents=True)
            new.mkdir(parents=True)
            def profile(path, identifier='PREFIX.com.naveenv92.groovy', team='TEAM', development=True):
                path.write_bytes(plistlib.dumps({'TeamIdentifier': [team], 'Entitlements': {'application-identifier': identifier, 'get-task-allow': development}}))
                return path
            matching = [profile(old / 'old.mobileprovision'), profile(new / 'new.mobileprovision')]
            preserved = [profile(new / 'other-app.mobileprovision', identifier='PREFIX.com.example.other'),
                         profile(new / 'other-team.mobileprovision', team='OTHER'),
                         profile(new / 'wildcard.mobileprovision', identifier='PREFIX.*'),
                         profile(new / 'distribution.mobileprovision', development=False),
                         profile(new / 'suffix.mobileprovision', identifier='PREFIX.other.com.naveenv92.groovy')]
            bad = new / 'bad.mobileprovision'
            bad.write_bytes(b'not a plist')
            link = new / 'link.mobileprovision'
            link.symlink_to(preserved[0])
            env = {'PLATFORM_NAME': 'iphoneos', 'CODE_SIGN_STYLE': 'Automatic', 'PRODUCT_BUNDLE_IDENTIFIER': 'com.naveenv92.groovy', 'DEVELOPMENT_TEAM': 'TEAM'}
            def decode(command, **kwargs):
                return subprocess.CompletedProcess(command, 0, stdout=Path(command[-1]).read_bytes())
            with patch.dict(os.environ, env, clear=True), patch.object(refresh.Path, 'home', return_value=home), patch.object(refresh.subprocess, 'run', side_effect=decode), contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
                self.assertEqual(refresh.main(), 0)
                self.assertEqual(refresh.main(), 0)  # Missing matches are safe on subsequent builds.
            self.assertTrue(all(not path.exists() for path in matching))
            self.assertTrue(all(path.exists() for path in preserved))
            self.assertTrue(bad.exists())
            self.assertTrue(link.is_symlink())

    def test_simulator_unsigned_manual_or_unknown_target_never_decodes_profiles(self):
        base = {'PLATFORM_NAME': 'iphoneos', 'CODE_SIGN_STYLE': 'Automatic', 'PRODUCT_BUNDLE_IDENTIFIER': 'com.naveenv92.groovy', 'DEVELOPMENT_TEAM': 'TEAM'}
        for changes in [{'PLATFORM_NAME': 'iphonesimulator'}, {'CODE_SIGNING_ALLOWED': 'NO'}, {'CODE_SIGN_STYLE': 'Manual'}, {'PRODUCT_BUNDLE_IDENTIFIER': 'com.example.other'}, {'DEVELOPMENT_TEAM': ''}]:
            with self.subTest(changes=changes), patch.dict(os.environ, {**base, **changes}, clear=True), patch.object(refresh.subprocess, 'run') as decode, contextlib.redirect_stdout(io.StringIO()):
                self.assertEqual(refresh.main(), 0)
                decode.assert_not_called()

    def test_malformed_metadata_never_matches(self):
        for profile in [None, [], {'Entitlements': []}, {'TeamIdentifier': 'TEAM'}, {'Entitlements': {'application-identifier': 1}}]:
            self.assertFalse(refresh.matches(profile, 'com.naveenv92.groovy', 'TEAM'))


if __name__ == '__main__':
    unittest.main()
