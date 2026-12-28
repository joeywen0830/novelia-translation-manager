"""Runs on the Windows GitHub runner, after PyInstaller builds both EXEs."""
import hashlib, json, os, pathlib, queue, re, subprocess, tempfile, threading, time, urllib.error, urllib.request, zipfile
from collections import deque
ROOT=pathlib.Path(__file__).resolve().parent
APP=ROOT/"app"
DIST=ROOT/"dist"
VERSION=(APP/"VERSION.txt").read_text().strip()
assert re.fullmatch(r"\d+\.\d+\.\d+",VERSION)
assert json.loads((APP/"extension/manifest.json").read_text(encoding="utf-8"))["version"]==VERSION
TOKEN_RE=re.compile(r"[A-Za-z0-9_-]{43}")
def redact(line):
    return re.sub(r"(?<![A-Za-z0-9_-])[A-Za-z0-9_-]{43}(?![A-Za-z0-9_-])","[pairing code hidden]",line)
def wait_pairing(p, lines, recent, timeout=120):
    end=time.monotonic()+timeout
    while time.monotonic()<end:
        try:line=lines.get(timeout=min(.5,max(.001,end-time.monotonic())))
        except queue.Empty:
            # Drain queued lines even after exit; the reader supplies EOF.
            continue
        if line is None:
            raise RuntimeError(f"Packaged assistant exited before printing pairing code (exit={p.poll()}).")
        line=line.strip().lstrip("\ufeff")
        if TOKEN_RE.fullmatch(line):return line
        recent.append(redact(line))
    raise RuntimeError(f"Timed out waiting for pairing code after {timeout}s (exit={p.poll()}).")
def smoke():
    start=DIST/"NTM_Start.exe"
    subprocess.run([str(start),"--self-test"],check=True,timeout=120)
    subprocess.run([str(DIST/"NTM_Update.exe"),"--self-test"],check=True,timeout=120)
    # Test the actual packaged process and authenticated API with a fresh profile.
    with tempfile.TemporaryDirectory(prefix="ntm-smoke-") as profile:
        p=subprocess.Popen([str(start)],stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,encoding="utf-8",errors="replace",
            env={**os.environ,"LOCALAPPDATA":profile,"PYTHONUTF8":"1","PYTHONIOENCODING":"utf-8"})
        lines=queue.Queue()
        recent=deque(maxlen=24)
        def reader():
            try:
                for line in p.stdout:lines.put(line)
            finally:lines.put(None)
        threading.Thread(target=reader,daemon=True).start()
        try:
            token=wait_pairing(p,lines,recent)
            print("Packaged assistant pairing code received (hidden).",flush=True)
            # Loopback requests must not go through environment-configured proxies.
            opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
            def request(code):
                headers={"Authorization":"Bearer "+code,"Content-Type":"application/json","Origin":"chrome-extension://"+"a"*32}
                return opener.open(urllib.request.Request("http://127.0.0.1:18766/status",data=b"{}",headers=headers),timeout=10)
            with request(token) as r:
                d=json.load(r)
                assert d["dpapi"] is True and d["jobs"]==[] and d["profiles"]==[]
                assert r.headers.get("Access-Control-Allow-Origin")=="chrome-extension://"+"a"*32
            try:
                with request("invalid-ntm-test-token"):pass
            except urllib.error.HTTPError as e:
                if e.code!=403:raise
            else:raise RuntimeError("Invalid pairing code unexpectedly accepted")
            print("Packaged Windows loopback API smoke test OK (authenticated, invalid code rejected).",flush=True)
        except Exception:
            # Report startup errors, but never log the pairing code itself.
            while True:
                try:line=lines.get_nowait()
                except queue.Empty:break
                if line is not None:recent.append(redact(line.rstrip()))
            print("Assistant startup diagnostics (pairing code redacted):",flush=True)
            for line in recent:print(line,flush=True)
            raise
        finally:
            # PyInstaller onefile can have parent and child processes.
            if p.poll() is None:
                subprocess.run(["taskkill","/PID",str(p.pid),"/T","/F"],capture_output=True,timeout=15)
            try:p.wait(timeout=10)
            except subprocess.TimeoutExpired:p.kill();p.wait(timeout=10)
def package():
    output=ROOT/"release";output.mkdir(exist_ok=True)
    file=f"NTM-Portable-v{VERSION}-win-x64.zip";out=output/file
    with zipfile.ZipFile(out,"w",zipfile.ZIP_DEFLATED) as z:
        for n in ("NTM_Start.exe","NTM_Update.exe"):z.write(DIST/n,n)
        for n in ("Start.cmd","Update_NTM.cmd","Rollback_NTM.cmd","VERSION.txt","README.txt"):z.write(APP/n,n)
        for p in sorted((APP/"extension").rglob("*")):
            if p.is_file():z.write(p,p.relative_to(APP).as_posix())
    with zipfile.ZipFile(out) as z:assert z.testzip() is None
    manifest={"version":VERSION,"platform":"windows-x64","file":file,"sha256":hashlib.sha256(out.read_bytes()).hexdigest()}
    (output/"portable-manifest.json").write_text(json.dumps(manifest,indent=2)+"\n",encoding="utf-8")
    # Validate actual package with updater's policy before publishing.
    import sys
    sys.path.insert(0,str(APP));import update_portable
    update_portable.package_files(out.read_bytes(),VERSION)
    print("Portable release validated:",file)
if __name__=="__main__":smoke();package()

