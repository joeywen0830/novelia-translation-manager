"""Regression tests for redirected Windows console output and CI startup detection."""
import io, json, os, pathlib, queue, subprocess, sys, tempfile, unittest, urllib.error, urllib.request
from collections import deque
from unittest.mock import patch
import companion
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parent.parent))
import build_release

class StartupTests(unittest.TestCase):
    def test_legacy_console_utf8_and_token(self):
        raw=io.BytesIO()
        stream=io.TextIOWrapper(raw,encoding="cp1252",errors="strict")
        with patch.object(sys,"stdout",stream):
            companion.configure_console()
            companion.print_startup()
        result=raw.getvalue().decode("utf-8")
        self.assertIn("連線驗證碼",result)
        self.assertEqual(sum(bool(build_release.TOKEN_RE.fullmatch(line)) for line in result.splitlines()),1)
        self.assertIn(companion.TOKEN,result.splitlines())
        stream.detach()

    def test_reader_drains_token_after_exit(self):
        class Exited:
            def poll(self):return 1
        results=queue.Queue();results.put("Pairing code:");results.put("A"*43+"\r\n");results.put(None)
        self.assertEqual(build_release.wait_pairing(Exited(),results,deque(),.25),"A"*43)

    def test_reader_early_exit_and_diagnostic_redaction(self):
        class Exited:
            def poll(self):return 1
        results=queue.Queue();results.put("UnicodeEncodeError: legacy encoding");results.put(None)
        recent=deque()
        with self.assertRaisesRegex(RuntimeError,"exit=1"):
            build_release.wait_pairing(Exited(),results,recent,.25)
        self.assertIn("UnicodeEncodeError",recent[0])
        self.assertNotIn("A"*43,build_release.redact("token: "+"A"*43))

    def test_real_source_process_under_non_utf8_pipe(self):
        # Dynamic test port is confined to this subprocess (production remains 18766).
        # No SSH connections are made. Simulate the packaged process's redirected CP1252.
        import socket, threading
        with socket.socket() as s:
            s.bind(("127.0.0.1",0));port=s.getsockname()[1]
        with tempfile.TemporaryDirectory() as profile:
            env={**os.environ,"LOCALAPPDATA":profile,"PYTHONUTF8":"0","PYTHONIOENCODING":"cp1252:strict"}
            code=f"import companion; companion.paramiko=companion.paramiko or object(); companion.PORT={port}; companion.main()"
            p=subprocess.Popen([sys.executable,"-c",code],cwd=str(pathlib.Path(__file__).resolve().parent),env=env,
                stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,encoding="utf-8",errors="replace")
            results=queue.Queue()
            def reader():
                try:
                    for line in p.stdout:results.put(line)
                finally:results.put(None)
            t=threading.Thread(target=reader,daemon=True);t.start()
            try:
                token=build_release.wait_pairing(p,results,deque(),15)
                opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
                url=f"http://127.0.0.1:{port}/status"
                def req(code):return urllib.request.Request(url,data=b"{}",headers={"Authorization":"Bearer "+code,"Content-Type":"application/json","Origin":"chrome-extension://"+"a"*32})
                with opener.open(req(token),timeout=5) as r:
                    self.assertEqual(json.load(r)["jobs"],[])
                    self.assertEqual(r.headers.get("Access-Control-Allow-Origin"),"chrome-extension://"+"a"*32)
                with self.assertRaises(urllib.error.HTTPError) as failure:
                    opener.open(req("not-valid"),timeout=5)
                self.assertEqual(failure.exception.code,403)
            finally:
                p.terminate()
                try:p.wait(timeout=5)
                except subprocess.TimeoutExpired:p.kill();p.wait(timeout=5)
                t.join(5)
                p.stdout.close()

if __name__=="__main__":unittest.main()
