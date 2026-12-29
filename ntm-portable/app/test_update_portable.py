import io,json,pathlib,tempfile,unittest,zipfile,hashlib,threading
from unittest.mock import patch,MagicMock
import companion as c
import update_portable as u
class UpdateTests(unittest.TestCase):
    def make_zip(self,extra=None):
        files={"VERSION.txt":b"1.3.0\n","extension/manifest.json":b'{"version":"1.3.0"}',"extension/dashboard.js":b"// test",
          "NTM_Start.exe":b"MZ assistant fixture","NTM_Update.exe":b"MZ updater fixture","Start.cmd":b"start","Update_NTM.cmd":b"update","Rollback_NTM.cmd":b"rollback"}
        if extra:files.update(extra)
        b=io.BytesIO()
        with zipfile.ZipFile(b,"w") as z:
            for name,data in files.items():z.writestr(name,data)
        return b.getvalue()
    def test_install_rollback(self):
        files=u.package_files(self.make_zip(),"1.3.0")
        with tempfile.TemporaryDirectory() as t:
            root=pathlib.Path(t);(root/"VERSION.txt").write_text("1.2.0");(root/"private.json").write_text("keep")
            back=u.install(files,root)
            self.assertEqual((root/"VERSION.txt").read_text().strip(),"1.3.0")
            self.assertEqual((root/"private.json").read_text(),"keep")
            u.restore(back,root)
            self.assertEqual((root/"VERSION.txt").read_text(),"1.2.0")
            self.assertFalse((root/"NTM_Start.exe").exists())
            self.assertEqual((root/"private.json").read_text(),"keep")
    def test_auto_apply_wait_and_restart(self):
        raw=self.make_zip()
        with tempfile.TemporaryDirectory() as d:
            root=pathlib.Path(d);stage=root/"stage.zip";stage.write_bytes(raw)
            (root/"VERSION.txt").write_text("1.2.0")
            (root/"private.json").write_text("keep")
            with patch.object(u,"wait_for_exit") as wait,patch.object(u,"restart_helper") as restart:
                u.auto_apply(root,stage,"1.3.0",hashlib.sha256(raw).hexdigest())
                wait.assert_called_once_with(root);restart.assert_called_once_with(root)
            self.assertEqual((root/"VERSION.txt").read_text().strip(),"1.3.0")
            self.assertEqual((root/"private.json").read_text(),"keep")
            self.assertFalse(stage.exists())
            self.assertFalse((root/".ntm-auto-update.lock").exists())
    def test_auto_apply_reject_bad_checksum_and_locked(self):
        with tempfile.TemporaryDirectory() as d:
            root=pathlib.Path(d);stage=root/"stage.zip";raw=self.make_zip();stage.write_bytes(raw)
            (root/"VERSION.txt").write_text("1.2.0")
            with patch.object(u,"install") as install,patch.object(u,"restart_helper") as restart:
                with self.assertRaises(ValueError):u.auto_apply(root,stage,"1.3.0","0"*64)
                with patch.object(u,"wait_for_exit",side_effect=RuntimeError("locked")):
                    with self.assertRaises(RuntimeError):u.auto_apply(root,stage,"1.3.0",hashlib.sha256(raw).hexdigest())
                install.assert_not_called();restart.assert_not_called()
            self.assertEqual((root/"VERSION.txt").read_text().strip(),"1.2.0")
    def test_active_connection_prevents_shutdown(self):
        with patch.object(c,"INSTALL_ROOT",pathlib.Path("fake")),patch.object(c,"UPDATE_STAGE",(pathlib.Path("fake/release.zip"),"1.9.0","x")),patch.object(c,"UPDATE_STATE",{"state":"ready"}),patch.object(c,"JOBS",{"live":{"done":threading.Event()}}),patch.object(c.subprocess,"Popen") as spawn:
            self.assertTrue(c.update_status()["busy"])
            with self.assertRaisesRegex(ValueError,"AutoDL"):c.apply_update(MagicMock())
            spawn.assert_not_called()
    def test_idle_update_handoff_preserves_token(self):
        with tempfile.TemporaryDirectory() as d:
            root=pathlib.Path(d);folder=root/"stage";folder.mkdir()
            (root/"NTM_Update.exe").write_bytes(b"MZ fixture")
            with patch.object(c,"INSTALL_ROOT",root),patch.object(c,"UPDATE_STAGE",(folder/"release.zip","1.9.0","a"*64)),patch.object(c,"UPDATE_STATE",{"state":"ready"}),patch.object(c,"JOBS",{}),patch.object(c,"UPDATING",False),patch.object(c.subprocess,"Popen") as spawn,patch.object(c.threading,"Timer") as timer:
                server=MagicMock();c.apply_update(server)
                self.assertTrue(c.UPDATING)
                self.assertEqual(spawn.call_args.kwargs["env"]["NTM_RESTART_PAIR"],c.TOKEN)
                self.assertNotIn(c.TOKEN,spawn.call_args.args[0])
                self.assertEqual(timer.call_args.args[1],server.shutdown)
                timer.return_value.start.assert_called_once()
    def test_invalid_zip(self):
        for name in ("../evil.exe","slots.json","extension/../../evil.js"):
            with self.assertRaises(ValueError):u.package_files(self.make_zip({name:b"bad"}),"1.3.0")
        with self.assertRaises(ValueError):u.package_files(self.make_zip(),"1.4.0")
    def test_release_selection(self):
        def r(v,prerelease=False,asset=True):
            return {"tag_name":"ntm-v"+v,"prerelease":prerelease,"assets":[{"name":"NTM-Portable-v"+v+"-win-x64.zip","state":"uploaded"},{"name":"portable-manifest.json","state":"uploaded"}] if asset else []}
        self.assertEqual(u.select_release([r("1.3.0"),r("1.9.0",True),r("1.4.0",False,False),r("1.3.1")]),"1.3.1")
        self.assertFalse(u.trusted("https://github.com.evil.example/releases"))
        self.assertFalse(u.trusted("http://github.com/releases"))
if __name__=="__main__":unittest.main()

