"""Novelia Translation Manager: authenticated, loopback-only SSH companion."""
import sys, shlex, base64, hashlib, hmac, json, os, re, secrets, select, socket, socketserver, threading, time, uuid, ctypes, subprocess, tempfile, shutil
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
try:
    import paramiko
except ImportError:
    paramiko = None

PORT=18766
VERSION="1.6.21"
# The same pairing code is passed only to the restarted local helper, never on the command line.
_restart_token=os.environ.pop("NTM_RESTART_PAIR","")
TOKEN=_restart_token if re.fullmatch(r"[A-Za-z0-9_-]{43}",_restart_token) else secrets.token_urlsafe(32)
del _restart_token
LOCK=threading.RLock()
JOBS={}
UPDATING=False
UPDATE_STATE={"state":"idle","version":VERSION}
UPDATE_STAGE=None
INSTALL_ROOT=Path(sys.executable).resolve().parent if getattr(sys,"frozen",False) else None
KNOWN={}
PROFILES={}
PROFILE_FILE=Path(os.environ.get("LOCALAPPDATA",str(Path.home()/".local/share")))/"NoveliaTranslationManager"/"slots.json"
PATTERN=re.compile(r"ssh\s+(?:-p\s+(\d+)\s+([a-zA-Z0-9_.-]+)@([a-zA-Z0-9.-]+)|([a-zA-Z0-9_.-]+)@([a-zA-Z0-9.-]+)\s+-p\s+(\d+))",re.I)

def parse_command(command):
    if not isinstance(command,str) or len(command)>1000: raise ValueError("登入指令格式不正確")
    m=PATTERN.fullmatch(command.strip())
    if not m: raise ValueError("請貼上 AutoDL 原始 SSH 指令，例如 ssh -p 50562 root@connect.example.com")
    port,user,host=(m.group(1),m.group(2),m.group(3)) if m.group(1) else (m.group(6),m.group(4),m.group(5))
    if not 1<=int(port)<=65535 or host.startswith("-"): raise ValueError("SSH 連線資料無效")
    return host.lower(),int(port),user
def local_port(value):
    if isinstance(value,bool) or not re.fullmatch(r"\d+",str(value)): raise ValueError("本機連接埠必須是數字")
    n=int(value)
    if not 1024<=n<=65535 or n==PORT: raise ValueError("本機連接埠須介於 1024–65535，且不可使用 18766")
    return n
def command_hash(ssh): return hashlib.sha256(repr(ssh).encode()).hexdigest()
def fingerprint(key): return "SHA256:"+base64.b64encode(hashlib.sha256(key.asbytes()).digest()).decode().rstrip("=")
def dpapi(data, decrypt=False):
    if os.name!="nt": raise RuntimeError("只有 Windows 支援本工具的密碼加密儲存")
    from ctypes import wintypes
    class BLOB(ctypes.Structure):
        _fields_=[("cbData",wintypes.DWORD),("pbData",ctypes.POINTER(ctypes.c_ubyte))]
    buf=ctypes.create_string_buffer(data)
    src=BLOB(len(data),ctypes.cast(buf,ctypes.POINTER(ctypes.c_ubyte)))
    dst=BLOB()
    crypt=ctypes.windll.crypt32
    func=crypt.CryptUnprotectData if decrypt else crypt.CryptProtectData
    func.restype=wintypes.BOOL
    if not func(ctypes.byref(src),None,None,None,None,1,ctypes.byref(dst)): raise ctypes.WinError()
    try: return ctypes.string_at(dst.pbData,dst.cbData)
    finally: ctypes.windll.kernel32.LocalFree(ctypes.cast(dst.pbData,ctypes.c_void_p))
def load_profiles():
    try:
        raw=json.loads(PROFILE_FILE.read_text(encoding="utf-8"))
        if isinstance(raw,dict):
            for k,v in raw.items():
                try:
                    if isinstance(v,dict) and str(local_port(k))==k: PROFILES[k]=v
                except ValueError: pass
    except (OSError,ValueError): pass
def save_profiles():
    PROFILE_FILE.parent.mkdir(parents=True,exist_ok=True)
    tmp=PROFILE_FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps(PROFILES,ensure_ascii=False,indent=2),encoding="utf-8")
    os.replace(tmp,PROFILE_FILE)
def get_profiles():
    with LOCK:
        return [{"port":int(k),"name":v.get("name",""),"command":v.get("command",""),"has_password":bool(v.get("secret")),
                 "rate":v.get("rate",0),"last_used":v.get("last_used",0),"remember_command":bool(v.get("command")),
                 "remember_password":bool(v.get("secret"))} for k,v in sorted(PROFILES.items(),key=lambda p:int(p[0]))]
def saved_password(port,ssh):
    with LOCK:
        p=PROFILES.get(str(port),{})
        if p.get("hash")!=command_hash(ssh) or not p.get("secret"): return None
        try: return dpapi(base64.b64decode(p["secret"]),True).decode()
        except Exception: return None
def remember(job,password):
    with LOCK:
        p={"name":job["name"],"rate":job["rate"],"last_used":time.time(),"hash":command_hash(job["ssh"])}
        if job["remember_command"]: p["command"]=job["command"]
        if job["remember_password"]:
            try: p["secret"]=base64.b64encode(dpapi(password.encode())).decode()
            except Exception: job["save_warning"]="密碼無法加密儲存，僅本次開啟工具時可使用"
        PROFILES[str(job["port"])]=p
        try: save_profiles()
        except OSError: job["save_warning"]="設定未能儲存到本機檔案"
class TrustRequired(Exception): pass
if paramiko:
    class TrustPolicy(paramiko.MissingHostKeyPolicy):
        def __init__(self,job): self.job=job
        def missing_host_key(self,client,hostname,key):
            fp=fingerprint(key)
            with LOCK:
                remembered=KNOWN.get(hostname)
                if remembered!=fp and self.job.get("approved")!=fp:
                    self.job["fingerprint"]=fp
                    self.job["changed_key"]=bool(remembered)
                    raise TrustRequired("主機身分識別碼已變更，請重新核對 SSH 指紋" if remembered else "首次連線，請先核對主機身分識別碼（SSH 指紋）")
                KNOWN[hostname]=fp

class ForwardServer(socketserver.ThreadingTCPServer):
    daemon_threads=True
    allow_reuse_address=False
class ForwardHandler(socketserver.BaseRequestHandler):
    def handle(self):
        ch=None
        try:
            ch=self.server.transport.open_channel("direct-tcpip",("127.0.0.1",6006),self.client_address,timeout=10)
            if ch is None:return
            while not self.server.stop_event.is_set():
                r,_,_=select.select([self.request,ch],[],[],1)
                if self.request in r:
                    data=self.request.recv(65536)
                    if not data:break
                    ch.sendall(data)
                if ch in r:
                    data=ch.recv(65536)
                    if not data:break
                    self.request.sendall(data)
        except Exception:pass
        finally:
            if ch is not None:ch.close()
def update(job,state,message):
    with LOCK: job.update(state=state,message=message)
def gpu_probe(client):
    # Fixed read-only command; never interpolate user data.
    channel=client.get_transport().open_session(timeout=8)
    channel.settimeout(8)
    try:
        channel.exec_command("nvidia-smi --query-gpu=name,memory.total,memory.used,utilization.gpu --format=csv,noheader,nounits")
        end=time.monotonic()+10; chunks=[]; size=0
        while time.monotonic()<end:
            if channel.recv_ready():
                raw=channel.recv(4096); size+=len(raw); chunks.append(raw)
                if size>32768:break
            elif channel.exit_status_ready():break
            else:time.sleep(.1)
        import csv
        rows=[]
        for row in csv.reader(b"".join(chunks).decode(errors="replace").splitlines()):
            if len(row)==4 and len(row[0])<200:
                rows.append(dict(name=row[0].strip(),memory_total=row[1].strip(),memory_used=row[2].strip(),utilization=row[3].strip()))
        return rows[:32]
    finally:channel.close()
def service_probe(transport):
    ch=None
    try:
        ch=transport.open_channel("direct-tcpip",("127.0.0.1",6006),("127.0.0.1",0),timeout=5)
        ch.settimeout(5);ch.sendall(b"GET /v1/models HTTP/1.1\r\nHost: 127.0.0.1:6006\r\nConnection: close\r\n\r\n")
        data=b""
        while b"\r\n" not in data and len(data)<4096:
            part=ch.recv(4096)
            if not part:break
            data+=part
        m=re.match(rb"HTTP/\d(?:\.\d)?\s+(\d{3})",data)
        status=int(m.group(1)) if m else None
        return {"ok":status==200,"listening":True,"status":status,"message":"Sakura API 已回應，實際翻譯仍以 Novelia 測試為準" if status==200 else "AutoDL 主機的 6006 已開啟，Sakura API 尚未就緒"}
    except Exception:return {"ok":False,"listening":ch is not None,"status":None,"message":"Sakura 尚未回應；如正在載入模型，請稍候"}
    finally:
        if ch:ch.close()
def port_available(port):
    try:
        with socket.socket() as s: s.bind(("127.0.0.1",port))
        return True
    except OSError:return False
def connect(job,password):
    c=paramiko.SSHClient(); c.set_missing_host_key_policy(TrustPolicy(job))
    try:
        host,port,user=job["ssh"]
        c.connect(host,port=port,username=user,password=password,timeout=12,banner_timeout=15,auth_timeout=15,look_for_keys=False,allow_agent=False)
        c.get_transport().set_keepalive(20)
        return c
    except Exception:
        c.close();raise
def run_directory(value):
    if not isinstance(value,str) or not re.fullmatch(r"/(?:[a-zA-Z0-9_.-]+/)*[a-zA-Z0-9_.-]+",value) or any(x in (".","..") for x in value.split("/")):
        raise ValueError("請填寫 Sakura 所在的完整資料夾路徑，例如 /root")
    return value

# Only the user-selected ./run (or known image locations) can execute; no arbitrary shell input.
def sakura_command(directory=""):
    if directory:run_directory(directory)
    script=r"""
dir="$1"
if [ -z "$dir" ]; then
    for candidate in "$HOME" /root "$HOME/autodl-tmp" /root/autodl-tmp; do
        if [ -f "$candidate/run" ]; then dir="$candidate"; break; fi
    done
fi
if [ -z "$dir" ] || [ ! -f "$dir/run" ]; then exit 21; fi
if [ ! -x "$dir/run" ]; then exit 22; fi
if ! command -v nohup >/dev/null; then exit 23; fi
# A model already loading may not yet publish its API.
if command -v pgrep >/dev/null && (pgrep -x llama-server >/dev/null || pgrep -x llama.cpp >/dev/null); then exit 24; fi
umask 077
state="$HOME/.ntm-sakura"
mkdir -p "$state" || exit 25
lock="$state/launch.lock"
mkdir "$lock" 2>/dev/null || exit 24
# Login shell matches the usual Jupyter terminal environment more closely.
nohup bash -lc 'lock_dir="$2"; cleanup(){ rmdir "$lock_dir" 2>/dev/null || true; }; trap cleanup EXIT; cd "$1" || exit 21; ./run' ntm "$dir" "$lock" >"$state/run.log" 2>&1 </dev/null &
pid=$!
sleep 1
if ! kill -0 "$pid" 2>/dev/null; then exit 26; fi
exit 0
"""
    return "bash -lc "+shlex.quote(script)+" ntm "+shlex.quote(directory)

class SakuraNotStarted(ValueError):pass

def start_sakura(client,directory=""):
    if directory:run_directory(directory)
    transport=client.get_transport()
    svc=service_probe(transport)
    if svc["ok"]:return "已有 Sakura API 回應，未重複啟動"
    if svc.get("listening"):return "6006 已開啟，等待現有 Sakura 服務就緒，未重複啟動"
    ch=transport.open_session(timeout=8)
    ch.settimeout(8)
    try:
        ch.exec_command(sakura_command(directory))
        deadline=time.monotonic()+15
        while not ch.exit_status_ready():
            if time.monotonic()>=deadline:raise ValueError("AutoDL 主機未回報啟動結果，請到 Jupyter 查看，不要重複啟動")
            time.sleep(.1)
        code=ch.recv_exit_status()
        if code==24:return "偵測到可能正在啟動的 Sakura，等待服務就緒，未重複執行"
        if code==26:return "已執行 ./run，但程序較早結束；正在檢查 API，若未就緒請查看 ~/.ntm-sakura/run.log"
        if code:
            errors={21:"找不到 ./run，請在 Jupyter 確認檔案位置；可在進階設定填資料夾",22:"./run 沒有執行權限，請在 Jupyter 確認",23:"主機沒有 nohup，請在 Jupyter 手動執行 ./run",25:"無法建立 Sakura 啟動記錄",26:"./run 已提早結束，請到 Jupyter 查看 ~/.ntm-sakura/run.log"}
            raise (SakuraNotStarted if code in (21,22,23,25) else ValueError)(errors.get(code,"AutoDL 主機啟動失敗，代碼 "+str(code)+"；請到 Jupyter 查看"))
        return "AutoDL 主機已執行 ./run，正在等待模型載入（記錄：~/.ntm-sakura/run.log）"
    finally:ch.close()

def process_sakura_request(job,client):
    """Short launch step; readiness is polled independently without blocking forwarding."""
    with LOCK:
        if not job["sakura_request"].is_set():return
        job["sakura_request"].clear()
        if job["stop"].is_set():return
        job["checking"]=True
        job["sakura_wait_until"]=time.monotonic()+300
        job["sakura_next_check"]=0
    try:
        message=start_sakura(client,job["sakura_dir"])
        with LOCK:job["message"]=message
    except Exception as e:
        with LOCK:
            if isinstance(e,SakuraNotStarted):
                job.update(checking=False,sakura_wait_until=0,message=str(e),sakura_attempted=False)
            else:
                job["message"]="AutoDL 啟動結果尚未回報，繼續等待 Sakura 就緒（最多五分鐘，不會重複啟動）"

def poll_sakura_request(job,client):
    with LOCK:
        until=job["sakura_wait_until"]
        if not until or time.monotonic()<job["sakura_next_check"]:return
        job["sakura_next_check"]=time.monotonic()+4
    svc=service_probe(client.get_transport())
    with LOCK:
        job.update(service=svc,checked=time.time())
        if svc["ok"]:
            job.update(checking=False,sakura_wait_until=0,message="AutoDL 主機的 Sakura 已就緒")
            if job["state"]=="ready" and job["gpus"]:job["approve"].set()
        elif time.monotonic()>=until:
            job.update(checking=False,sakura_wait_until=0,message="Sakura 五分鐘內未就緒；請到 Jupyter 查看 ~/.ntm-sakura/run.log，不會重複啟動")

def run(job,password):
    client=server=None
    try:
        if not paramiko:raise RuntimeError("缺少 Paramiko")
        client=connect(job,password)
        if job["stop"].is_set():return
        remember(job,password)
        try:gpu=gpu_probe(client)
        except Exception:gpu=[]
        svc=service_probe(client.get_transport())
        available=port_available(job["port"])
        with LOCK:
            job.update(gpus=gpu,service=svc,port_ok=available,checked=time.time())
        if not available:raise ValueError("本機連接埠已被占用")
        if job["mode"]=="confirm" or not svc["ok"] or not gpu:
            update(job,"ready","已登入 AutoDL，等待你確認顯卡並建立本機連線")
            expiry=time.monotonic()+600
            while not job["approve"].wait(.25):
                if job["sakura_request"].is_set():
                    expiry=time.monotonic()+600
                    process_sakura_request(job,client)
                poll_sakura_request(job,client)
                if job["probe"].is_set() and not job["checking"]:
                    job["probe"].clear()
                    svc=service_probe(client.get_transport())
                    with LOCK:job.update(service=svc,checked=time.time(),message="Sakura API 已回應，可接到電腦" if svc["ok"] else "Sakura API 尚未回應，請到 AutoDL 主機確認")
                if job["stop"].is_set():return
                if time.monotonic()>expiry or not client.get_transport().is_active():raise ValueError("等候確認時間過久或 AutoDL 已斷線，請重新檢查")
        if job["stop"].is_set():return
        retries=0
        while not job["stop"].is_set():
            server=ForwardServer(("127.0.0.1",job["port"]),ForwardHandler)
            server.stop_event=job["stop"];server.transport=client.get_transport();server.timeout=.5
            update(job,"connected","已建立本機連線，可以到 Novelia 啟動翻譯")
            with LOCK:job["connected_at"]=time.time()
            last_check=0
            while not job["stop"].is_set() and client.get_transport().is_active():
                server.handle_request()
                if job["sakura_request"].is_set():process_sakura_request(job,client)
                poll_sakura_request(job,client)
                if not job["checking"] and (job["probe"].is_set() or (job["monitor"] and time.monotonic()-last_check>=job["interval"])):
                    job["probe"].clear()
                    with LOCK:job["checking"]=True
                    svc=service_probe(client.get_transport())
                    with LOCK:job.update(service=svc,checked=time.time(),checking=False)
                    last_check=time.monotonic()
            server.server_close();server=None
            client.close();client=None
            if job["stop"].is_set():return
            if retries>=job["retries"]:raise ValueError("AutoDL 已斷線，已達最多重試次數")
            retries+=1;update(job,"reconnecting",f"AutoDL 已斷線，正在重試 {retries}/{job['retries']}")
            while not job["stop"].wait(min(15,3*retries)):
                try:
                    client=connect(job,password)
                    break
                except TrustRequired:raise
                except Exception:
                    if retries>=job["retries"]:raise ValueError("AutoDL 重新連線失敗")
                    retries+=1;update(job,"reconnecting",f"重連 {retries}/{job['retries']}")
            if job["stop"].is_set():return
            if not client:raise ValueError("AutoDL 重新連線失敗")
    except TrustRequired as e:update(job,"trust",str(e))
    except Exception as e:
        if paramiko and isinstance(e,paramiko.AuthenticationException): msg="SSH 登入失敗，請核對登入資料"
        elif isinstance(e,ValueError):msg=str(e)
        else:msg="連線失敗："+type(e).__name__
        update(job,"error",msg)
    finally:
        password=None
        if client:client.close()
        if server:server.server_close()
        with LOCK:job["checking"]=False
        if job["stop"].is_set():update(job,"stopped","本機連線已停止，AutoDL 主機仍可能計費")
        job["done"].set()

def update_status():
    with LOCK:
        return {**UPDATE_STATE,"version":VERSION,"busy":any(not j["done"].is_set() for j in JOBS.values()),"supported":bool(INSTALL_ROOT)}

def download_update():
    global UPDATE_STAGE
    try:
        import update_portable
        prepared=update_portable.prepare_release(VERSION)
        if prepared is None:
            with LOCK:UPDATE_STATE.update(state="current",target="")
            return
        target,raw,digest=prepared
        folder=Path(tempfile.mkdtemp(prefix="NTM-AutoUpdate-"))
        try:
            stage=folder/"release.zip";stage.write_bytes(raw)
            with LOCK:
                UPDATE_STAGE=(stage,target,digest)
                UPDATE_STATE.update(state="ready",target=target)
        except Exception:
            shutil.rmtree(folder,ignore_errors=True);raise
    except Exception as e:
        with LOCK:UPDATE_STATE.update(state="error",message=str(e)[:200])

def prepare_update():
    if not INSTALL_ROOT:raise ValueError("僅支援 Windows 免安裝版自動更新")
    with LOCK:
        if UPDATE_STATE["state"] in ("checking","ready","applying"):return
        UPDATE_STATE.update(state="checking",message="")
        threading.Thread(target=download_update,daemon=True).start()

def apply_update(server):
    global UPDATING
    with LOCK:
        if not INSTALL_ROOT or not UPDATE_STAGE or UPDATE_STATE["state"]!="ready" or UPDATING:raise ValueError("新版尚未下載完成")
        if any(not j["done"].is_set() for j in JOBS.values()):raise ValueError("AutoDL 連線仍在使用，更新會等待空閒")
        stage,target,digest=UPDATE_STAGE
        updater=stage.parent/"NTM_Update.exe"
        shutil.copy2(INSTALL_ROOT/"NTM_Update.exe",updater)
        UPDATING=True;UPDATE_STATE.update(state="applying")
        try:
            subprocess.Popen([str(updater),"--root",str(INSTALL_ROOT),"--auto-stage",str(stage),"--target",target,"--digest",digest],
                cwd=str(stage.parent),env={**os.environ,"NTM_RESTART_PAIR":TOKEN,"PYINSTALLER_RESET_ENVIRONMENT":"1"},creationflags=getattr(subprocess,"CREATE_NEW_CONSOLE",0))
        except Exception:
            UPDATING=False;UPDATE_STATE.update(state="ready");raise
    # Finish the authenticated response before stopping the server.
    threading.Timer(1.0,server.shutdown).start()

def start(payload):
    ssh=parse_command(payload["command"]);port=local_port(payload["port"])
    password=payload.get("password") or saved_password(port,ssh)
    if not isinstance(password,str) or not password or len(password)>4096:raise ValueError("請輸入密碼；原有密碼僅能供相同 SSH 指令使用")
    try:rate=float(payload.get("rate") or 0)
    except (ValueError,TypeError):raise ValueError("費率無效")
    if not 0<=rate<=10000:raise ValueError("費率無效")
    mode=payload.get("mode","confirm")
    if mode not in ("confirm","quick"):raise ValueError("未知啟動模式")
    retries=max(0,min(5,int(payload.get("retries",2))))
    interval=max(30,min(600,int(payload.get("interval",60))))
    with LOCK:
        if UPDATING:raise ValueError("正在更新，請稍後重新連線")
        for old in JOBS.values():
            if old["port"]==port and not old["done"].is_set():raise ValueError("這個連接埠的舊連線仍在運作，請先中斷")
        for key in list(JOBS):
            if JOBS[key]["port"]==port:del JOBS[key]
        job=dict(id=uuid.uuid4().hex,name=str(payload.get("name") or f"AutoDL-{port}")[:100],ssh=ssh,command=payload["command"].strip(),port=port,
          rate=rate,mode=mode,remember_command=bool(payload.get("remember_command",True)),remember_password=bool(payload.get("remember_password",True)),
          retries=retries,interval=interval,monitor=bool(payload.get("monitor",True)),state="connecting",message="正在登入 AutoDL",stop=threading.Event(),approve=threading.Event(),probe=threading.Event(),done=threading.Event(),
          sakura_request=threading.Event(),sakura_attempted=False,sakura_dir="",sakura_wait_until=0,sakura_next_check=0,approved=payload.get("approved"),fingerprint="",changed_key=False,started=time.time(),connected_at=0,gpus=[],service=None,port_ok=None,checked=0,checking=False,save_warning="")
        JOBS[job["id"]]=job;threading.Thread(target=run,args=(job,password),daemon=True).start()
    return job["id"]
def snapshot():
    fields=("id","name","command","port","rate","mode","remember_command","remember_password","retries","interval","monitor","state","message","fingerprint","changed_key","started","connected_at","gpus","service","port_ok","checked","checking","save_warning","sakura_attempted")
    with LOCK:return [{k:j[k] for k in fields} for j in JOBS.values()]
class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):pass
    def reply(self,code,body):
        data=json.dumps(body,ensure_ascii=False).encode();self.send_response(code)
        origin=self.headers.get("Origin","")
        if re.fullmatch(r"chrome-extension://[a-p]{32}",origin):self.send_header("Access-Control-Allow-Origin",origin);self.send_header("Vary","Origin")
        self.send_header("Content-Type","application/json; charset=utf-8");self.send_header("Cache-Control","no-store");self.send_header("Content-Length",str(len(data)));self.end_headers();self.wfile.write(data)
    def valid_host(self):return self.headers.get("Host")==f"127.0.0.1:{PORT}"
    def do_OPTIONS(self):
        origin=self.headers.get("Origin","")
        if not self.valid_host() or not re.fullmatch(r"chrome-extension://[a-p]{32}",origin):return self.reply(403,{"error":"Forbidden"})
        self.send_response(204);self.send_header("Access-Control-Allow-Origin",origin);self.send_header("Access-Control-Allow-Methods","POST, OPTIONS");self.send_header("Access-Control-Allow-Headers","Authorization, Content-Type");self.end_headers()
    def do_POST(self):
        origin=self.headers.get("Origin","")
        if not self.valid_host() or (origin and not re.fullmatch(r"chrome-extension://[a-p]{32}",origin)) or not hmac.compare_digest(self.headers.get("Authorization",""),"Bearer "+TOKEN):return self.reply(403,{"error":"連線驗證碼不正確，請重新貼上"})
        try:
            n=int(self.headers.get("Content-Length","0"))
            if not 0<=n<=16384:raise ValueError("請求過大")
            p=json.loads(self.rfile.read(n) or b"{}");result={"ok":True}
            if self.path=="/status":result={"jobs":snapshot(),"profiles":get_profiles(),"dpapi":os.name=="nt","update":update_status()}
            elif self.path=="/update-prepare":prepare_update()
            elif self.path=="/update-apply":apply_update(self.server)
            elif self.path=="/start":result={"id":start(p)}
            elif self.path=="/forget":
                port=local_port(p["port"])
                with LOCK:
                    v=PROFILES.get(str(port),{})
                    for key in ("command","secret","hash"):v.pop(key,None)
                    if v:PROFILES[str(port)]=v
                    save_profiles()
            elif self.path=="/stop-all":
                with LOCK:
                    for j in JOBS.values():j["stop"].set();update(j,"stopped" if j["done"].is_set() else "stopping","正在中斷本機連線")
            elif self.path in ("/approve","/stop","/probe","/sakura-start"):
                with LOCK:
                    j=JOBS.get(p.get("id"))
                    if not j:raise ValueError("找不到連線")
                    if self.path=="/sakura-start":
                        if j["state"] not in ("ready","connected") or (j["state"]=="ready" and j["approve"].is_set()) or j["checking"] or j["sakura_attempted"] or not j["gpus"] or j["service"]["ok"]:raise ValueError("請先完成顯卡檢查；Sakura 已就緒、處理中或已嘗試啟動時不會重複執行")
                        directory=p.get("directory") or ""
                        j["sakura_dir"]=run_directory(directory) if directory else ""
                        j["sakura_attempted"]=True
                        j["checking"]=True
                        j["sakura_request"].set()
                    elif self.path=="/approve":
                        if j["checking"] or j["sakura_request"].is_set():raise ValueError("Sakura 啟動檢查中，請稍候")
                        if j["state"]!="ready":raise ValueError("此連線未在等待確認")
                        if (not j["service"] or not j["service"]["ok"] or not j["gpus"]) and not p.get("override"):raise ValueError("顯卡或翻譯服務檢查尚未通過")
                        j["approve"].set()
                    elif self.path=="/probe":
                        if j["state"] not in ("ready","connected"):raise ValueError("尚未登入 AutoDL 主機")
                        j["probe"].set()
                    else:j["stop"].set();update(j,"stopped" if j["done"].is_set() else "stopping","正在中斷本機連線")
            else:return self.reply(404,{"error":"未知操作"})
            self.reply(200,result)
        except (ValueError,TypeError,KeyError,AttributeError) as e:self.reply(400,{"error":str(e)[:250]})
        except Exception:self.reply(500,{"error":"本機助手發生錯誤"})
def configure_console():
    # A PyInstaller executable may ignore PYTHONUTF8, and Windows redirected
    # streams can otherwise use a legacy ANSI encoding. Configure explicitly.
    for stream in (sys.stdout, sys.stderr):
        if stream is not None and hasattr(stream,"reconfigure"):
            stream.reconfigure(encoding="utf-8",errors="backslashreplace")
def print_startup():
    # Keep the pairing token on its own ASCII line for both copy/paste and CI.
    # Never depend on a CJK message being encoded before the token is printed.
    print("Novelia Translation Manager "+VERSION,flush=True)
    print("Pairing code / 連線驗證碼：" if getattr(sys.stdout,"encoding","").lower().replace("-","")=="utf8" else "Pairing code:",flush=True)
    print(TOKEN,flush=True)
    print("請保留此視窗開啟。請複製上方連線驗證碼。",flush=True)
    print("中斷本機連線不會停止 AutoDL 租用計費。",flush=True)
def main():
    configure_console()
    if not paramiko:raise RuntimeError("Paramiko missing. Use Start.cmd.")
    load_profiles()
    if INSTALL_ROOT:
        result=INSTALL_ROOT/".ntm-auto-update-result.txt"
        try:
            message=result.read_text(encoding="utf-8");result.unlink()
            if message.startswith("Update failed"):UPDATE_STATE.update(state="error",message=message[:200])
        except OSError:pass
    server=ThreadingHTTPServer(("127.0.0.1",PORT),Handler)
    print_startup()
    try:server.serve_forever()
    except KeyboardInterrupt:pass
    finally:
        for j in list(JOBS.values()):j["stop"].set()
        server.server_close()
if __name__=="__main__":
    configure_console()
    if "--self-test" in sys.argv:
        import cryptography, bcrypt, nacl
        assert paramiko is not None
        assert parse_command("ssh -p 50562 root@connect.example.com")==("connect.example.com",50562,"root")
        if os.name=="nt":
            data=b"NTM DPAPI self test"; assert dpapi(dpapi(data),True)==data
        print("NTM portable self-test OK")
    else:main()


