"""Offline release checks. No external commands or credentials."""
import hashlib
import importlib.util
import io
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import zipfile

spec=importlib.util.spec_from_file_location('release',Path(__file__).with_name('run.py'))
app=importlib.util.module_from_spec(spec)
spec.loader.exec_module(app)
head='b'*40
payload=b'Linux runtime'
checksum=hashlib.sha256(payload).hexdigest()


class TestRelease(unittest.TestCase):
    def test_ternary_fix_before_commit_and_read_only_gate_before_push(self):
        for message in ('Release',None):
            events=[]
            def git(*args):
                events.append(args[0])
                if args[0]=='branch':
                    return 'codex/test'
                if args[0]=='rev-parse':
                    return head if args[1]=='HEAD' else 'a'*40
                if args[0]=='push':
                    self.fail('unexpected push')
                return ''

            def check(command,**options):
                self.assertEqual(command[:2],['node','scripts/fix-ternaries.mjs'])
                self.assertTrue(options['check'])
                events.append(command[-1])
                if command[-1]=='--check':
                    raise app.sp.CalledProcessError(1,command)

            with patch.object(app,'git',side_effect=git), patch.object(app.sp,'run',side_effect=check):
                with self.assertRaises(app.sp.CalledProcessError):
                    app.publish(message)
            self.assertEqual([event for event in events if event in ('--staged','commit','--check')],
                             ['--staged','commit','--check'] if message else ['--check'])

    def test_require_green_ci_on_exact_revision_and_event(self):
        run=dict(event='push',head_sha=head,head_branch='main',path='.github/workflows/ci.yml',
                 head_repository={'full_name':app.REPO},repository={'full_name':app.REPO},
                 status='completed',conclusion='success',id=7)
        for override in [{'event':'workflow_dispatch'},{'head_sha':'a'*40},{'head_branch':'other'},
                         {'conclusion':'cancelled'},{'head_repository':{'full_name':'another/repo'}},
                         {'path':'wrong.yml'}]:
            with patch.object(app,'api',return_value={'workflow_runs':[{**run,**override},run]}):
                with self.assertRaises(ValueError):
                    app.successful_run(head,'push','main')
        with patch.object(app,'api',side_effect=[{'workflow_runs':[run]},{'jobs':[dict(name='verify',conclusion='skipped')]}]):
            with self.assertRaises(ValueError):
                app.successful_run(head,'push','main')

    def test_bounded_zip_and_independent_digest(self):
        for case in ('extra','mismatch','invalid','ok'):
            with tempfile.TemporaryDirectory() as temp, zipfile.ZipFile(io.BytesIO(),'w') as z:
                z.writestr(app.RUNTIME,payload)
                z.writestr(app.RUNTIME+'.sha256',checksum+'  '+app.RUNTIME+'\n')
                if case=='extra':
                    z.writestr('../outside','no')
                if case=='ok':
                    app.unpack_zip(z,Path(temp),checksum)
                    self.assertEqual((Path(temp)/app.RUNTIME).read_bytes(),payload)
                else:
                    with self.assertRaises(ValueError):
                        app.unpack_zip(z,Path(temp),{'mismatch':'a'*64,'invalid':'','extra':checksum}[case])
                    self.assertFalse(list(Path(temp).iterdir()))

    def test_block_changed_main_and_busy_room_before_ssh(self):
        with patch.object(app,'api',return_value={'sha':'a'*40}), patch.object(app.sp,'check_output') as command:
            with self.assertRaises(ValueError):
                app.deploy(head,checksum,None)
            command.assert_not_called()
        with patch.object(app,'api',return_value={'sha':head}), patch.object(app,'git',side_effect=['','tree','tree']), \
             patch.object(app.urllib.request,'urlopen') as connect, patch.object(app.sp,'check_output') as command:
            response=connect.return_value.__enter__.return_value
            response.geturl.return_value='https://67.jeshio.ru/health'
            response.read.return_value=app.json.dumps(dict(ok=True,rooms=1,draining=False,release=dict(commit='a'*40,dirty=False)))
            with self.assertRaisesRegex(ValueError,'комнаты'):
                app.deploy(head,checksum,None)
            command.assert_not_called()

    def test_read_only_check_never_publishes_or_calls_ssh(self):
        with patch.object(app.sys,'argv',['run.py','--check',head]), patch.object(app,'check_source'), \
             patch.object(app,'publish') as publish,patch.object(app,'deploy') as deploy, patch.object(app,'runtime') as inspect:
            app.main()
            inspect.assert_called_once()
            publish.assert_not_called()
            deploy.assert_not_called()


if __name__=='__main__':
    unittest.main()
