"use strict";
const $=id=>document.getElementById(id), WORKSPACE="https://n.novelia.cc/workspace/sakura-pipeline", FAVORITE="https://n.novelia.cc/favorite/local/default";
const defaults={monitor:true,interval:60,retries:2,testTimeout:45};
let prefs={...defaults},pairCode="",records=[],profiles=[],jobs=[],passwords=new Map(),siteBusy=false,cancelled=false,helperConnected=false,refreshPromise=null,pairing=false,activeScan=0,health=new Map(),tasks=[],nativeActions={},selected=new Set(),siteTesting=false,siteUncertain=false,lastScanMessage="",scanWorking=false;
const labels={connecting:"正在檢查／連線",ready:"已登入 AutoDL 主機",connected:"已接到電腦",trust:"需要確認主機身分",error:"連線異常",stopped:"本機連線已切斷",stopping:"正在切斷連線",reconnecting:"重新連線中"};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function el(tag,text,cls){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n}
function btn(label,action,cls,target="siteStatus"){const b=el("button",label,cls);b.type="button";b.addEventListener("click",()=>Promise.resolve().then(action).catch(e=>{if(target==="connectionStatus")setAction(e.message,"error");else $(target).textContent=e.message}));return b}
const autoBtn=(label,action,cls)=>btn(label,action,cls,"connectionStatus");
function parseCommand(s){const m=s.trim().match(/^ssh\s+(?:-p\s+(\d+)\s+([\w.-]+)@([\w.-]+)|([\w.-]+)@([\w.-]+)\s+-p\s+(\d+))$/i);if(!m)throw Error("請貼上 AutoDL 網站提供的 SSH 登入指令");const [p,u,h]=m[1]?[m[1],m[2],m[3]]:[m[6],m[4],m[5]];if(+p<1||+p>65535||h.startsWith("-"))throw Error("登入指令格式不正確");return [p,u,h]}
function preview(){try{const [p,u,h]=parseCommand($("command").value),port=Number($("port").value);if(!Number.isInteger(port)||port<1024||port>65535||port===18766)throw Error("請輸入 1024 到 65535 之間的連接埠，不可使用 18766");$("preview").textContent="在 Novelia 新增或設定翻譯器時使用這個網址：http://127.0.0.1:"+port;$("technicalPreview").textContent="ssh -N -L 127.0.0.1:"+port+":127.0.0.1:6006 -p "+p+" "+u+"@"+h}catch(e){$("preview").textContent=$("command").value.trim()?e.message:"請先貼上 AutoDL 登入指令。";$("technicalPreview").textContent=""}}
for(const id of ["command","port"])$(id).addEventListener("input",preview);
$("command").addEventListener("input",()=>{$("password").value="";updatePasswordStatus()});
$("showPassword").addEventListener("change",()=>$("password").type=$("showPassword").checked?"text":"password");
const views=["sakura","autodlCloud","autodlLocal","youdao","settings","update"];
let activeView="sakura",manuallyNavigated=false,homeSiteKnown=false;
function view(name,remember=true){
 if(name==="autodl")name="autodlLocal";if(!views.includes(name))name="sakura";activeView=name;
 for(const p of document.querySelectorAll("[data-panel]"))p.hidden=p.dataset.panel!==name;
 for(const b of document.querySelectorAll(".nav [data-view]"))b.classList.toggle("primary",b.dataset.view===name);
 if(remember){manuallyNavigated=true;chrome.storage.local.set({ntmLastView:name}).catch(()=>{})}
 if(name==="youdao")scanYoudao();
 document.dispatchEvent(new CustomEvent("ntm-view",{detail:name}));
}
for(const b of document.querySelectorAll("[data-view]"))b.addEventListener("click",()=>view(b.dataset.view));
async function initNavigation(){
 try{const d=await chrome.storage.local.get(["ntmStartup","ntmLastView"]),c=d.ntmStartup||{};
   const mode=["default","last","custom"].includes(c.mode)?c.mode:"default",panel=views.includes(c.panel)?c.panel:"sakura";
   $("startupMode").value=mode;$("startupPanel").value=panel;$("startupPanel").disabled=mode!=="custom";
   if(!manuallyNavigated)view(mode==="last"?d.ntmLastView:mode==="custom"?panel:"sakura",false);
 }catch{}
}
$("startupMode").onchange=()=>$("startupPanel").disabled=$("startupMode").value!=="custom";
$("saveStartup").onclick=async()=>{try{await chrome.storage.local.set({ntmStartup:{mode:$("startupMode").value,panel:$("startupPanel").value}});$("startupStatus").textContent="已儲存；下次開啟時生效。"}catch(e){$("startupStatus").textContent=e.message}};
function chapterTotals(list){
 const known=list.filter(t=>Number.isSafeInteger(t.total)&&Number.isSafeInteger(t.done)&&t.total>=0&&t.done>=0&&t.done<=t.total);
 return {known:known.length,total:known.reduce((n,t)=>n+t.total,0),done:known.reduce((n,t)=>n+t.done,0)};
}
function renderHome(){
 const connected=jobs.filter(j=>j.state==="connected"),ready=connected.filter(j=>j.service?.ok);
 $("homeConnections").textContent=helperConnected?connected.length+" 台已連線 · "+ready.length+" 台服務有回應":"本機工具未連線";
 const running=records.filter(r=>r.state==="running"),working=running.filter(r=>r.active>0);
 $("homeTranslators").textContent=homeSiteKnown?running.length+" 個已啟動 · "+working.length+" 個有工作":"尚未讀取";
 const c=chapterTotals(tasks);
 $("homeTasks").textContent=homeSiteKnown?tasks.filter(t=>t.state!=="已完成").length+" 本待完成"+(c.known?" · 剩 "+(c.total-c.done)+" 章"+(c.known<tasks.length?"（部分）":""):""):"尚未讀取";
 const box=$("homePorts");box.replaceChildren();
 if(helperConnected)for(const j of jobs.filter(j=>!["stopped","error"].includes(j.state))){
   const matching=records.filter(r=>Number(r.port)===Number(j.port)),on=matching.filter(r=>r.state==="running"),active=on.reduce((n,r)=>n+r.active,0);
   box.append(el("div",j.name+" · 連接埠 "+j.port+"｜"+(labels[j.state]||j.state)+"｜"+(j.service?.ok?"Sakura 有回應":"Sakura 尚未確認")+"｜"+(homeSiteKnown?(matching.length?"Novelia "+on.length+"/"+matching.length+" 個已啟動 · "+active+" 個翻譯工作":"Novelia 尚未新增對應翻譯器"):"Novelia 尚未讀取"),"portline"));
 }
}
async function initSettings(){const p=await chrome.storage.local.get("ntmPrefs");prefs={...defaults,...p.ntmPrefs};delete prefs.precheck;for(const k of Object.keys(defaults)){if(typeof defaults[k]==="boolean")$(k).checked=!!prefs[k];else $(k).value=prefs[k]}}
$("saveSettings").addEventListener("click",async()=>{prefs={monitor:$("monitor").checked,interval:Math.max(30,Math.min(600,Number($("interval").value)||60)),retries:Math.max(0,Math.min(5,Number($("retries").value)||0)),testTimeout:Math.max(5,Math.min(120,Number($("testTimeout").value)||90))};await chrome.storage.local.set({ntmPrefs:prefs});$("settingsStatus").textContent="已儲存。AutoDL 自動檢查設定將在下一次連線時生效。"});
function dashboardRead(p,ms=8000,message="讀取逾時，稍後會自動重試。"){let timer;return Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(message)),ms)})]).finally(()=>clearTimeout(timer))}
function webpage(action,arg){
  if(location.origin!=="https://n.novelia.cc"||location.pathname.replace(/\/$/,"")!=="/workspace/sakura-pipeline")return {error:"請先開啟 Sakura 工作區"};
  const list=document.querySelector('ul[aria-label="翻译器列表"]');
  const deadline=Number(arg?._ntmDeadline||0);
  const guard=()=>{if(deadline&&Date.now()>=deadline)throw Error("操作等待已結束，未再按原站按鈕");if(location.origin!=="https://n.novelia.cc"||location.pathname.replace(/\/$/,"")!=="/workspace/sakura-pipeline")throw Error("原站頁面已切換");};
  const click=b=>{guard();b.click();};
  const norm=t=>String(t||"").replace(/\s+/g," ").trim();
  const nativeButtons=()=>Array.from(document.querySelectorAll("main button"));
  const native=label=>{const all=nativeButtons().filter(x=>x.getAttribute("aria-label")===label||x.getAttribute("title")===label||norm(x.textContent)===label);return all.length===1?all[0]:null};
  const hasWorkspace=!!list||Array.from(document.querySelectorAll("main h2")).some(x=>norm(x.textContent)==="翻译器");
  if(!hasWorkspace)return {error:"找不到翻譯器清單，請重新整理 Novelia"};
  const usable=b=>!!b&&!b.disabled&&b.getAttribute("data-disabled")===null&&b.getAttribute("aria-busy")!=="true"&&b.getAttribute("aria-disabled")!=="true";
  const labels={start:"启动",stop:"停止",test:"测试",trial:"试译",edit:"设置",remove:"删除"};
  const rowButton=(row,a)=>{
    const exact=row.querySelector('button[aria-label="'+labels[a]+'"]');
    if(exact)return exact;
    const variants={start:["启动","啟動","启动翻译器","啟動翻譯器"],stop:["停止","停止翻译器","停止翻譯器"],test:["测试","測試","测试翻译器","測試翻譯器"],trial:["试译","試譯"],edit:["设置","設定"],remove:["删除","刪除"]}[a]||[];
    const matches=Array.from(row.querySelectorAll("button")).filter(b=>[b.getAttribute?.("aria-label"),b.getAttribute?.("title"),norm(b.textContent)].some(t=>variants.includes(t)));
    return matches.length===1?matches[0]:null;
  };
  const read=()=>{
    const rows=Array.from(document.querySelector('ul[aria-label="翻译器列表"]')?.querySelectorAll(":scope > li")||[]);
    return {rows,map:rows.map((row,i)=>{
      const title=row.querySelector("div.text-default"),source=Array.from(row.querySelectorAll("span")).find(s=>/^https?:\/\/[^\s]+$/.test(s.textContent.trim())),url=source?.textContent.trim()||"";
      const name=url&&title?title.textContent.split(url)[0].trim():"未辨識";
      const by=a=>rowButton(row,a);
      const count=(row.innerText.match(/\b(\d+)\s*\/\s*(\d+)\b/)||[]);
      let group="other",port=null;try{const u=new URL(url);if(u.hostname==="sakura-share.one")group="share";else if(["127.0.0.1","localhost","[::1]"].includes(u.hostname)){port=Number(u.port||(u.protocol==="https:"?443:80));if(/^autodl/i.test(name))group="auto"}}catch{}
      const available=Object.fromEntries(Object.keys(labels).map(a=>[a,usable(by(a))]));
      const active=Number(count[1]||0),errors=Number((row.innerText.match(/✕\s*(\d+)/)||[])[1]||0);
      return {i,name,url,group,port,active,errors,state:by("stop")?"running":by("start")?"stopped":"unknown",count:count[0]||"",concurrency:count[2]?Number(count[2]):null,available,disabled:!usable(by("start")||by("stop"))}
    })}
  };
  const first=read(),map=first.map,rows=first.rows;
  const taskCards=()=>Array.from(document.querySelectorAll(".task-item .task-card"));
  const chapterTiles=card=>{
    const item=card.closest?.(".task-item")||card;
    const found=new Map();
    const add=(m,node=null)=>{
      const number=Number(m[1]),done=Number(m[2]),total=Number(m[3]);
      if(![number,done,total].every(Number.isSafeInteger)||total<=0||done>total)return;
      const old=found.get(number);
      if(old&&old.node&&node&&old.node!==node){old.node=null;old.ambiguous=true;return;}
      if(!old||(!old.node&&!old.ambiguous&&node))found.set(number,{number,done,total,node});
    };
    for(const n of Array.from(item.querySelectorAll?.('button,[role="button"],a,[tabindex]')||[])){
      const m=norm(n.innerText||n.textContent).match(/^#(\d+)\s+(\d+)\s*\/\s*(\d+)$/);
      if(m)add(m,n);
    }
    for(const m of norm(item.innerText||item.textContent).matchAll(/#(\d+)\s+(\d+)\s*\/\s*(\d+)(?!\d)/g))add(m);
    return [...found.values()];
  };
  const readTasks=()=>taskCards().map((card,i)=>{
    const title=card.querySelector(".truncate"),text=norm(card.innerText||card.textContent),p=card.querySelector('[role="progressbar"][aria-label="章节翻译进度"]');
    const m=text.match(/(已完成|处理中|等待中|失败)\s*·\s*等待\s*(\d+)\s*\/\s*完成\s*(\d+)\s*\/\s*错误\s*(\d+)\s*\/\s*总计\s*(\d+)/);
    const detail=p?.getAttribute("aria-valuetext")||"",translating=detail.match(/处理中\s*(\d+)\s*章/);
    return {i,name:norm(title?.textContent)||"未辨識書名",state:m?.[1]||"未知",waiting:m?Number(m[2]):null,done:m?Number(m[3]):null,errors:m?Number(m[4]):null,total:m?Number(m[5]):null,translating:translating?Number(translating[1]):null,detail,chapters:chapterTiles(card).map(({number,done,total,node})=>({number,done,total,canOpen:usable(node)}))};
  });
  if(action==="chapterDetail"){
    const cards=taskCards(),matching=cards.filter(c=>norm(c.querySelector(".truncate")?.textContent)===arg?.name);
    if(matching.length!==1||arg.name==="未辨識書名")return {error:"找不到唯一對應的小說，請到原站查看"};
    if(Array.from(document.querySelectorAll('[role="dialog"],[role="alertdialog"]')).some(d=>d.getAttribute("data-state")!=="closed"&&d.getAttribute("aria-hidden")!=="true"&&!d.hidden))return {error:"請先關閉原站已開啟的視窗"};
    const tile=chapterTiles(matching[0]).find(c=>c.number===arg.number);
    if(!tile||!usable(tile.node))return {error:"這個章節已完成或暫時無法開啟，請查看原站"};
    click(tile.node);return {ok:true};
  }
  const visibleToast=x=>x.getAttribute("data-state")!=="closed"&&x.getAttribute("aria-hidden")!=="true"&&!x.hidden;
  const notices=()=>Array.from(document.querySelectorAll('[role="region"][aria-label*="通知"] li[data-status]')).filter(visibleToast);
  const loading=()=>notices().filter(x=>x.getAttribute("data-status")==="loading"&&/正在测试翻译器|正在測試翻譯器/.test(x.innerText||x.textContent||""));
  const root=document.documentElement, lock="data-ntm-test-until",cancelKey="data-ntm-cancel-test",staleKey="data-ntm-test-uncertain";
  const testLocked=()=>Number(root?.getAttribute(lock)||0)>Date.now();
  const openDialogs=()=>Array.from(document.querySelectorAll('[role="dialog"],[role="alertdialog"]')).filter(visibleToast);
  const dialogTitle=d=>norm(d.querySelector?.('[role="heading"],h2,h3')?.textContent||d.getAttribute?.("aria-label"));
  const isCacheDialog=d=>/^(?:(?:确认|確認|确定|確定)[:： ]*)?(?:清空|清除)(?:翻[译譯])?(?:[缓緩]存|快取)(?:确认|確認|提示)?$/.test(dialogTitle(d));
  const isReadOnlyDialog=d=>/^(?:试译|試譯|试翻|試翻|翻译器测试(?:结果)?|翻譯器測試(?:結果)?|测试结果|測試結果|[^\s]+\.(?:xhtml?|xml))$/i.test(dialogTitle(d));
  const dialogButtons=d=>Array.from(d.querySelectorAll("button")).filter(usable);
  const cancelLabel=b=>[b.getAttribute?.("aria-label"),b.getAttribute?.("title"),norm(b.textContent)].some(t=>/^(?:取消|关闭|關閉|返回|close|cancel|×|✕|×关闭)$/i.test(t||""));
  const closeDialog=(d,explicit=false)=>{
    if(!explicit&&!isReadOnlyDialog(d))return false;
    const choices=dialogButtons(d).filter(cancelLabel);
    if(choices.length!==1)return false;
    click(choices[0]);return true;
  };
  const pendingCacheKey="data-ntm-cache-pending";
  const cachePhase=()=>root?.getAttribute(pendingCacheKey)||"";
  const setCachePhase=v=>v?root?.setAttribute(pendingCacheKey,v):root?.removeAttribute(pendingCacheKey);
  const cacheNotices=()=>[...new Set([...notices(),...Array.from(document.querySelectorAll('[role="alert"],[role="status"],[data-sonner-toast]')).filter(visibleToast)])];
  const cacheNotes=()=>new Map(cacheNotices().map(x=>[x,norm(x.innerText||x.textContent)+"|"+x.getAttribute("data-status")]));
  const cacheResult=oldNotes=>{
    if(!oldNotes)return null;
    for(const x of cacheNotices()){
      const txt=norm(x.innerText||x.textContent),status=x.getAttribute("data-status");
      if(oldNotes.get(x)===txt+"|"+status||!/(?:[缓緩]存|快取)/.test(txt))continue;
      if(/失败|失敗|错误|錯誤|異常|异常|无法|無法|不能|请先|請先|禁止|不允许|不允許/.test(txt)||status==="error"){setCachePhase("");delete globalThis.__ntmCacheNotes;return {error:"Novelia 回覆："+txt.slice(0,300)};}
      if(/清(?:空|除|理)|已(?:清|刪|删)/.test(txt)&&!/(?:正在|等待|即将|即將|是否|确认|確認|将要|將要)/.test(txt)&&status!=="loading"&&(status==="success"||/成功|已清空|已清除|已清理|完成/.test(txt))){setCachePhase("");delete globalThis.__ntmCacheNotes;return {ok:true,message:"Novelia 翻譯快取已清除。"};}
    }return null;
  };
  const clearStaleTest=()=>{
    if(!testLocked()&&!loading().length&&root?.getAttribute(staleKey)){
      root?.removeAttribute(staleKey);root?.removeAttribute(lock);root?.removeAttribute(cancelKey);return true;
    }return false;
  };
  const safeReload=()=>{
    const current=read().map,ts=readTasks();
    return current.every(r=>r.state==="stopped"&&r.active===0)&&!ts.some(t=>t.translating>0||t.translating===null&&t.state==="处理中")&&!openDialogs().length&&!testLocked()&&!cachePhase();
  };
  const actionLabels={allStart:"全部启动",allStop:"全部停止",clearCache:"更多翻译器操作",clearDone:"清理已完成",retryFailed:"重试失败",clearQueue:"更多任务操作"};
  if(action==="recover"){
    guard();const ds=openDialogs();
    const receipt=cachePhase()&&cacheResult(globalThis.__ntmCacheNotes);if(receipt&&!ds.length)return receipt;
    if(ds.length>1)return {ok:false,reason:"原站有多個視窗，未自動關閉。"};
    if(ds.length){
      const d=ds[0];
      if(isCacheDialog(d)&&cachePhase()==="await-confirm"&&!map.some(r=>r.state==="running")){
        // A previously requested cache action may finish its delayed confirmation once.
        return globalAction("clearCache",true);
      }
      if(arg?.pendingOnly)return {ok:false,reason:"原站視窗尚待確認。"};
      if(!closeDialog(d,!!arg?.cancelDialog))return {ok:false,reason:"原站有尚未關閉的視窗："+(dialogTitle(d)||"未辨識視窗")+"。"};
      if(isCacheDialog(d)&&cachePhase()==="await-confirm"){setCachePhase("");delete globalThis.__ntmCacheNotes;}
      return {ok:true,closed:true,message:"已按原站關閉／取消，未送出其他操作。"};
    }
    if(arg?.pendingOnly)return {ok:false,reason:"尚未看到清快取的結果。"};
    if(cachePhase()){
      if(arg?.releaseCacheWait&& !cacheNotices().some(x=>x.getAttribute("data-status")==="loading"&&/[缓緩]存|快取/.test(norm(x.innerText||x.textContent)))){
        setCachePhase("");delete globalThis.__ntmCacheNotes;
        return {ok:true,message:"已解除清快取等待紀錄（未確認清除成功）；不會自動啟動翻譯器。"};
      }
      return {ok:false,cacheWait:true,reason:"清除快取已送出但結果尚未確認；不會重複清除。"};
    }
    if(clearStaleTest())return {ok:true,message:"上次測試已結束，等待紀錄已解除。"};
    if((loading().length||root?.getAttribute(staleKey))&&safeReload())return {ok:false,needsReload:true,reason:"原站測試等待未解除，可在沒有翻譯工作時重新整理。"};
    return {ok:true,message:"未發現需要解除的原站視窗；已重新核對。"};
  }
  // A read-only preview or chapter detail must not block start/stop/test/cache.
  // Never dismiss editing or destructive confirmation dialogs implicitly.
  if(["start","stop","test","allStart","allStop","clearCache"].includes(action)){
    const ds=openDialogs();if(ds.length===1&&isReadOnlyDialog(ds[0]))closeDialog(ds[0]);
  }
  const buttons=()=>Object.fromEntries(Object.entries(actionLabels).map(([a,label])=>[a,usable(native(label)||(a==="clearCache"?native("选项")||native("選項"):null))]));
  if(action==="list")return {rows:map,tasks:readTasks(),actions:buttons(),testing:loading().length>0||testLocked(),testUncertain:!!root?.getAttribute(staleKey),blocker:openDialogs().map(dialogTitle).join("、"),cachePending:cachePhase()};
  if(action==="cancelTest"){if(testLocked())root?.setAttribute(cancelKey,"1");return {ok:true}}
  if(action==="resetCheck"){
    const running=map.filter(r=>r.state==="running"||r.active>0);
    const activeTasks=readTasks().filter(t=>t.translating>0||(t.translating===null&&t.state==="处理中"));
    const open=Array.from(document.querySelectorAll('[role="dialog"],[role="alertdialog"]')).some(d=>d.getAttribute("data-state")!=="closed"&&d.getAttribute("aria-hidden")!=="true"&&!d.hidden);
    const unknown=map.filter(r=>r.state==="unknown"&&!r.count);
    const reason=running.length?"尚未停止："+running.map(r=>r.name).join("、"):activeTasks.length?"還有章節正在翻譯，請等待結束。":open?"請先關閉 Novelia 原站的對話視窗。":unknown.length?"無法確認翻譯器狀態，請到原站核對。":"";
    return {ok:true,safe:!reason,reason};
  }
  if(Object.hasOwn(actionLabels,action))return globalAction(action);
  
  async function globalAction(a,resumeOnly=false){
    const wait=ms=>new Promise(r=>setTimeout(r,ms));
    const untilNative=async(fn,ms=4000)=>{const end=Date.now()+ms;do{const x=fn();if(x)return x;await wait(70)}while(Date.now()<end);return null};
    const dialogs=()=>Array.from(document.querySelectorAll('[role="dialog"],[role="alertdialog"]')).filter(d=>d.getAttribute("data-state")!=="closed"&&d.getAttribute("aria-hidden")!=="true"&&!d.hidden);
    const isTarget=d=>a==="clearCache"?isCacheDialog(d):dialogTitle(d)===({clearDone:"清理已完成任务",clearQueue:"清空队列"}[a]);
    const opened=dialogs();
    if(resumeOnly&&(!opened.length||cachePhase()!=="await-confirm"))return {ok:false,reason:"原站沒有可續接的清除快取確認視窗。"};
    if(a==="clearCache"&&opened.length&&cachePhase()==="confirmed")return {error:"清除快取已按確認，等待原站回覆；未重複點擊。"};
    // Only resume a dialog that is uniquely and explicitly about the action clicked.
    if(opened.length&&(opened.length!==1||!isTarget(opened[0])))return {error:"Novelia 有其他視窗開啟，請先到原站關閉該視窗"};
    const b=native(actionLabels[a])||(a==="clearCache"?native("选项")||native("選項"):null);
    if(a==="allStart"||a==="allStop"||a==="retryFailed"){if(a==="allStart"&&cachePhase())return {error:"Novelia 清除快取尚待確認，請按解除卡住。"};if(!usable(b))return {error:"原站目前沒有可使用的這項操作"};click(b);return {ok:true,message:"已送出原站操作，請查看即時狀態"}}
    // Only an actual Stop button means a translator is still running.
    // The site's queued chapter counters can remain nonzero after stopping.
    // Leave the cache-specific eligibility decision to Novelia itself.
    if(a==="clearCache"){
      const running=map.filter(r=>r.state==="running");
      if(running.length)return {error:"請先按「停止全部 Novelia 翻譯器」。尚未停止的翻譯器："+running.map(r=>r.name).join("、")};
    }
    const before=readTasks(),oldNotes=a==="clearCache"&&resumeOnly&&globalThis.__ntmCacheNotes?globalThis.__ntmCacheNotes:cacheNotes();
    if(a==="clearCache"&&!opened.length&&cachePhase())return {error:"上次清除快取仍待確認；請先按「解除卡住」。"};
    const getCacheResult=()=>cacheResult(oldNotes);
    if(!opened.length){
      if(!usable(b))return {error:a==="clearCache"?"Novelia 的翻譯器選項目前無法開啟，請點「查看正在操作的原站」確認。":"原站目前沒有可使用的這項操作"};
      if(a==="clearCache"||a==="clearQueue"){
        const matchingItems=()=>Array.from(document.querySelectorAll('[role="menuitem"],[role="menuitemradio"],[role="menuitemcheckbox"]')).filter(x=>visibleToast(x)&&(a==="clearCache"?/^(?:清空|清除)(?:翻[译譯])?(?:[缓緩]存|快取)$/.test(norm(x.textContent)):norm(x.textContent)==="清空队列"));
        const items=()=>matchingItems().filter(x=>!x.disabled&&x.getAttribute("data-disabled")===null&&x.getAttribute("aria-disabled")!=="true");
        let item=items().length===1?items()[0]:null;
        if(!item&&b.getAttribute("aria-expanded")!=="true"&&typeof PointerEvent==="function"){guard();b.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true,cancelable:true,button:0,buttons:1,pointerType:"mouse",isPrimary:true}));item=await untilNative(()=>items().length===1?items()[0]:null,1200)}
        if(!item&&b.getAttribute("aria-expanded")!=="true"){click(b);}
        if(!item)item=await untilNative(()=>items().length===1?items()[0]:null,4000);
        if(!item)return {error:a==="clearCache"?(matchingItems().length===1?"Novelia 原站的清除快取選項目前不能按，請點「查看正在操作的原站」確認。":"找不到 Novelia 的清除快取選項，請點「查看正在操作的原站」確認。"):"找不到原站清除選單，未送出清除"};
        if(a==="clearCache"){globalThis.__ntmCacheNotes=oldNotes;setCachePhase("await-confirm");}click(item);
      }else click(b);
    }
    // Some Novelia versions clear directly from the menu; others ask for confirmation.
    // Treat a new native result as authoritative without demanding a dialog.
    const next=opened[0]?{dialog:opened[0]}:await untilNative(()=>{
      const ds=dialogs();
      if(ds.length===1&&isTarget(ds[0]))return {dialog:ds[0]};
      if(ds.length)return {other:true};
      const result=a==="clearCache"?getCacheResult():null;
      return result?{result}:null;
    },a==="clearCache"?15000:4000);
    if(next?.result)return next.result;
    if(next?.other)return {error:"Novelia 開啟了其他視窗，請到原站查看。未自動確認。"};
    const d=next?.dialog;
    if(!d)return {error:a==="clearCache"?"已按下原站的清除快取，但 Novelia 沒有回覆。請到原站查看，不必重複按。":"未辨識到原站確認視窗，請到原站確認是否已執行；不會重複送出"};
    const confirms=()=>Array.from(d.querySelectorAll("button")).filter(x=>{const label=norm(x.textContent).replace(/\s+/g,"");return usable(x)&&(a==="clearCache"?/^(?:(?:清空|清除)(?:(?:翻[译譯])?(?:[缓緩]存|快取))?|确定|確認|确认|確定|确认清空|确认清除|確認清除)$/.test(label):label===(a==="clearDone"?"清理":"清空"))});
    const ready=()=>dialogs().length===1&&dialogs()[0]===d&&isTarget(d)&&confirms().length===1?confirms()[0]:null;
    const confirmButton=ready()||await untilNative(ready,2500);
    if(!confirmButton)return {error:"Novelia 的確認視窗尚未就緒，請使用「解除卡住」。"};
    if(a==="clearCache"){if(read().map.some(r=>r.state==="running"))return {error:"翻譯器重新啟動，未清除快取。"};globalThis.__ntmCacheNotes=oldNotes;setCachePhase("confirmed");}
    click(confirmButton);
    if(a==="clearCache"){
      const result=await untilNative(getCacheResult,15000);
      if(result)return result;
      if(dialogs().includes(d))return {error:"Novelia 的清除快取視窗還沒關閉，請到原站查看。"};
      return {error:"已送出清除快取，但 Novelia 沒有回覆是否成功。請到原站確認，再啟動翻譯器。"};
    }
    const closed=await untilNative(()=>!dialogs().includes(d),5000);
    if(!closed)return {error:"原站確認視窗尚未關閉"};
    const after=readTasks(),removed=Math.max(0,before.length-after.length);
    return {ok:true,message:"已送出清理，原站目前剩 "+after.length+" 本（移除 "+removed+" 本）。執行中的任務可能保留。"};
  }
  if(!["start","stop","test","trial","edit","add","remove"].includes(action))return {error:"未知操作"};
  const same=(r,t)=>r&&t&&r.name===t.name&&r.url===t.url;
  let t=null,b=null;
  if(action!=="add"){
    t=map[arg?.i];
    if(!same(t,arg)||!t.url||t.name==="未辨識"||map.filter(r=>same(r,t)).length!==1)return {error:"找不到唯一對應的翻譯器，請重新整理清單"};
    if(action==="start"&&cachePhase())return {error:"Novelia 清除快取尚待確認，請按解除卡住。"};
    if(action==="start"&&t.state==="running"||action==="stop"&&t.state==="stopped")return {ok:true,skipped:true};
    b=rowButton(rows[t.i],action);
    if(action!=="test"&&!usable(b))return {error:"Novelia 這個按鈕目前無法使用，請稍後再試"};
  }
  const pause=ms=>new Promise(r=>setTimeout(r,ms));
  async function until(fn,ms=3000){const end=Date.now()+ms;do{const v=fn();if(v)return v;await pause(60)}while(Date.now()<end);return null}
  const dialogs=()=>Array.from(document.querySelectorAll('[role="dialog"]')).filter(d=>d.getAttribute("data-state")!=="closed");
  if(action==="start"||action==="stop"){if(dialogs().length)return {error:"請先關閉 Novelia 的對話視窗"};click(b);return {ok:true}}
  if(action==="trial")return (async()=>{
    if(dialogs().length)return {error:"請先關閉 Novelia 的對話視窗"};
    click(b);const d=await until(()=>dialogs().find(x=>/试译|試譯/.test(x.textContent)));return d?{ok:true}:{error:"未能確認試譯視窗已開啟，請到 Novelia 查看"}
  })();
  if(action==="remove")return (async()=>{
    if(t.state!=="stopped")return {error:"請先停止這個翻譯器再刪除"};
    if(dialogs().length)return {error:"請先關閉 Novelia 的對話視窗"};
    click(b);const gone=await until(()=>!read().map.some(r=>same(r,t)));
    return gone?{ok:true}:{error:"尚未確認刪除，請到 Novelia 查看是否有確認視窗"}
  })();
  if(action==="add"||action==="edit")return (async()=>{
    if(dialogs().length)return {error:"請先關閉 Novelia 已開啟的對話視窗"};
    if(t&&t.state!=="stopped")return {error:"請先停止這個翻譯器再修改設定"};
    const name=String(arg?.config?.name||"").trim(),url=String(arg?.config?.url||"").trim(),n=Number(arg?.config?.concurrency);
    if(!name||name.length>120||!Number.isInteger(n)||n<1||n>100)return {error:"請填寫名稱及 1～100 的同時翻譯數"};
    try{const u=new URL(url);if(!["http:","https:"].includes(u.protocol)||u.username||u.password||u.hash)throw Error()}catch{return {error:"請填寫有效的 http:// 或 https:// 翻譯器網址"}}
    if(map.some(r=>r!==t&&r.name===name))return {error:"這個名稱已被使用，請換一個名稱"};
    if(action==="add"){
      const candidates=Array.from(document.querySelectorAll("main button")).filter(x=>x.textContent.trim()==="添加"&&usable(x));
      if(candidates.length!==1)return {error:"無法辨認原站的新增翻譯器按鈕"};
      b=candidates[0];
    }
    click(b);
    const heading=action==="add"?"添加Sakura翻译器":"更新Sakura翻译器";
    const d=await until(()=>dialogs().find(x=>x.querySelector('[role="heading"],h2,h3')?.textContent.trim()===heading));
    if(!d)return {error:"未能開啟原站設定視窗"};
    const bad=message=>({error:message+"；原站視窗保留供你確認，未自動重試"});
    const field=d.querySelector('input[name="id"]'),endpoint=d.querySelector('input[name="endpoint"]'),spin=d.querySelector('input[role="spinbutton"]');
    const send=Array.from(d.querySelectorAll("button")).filter(x=>x.textContent.trim()===(action==="add"?"添加":"更新"));
    if(!field||!endpoint||!spin||send.length!==1)return bad("原站設定欄位已改變");
    if(t&&(field.value!==t.name||endpoint.value!==t.url))return bad("原站開啟的不是所選翻譯器");
    const set=(e,v)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(e,v);e.dispatchEvent(new Event("input",{bubbles:true}));e.dispatchEvent(new Event("change",{bubbles:true}))};
    set(field,name);set(endpoint,url);
    const current=()=>Number(spin.getAttribute("aria-valuenow"));
    for(let i=0;i<100&&current()!==n;i++){
      const old=current(),step=d.querySelector('button[aria-label="'+(old<n?"增加":"减少")+'"]');
      if(!Number.isInteger(old)||!usable(step))return bad("同時翻譯數無法調整");
      click(step);if(!await until(()=>current()===old+(old<n?1:-1),700))return bad("原站未接受同時翻譯數");
    }
    if(field.value!==name||endpoint.value!==url||current()!==n||!usable(send[0])||[field,endpoint,spin].some(e=>e.getAttribute("aria-invalid")==="true"))return bad("設定尚未通過原站檢查");
    click(send[0]);
    const saved=await until(()=>!dialogs().includes(d)&&read().map.some(r=>r.name===name&&r.url===url&&r.concurrency===n),5000);
    return saved?{ok:true}:{error:"尚未確認儲存結果，請到 Novelia 查看，勿重複新增"};
  })();
  // One tool-initiated test at a time per Novelia tab, shared by bookmarklet and extension.
  // A stale loading toast is not a test failure, nor evidence that a fresh test passed.
  if(dialogs().length)return {ok:true,status:"blocked",message:"Novelia 有視窗尚未關閉，請先處理原站視窗"};
  return (async()=>{
    const timeout=Math.max(5,Math.min(120,Number(arg?.timeout)||45))*1000;
    if(testLocked())return {ok:true,status:"blocked",message:"同一頁已有工具測試中；可取消等待或稍後再試"};
    if(root?.getAttribute(staleKey))return {ok:true,status:"blocked",message:"上次手動測試未結束。可直接啟動翻譯，不必重測。"};
    if(loading().length){
      // Wait briefly for a real concurrent native test; never wait forever or infer success.
      if(!await until(()=>!loading().length,Math.min(10000,timeout)))return {ok:true,status:"blocked",message:"Novelia 仍顯示測試中。可直接啟動翻譯。"};
    }
    if(testLocked())return {ok:true,status:"blocked",message:"其他測試剛開始，請稍後再試"};
    // A disabled test button is not a failed translation. Wait briefly and
    // re-read the exact translator (the original row may have been replaced).
    let reason="unavailable";
    const findCandidate=()=>{
      if(testLocked()||loading().length){reason="busy";return {halt:true}}
      if(root?.getAttribute(staleKey)||dialogs().length){reason="busy";return {halt:true}}
      const current=read(),matches=current.map.filter(r=>same(r,t));
      if(matches.length!==1){reason="changed";return {halt:true}}
      const match=matches[0],button=rowButton(current.rows[match.i],"test");
      if(usable(button))return {button};
      if(match.state==="running"){reason="running";return {halt:true}}
      return null;
    };
    const candidate=findCandidate()||await until(findCandidate,Math.min(8000,timeout));
    if(!candidate?.button){
      if(reason==="busy")return {ok:true,status:"blocked",message:"Novelia 正在處理另一個測試或視窗，尚未送出本次測試"};
      if(reason==="changed")return {ok:true,status:"unavailable",message:"翻譯器資料已變更，請重新讀取清單"};
      return {ok:true,status:"unavailable",message:reason==="running"?"Novelia 翻譯器正在運作，原站暫不提供測試；未執行測試":"Novelia 測試按鈕暫時停用，已等待後略過；不代表翻譯器故障"};
    }
    // Another call may have acquired the lock during the awaited DOM check.
    if(testLocked()||loading().length||root?.getAttribute(staleKey)||dialogs().length)return {ok:true,status:"blocked",message:"Novelia 剛開始另一個測試，尚未送出本次測試"};
    const fresh=read(),match=fresh.map.filter(r=>same(r,t));
    if(match.length!==1)return {ok:true,status:"unavailable",message:"翻譯器資料已變更，請重新讀取清單"};
    b=rowButton(fresh.rows[match[0].i],"test");
    if(!usable(b))return {ok:true,status:"unavailable",message:"Novelia 測試按鈕暫時停用，未執行測試"};
    root?.setAttribute(lock,String(Date.now()+timeout+2000));root?.removeAttribute(cancelKey);
    return new Promise(resolve=>{
      const snapshot=x=>[x.getAttribute("data-status"),(x.innerText||x.textContent||"").trim()];
      const before=new Map(notices().map(x=>[x,snapshot(x).join("|")]));
      let finished=false,timer,observer,poller;
      const finish=(status,message)=>{if(finished)return;finished=true;clearTimeout(timer);clearInterval(poller);observer?.disconnect();root?.removeAttribute(lock);root?.removeAttribute(cancelKey);if(status==="unknown"||status==="cancelled")root?.setAttribute(staleKey,"1");resolve({ok:true,status,message:message.slice(0,500)})};
      const inspect=()=>{
        if(root?.getAttribute(cancelKey))return finish("cancelled","已取消工具等待；原站測試可能尚未結束");
        for(const x of notices()){
          const [status,txt]=snapshot(x);if(!txt||before.get(x)===status+"|"+txt||status==="loading")continue;
          if(/^(?:翻译器错误|翻譯器錯誤|测试失败|測試失敗|测试错误|測試錯誤)/.test(txt))return finish("fail",txt);
          const sample=/^原文\s*[:：][\s\S]+(?:译文|譯文)\s*[:：]\s*\S/.test(txt);
          const explicit=/^(?:测试|測試|翻译器测试|翻譯器測試)\s*(?:成功|正常|通过|通過)/.test(txt);
          if((sample&&["success","info","default"].includes(status))||(status==="success"&&explicit))return finish("pass",txt);
        }
      };
      observer=new MutationObserver(inspect);observer.observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:["data-status","data-state",cancelKey]});
      poller=setInterval(inspect,200);
      timer=setTimeout(()=>finish("unknown","手動測試逾時。可直接啟動翻譯。"),timeout);
      try{click(b);inspect()}catch{finish("unknown","原站未能確認測試已送出")}
    });
  })();
}
async function page(action,arg,tabId){
 const id=Number(tabId||$("tabs").value);if(!id)throw Error("請先開啟 Sakura 工作區");
 const read=["list","resetCheck","cancelTest"].includes(action);
 const ms=action==="test"?(Math.max(5,Math.min(120,Number(arg?.timeout)||45))+25)*1000:action==="clearCache"||action==="recover"?45000:read?8000:18000;
 const request=chrome.scripting.executeScript({target:{tabId:id},func:webpage,args:[action,read?arg||null:{...arg,_ntmDeadline:Date.now()+ms-500}]});
 const result=await dashboardRead(request,ms,read?"讀取逾時，稍後會自動重試。":"原站沒有回覆；已結束這次等待，不會重複送出。可按「解除卡住」。");
 const d=result[0]?.result;if(!d||d.error)throw Error(d?.error||"無法讀取工作區");return d;
}
async function scanTabs(){const prev=$("tabs").value,ts=(await dashboardRead(chrome.tabs.query({url:"https://n.novelia.cc/workspace/sakura-pipeline*"}))).filter(t=>new URL(t.url).pathname.replace(/\/$/,"")==="/workspace/sakura-pipeline");$("tabs").replaceChildren();if(!ts.length){$("tabs").append(new Option("尚未開啟工作區",""));records=[];tasks=[];homeSiteKnown=false;renderHome();nativeActions={};renderRows();renderTasks();$("siteStatus").textContent="請開啟 Sakura 工作區。";return}
for(const t of ts)$("tabs").append(new Option(t.title+" · "+t.id,t.id));if(ts.some(t=>String(t.id)===prev))$("tabs").value=prev;if(chrome.tabs.update)chrome.tabs.update(Number($("tabs").value),{autoDiscardable:false}).catch(()=>{});await scanRows()}
function key(r,tid=$("tabs").value){return JSON.stringify([String(tid),r.name,r.url])}
function shown(r){return $("translatorFilter").value==="all"||r.group===$("translatorFilter").value||$("translatorFilter").value==="auto"&&r.port&&jobs.some(j=>j.port===r.port)}
function chosen(){return records.filter(r=>selected.has(key(r)))}
function renderTasks(){
 const box=$("tasks");box.replaceChildren();
 const c=chapterTotals(tasks),finished=tasks.filter(t=>t.state==="已完成").length;
 $("queueSummary").textContent=homeSiteKnown?"共 "+tasks.length+" 本 · 已完成 "+finished+" 本 · 翻譯中 "+tasks.filter(t=>t.state==="处理中").length+" 本"+(c.known?"｜共 "+c.total+" 章 · 已完成 "+c.done+" 章 · 剩 "+(c.total-c.done)+" 章"+(c.known<tasks.length?"（已讀取 "+c.known+"/"+tasks.length+" 本）":""):"｜章節數尚未讀取"):"尚未讀取小說進度";
 for(const t of tasks){
   const row=el("div",undefined,"taskrow"),head=el("div",undefined,"taskhead");
   head.append(el("strong",t.name),el("span",({"已完成":"已完成","处理中":"翻譯中","等待中":"等待中","失败":"失敗"}[t.state]||"未知"),"chip "+(t.state==="已完成"?"connected":t.state==="失败"?"error":"")));row.append(head);
   if(chapterTotals([t]).known){
     const progress=el("progress");progress.max=Math.max(1,t.total);progress.value=t.total===0&&t.state==="已完成"?1:t.done;
     const pct=t.total?Math.floor(t.done/t.total*100):t.state==="已完成"?100:0;
     row.append(el("div","已完成 "+t.done+" / "+t.total+" 章 · "+pct+"% · 剩 "+(t.total-t.done)+" 章","tasknumbers"),progress,el("small","等待 "+(t.waiting??"未知")+" 章 · 翻譯中 "+(t.translating??"未知")+" 章 · 出錯 "+(t.errors??"未知")+" 章"));
   }else row.append(el("small","尚未取得章節數"));
   if(t.chapters?.length){
     const tiles=el("div",undefined,"chaptertiles");
     row.append(el("small","正在處理的章節（點開可看原站段落）"),tiles);
     for(const ch of t.chapters){
       const label="第 "+ch.number+" 章 · "+ch.done+"/"+ch.total+" 段";
       const tile=ch.canOpen?btn(label,async()=>{const id=Number($("tabs").value);await chrome.tabs.update(id,{active:true});await page("chapterDetail",{name:t.name,number:ch.number},id);}, "chaptertile","queueSummary"):el("span",label,"chaptertile");
       tiles.append(tile);
     }
   }
   box.append(row);
 }
 if(!tasks.length)box.append(el("p",homeSiteKnown?"目前沒有小說任務":"請開啟 Novelia 的 Sakura 工作區","muted"));
}

let lastKnownSiteTab="",cacheRecoveryAt=0;
async function scanRows(announce=true,force=false){if(scanWorking&&!force)return;scanWorking=true;const seq=++activeScan,tid=$("tabs").value;try{const d=await page("list",null,tid);if(seq!==activeScan||tid!==$("tabs").value)return;records=d.rows;tasks=d.tasks||[];lastKnownSiteTab=tid;homeSiteKnown=true;renderHome();nativeActions=d.actions||{};siteTesting=!!d.testing;siteUncertain=!!d.testUncertain;const valid=new Set(records.map(r=>key(r)));for(const k of selected)if(!valid.has(k))selected.delete(k);renderRows();renderTasks();renderJobs();if(announce)$("siteStatus").textContent="共 "+records.length+" 個翻譯器 · 運作中 "+records.filter(x=>x.state==="running").length+" · "+new Date().toLocaleTimeString();if(d.cachePending&&!siteBusy&&Date.now()-cacheRecoveryAt>=4000){cacheRecoveryAt=Date.now();setTimeout(()=>autoRecoverCache(tid),0);}return true}catch(e){if(seq!==activeScan)return false;if(lastKnownSiteTab!==tid){records=[];tasks=[];nativeActions={};}homeSiteKnown=false;renderHome();renderRows();renderTasks();$("siteStatus").textContent="暫時未讀到原站（保留上次清單）："+e.message;return false}finally{if(seq===activeScan)scanWorking=false}}
const translatorCards=new Map();
function editorKey(){return !$("editor").hidden&&editorTarget?key(editorTarget,editorTab):null}
function makeTranslatorRow(r,editing){const row=el("div",undefined,"listrow"),info=el("div"),h=el("strong",r.name),choice=el("input");choice.type="checkbox";choice.checked=selected.has(key(r));choice.disabled=siteBusy||editing;choice.setAttribute("aria-label","選擇 "+r.name);choice.onchange=()=>{if(choice.checked)selected.add(key(r));else selected.delete(key(r));updateSelection()};const pick=el("label",undefined,"check");pick.append(choice,h);h.append(el("span",r.state==="running"?"運作中":r.state==="stopped"?"停止":"未知","chip "+(r.state==="running"?"connected":"")));const s=r.state==="running"?null:health.get(key(r));info.append(pick,el("small",r.url+" · 使用中／同時翻譯數 "+(r.count||"未知")+(r.errors?" · 錯誤 "+r.errors:"")));if(r.port){const j=jobs.find(j=>j.port===r.port);info.append(el("small","本機連接埠 "+r.port+(j?" · AutoDL："+(labels[j.state]||j.state):r.group==="auto"?(helperConnected?" · 尚未接通 AutoDL":" · 本機助手尚未連接，無法確認 AutoDL 狀態"):"")))}if(s)info.append(el("small",({pass:"測試成功",fail:"測試失敗",unknown:"未確認",testing:"測試中",blocked:"等待處理",unavailable:"暫未測試",cancelled:"已取消等待"}[s.status]||s.status)+" · "+s.message));const a=el("div",undefined,"actions");for(const [act,title] of [["start","啟動"],["stop","停止"],["test","測試"],["trial","試翻"]]){const b=btn(title,()=>siteAction([r],act));b.disabled=siteBusy||editing||!r.url||r.name==="未辨識"||(act!=="test"&&!r.available?.[act]);a.append(b)}const edit=btn(editing?"正在編輯":"編輯",()=>openEditor(r));edit.dataset.action="edit";edit.disabled=siteBusy||editing||r.state!=="stopped"||!r.available?.edit;const del=btn("刪除",()=>removeTranslator(r));del.disabled=siteBusy||editing||r.state!=="stopped"||!r.available?.remove;a.append(edit,del);row.append(info,a);return row}
function makeTranslatorCard(k){
 const host=el("div",undefined,"translator-card"),slot=el("div",undefined,"translator-row-slot"),result=el("p",undefined,"edit-result");
 host.dataset.translatorKey=k;result.hidden=true;result.setAttribute("role","status");host.append(slot,result);
 const card={host,slot,result,signature:""};translatorCards.set(k,card);return card;
}
function reconcileTranslatorCards(box,ordered){
 // Avoid removing/reinserting existing cards during status polling. In particular,
 // the live editor and its input nodes stay mounted in the same card.
 let cursor=box.firstChild;
 for(const host of ordered){if(host===cursor)cursor=cursor.nextSibling;else box.insertBefore(host,cursor)}
 const keep=new Set(ordered);for(const node of Array.from(box.children))if(!keep.has(node))node.remove();
}
function renderRows(){
 const box=$("translators"),editKey=editorKey(),wanted=[],kept=new Set(),active=document.activeElement;
 const caret=active&&typeof active.selectionStart==="number"?[active.selectionStart,active.selectionEnd]:null;
 const seen=new Set();
 for(const r of records){
   const k=key(r);if(seen.has(k)||(!shown(r)&&k!==editKey&&k!==lastSaved?.key))continue;seen.add(k);
   const editing=k===editKey,c=translatorCards.get(k)||makeTranslatorCard(k);
   const j=r.port?jobs.find(x=>x.port===r.port):null;
   const signature=JSON.stringify([r,editing,siteBusy,selected.has(k),health.get(k),j?.state,helperConnected]);
   if(c.signature!==signature){c.slot.replaceChildren(makeTranslatorRow(r,editing));c.signature=signature}
   c.host.classList.toggle("editing",editing);
   const message=lastSaved?.key===k?lastSaved.message:"";if(c.result.textContent!==message)c.result.textContent=message;c.result.hidden=!message;
   if(editing&&$("editor").parentNode!==c.host)c.host.append($("editor"));
   wanted.push(c.host);kept.add(k);
 }
 // If Novelia temporarily stops reporting the edited translator, keep the draft
 // at its old position, but do not allow saving to another or missing target.
 if(editKey&&!kept.has(editKey)){
   const c=translatorCards.get(editKey)||makeTranslatorCard(editKey);
   if(c.signature!=="missing"){c.slot.replaceChildren(el("div",editorTarget.name+" · 暫時無法讀取原站資料","status"));c.signature="missing"}
   c.host.classList.add("editing");c.result.hidden=true;
   if($("editor").parentNode!==c.host)c.host.append($("editor"));
   const previous=Array.from(box.children).indexOf(c.host),position=previous>=0?previous:Math.max(0,editorTarget.i||0);
   wanted.splice(Math.min(position,wanted.length),0,c.host);kept.add(editKey);
 }
 if(!editKey&&$("editor").parentNode!==$("editorHome"))$("editorHome").append($("editor"));
 reconcileTranslatorCards(box,wanted);
 for(const k of translatorCards.keys())if(!kept.has(k))translatorCards.delete(k);
 if(active&&$("editor").contains(active)&&active.isConnected&&document.activeElement!==active){
   active.focus({preventScroll:true});if(caret&&typeof active.setSelectionRange==="function")active.setSelectionRange(...caret);
 }
 $("addTranslator").disabled=siteBusy||!$("tabs").value;for(const b of document.querySelectorAll("[data-batch]"))b.disabled=siteBusy;$("cancelBatch").disabled=!siteBusy;for(const id of ["clearCache","clearDone","retryFailed","clearQueue","allStart","allStop"])$(id).disabled=siteBusy||!$("tabs").value||(id!=="clearCache"&&!nativeActions[id]);$("resetTest").disabled=siteBusy||!$("tabs").value;$("tabs").disabled=siteBusy||!$("editor").hidden;$("scan").disabled=siteBusy;updateSelection();updateEditorAvailability()}

function updateSelection(){$("selectionStatus").textContent="已勾選 "+chosen().length+" 個翻譯器"+(chosen().some(r=>r.port)?" · 連接埠 "+[...new Set(chosen().map(r=>r.port).filter(Boolean))].join("、"):"");for(const id of ["startSelected","stopSelected","clearStart","testSelected"])$(id).disabled=siteBusy||!chosen().length;for(const id of ["selectConnected","selectVisible","selectNone"])$(id).disabled=siteBusy}

async function autoRecoverCache(tid){
 if(siteBusy||tid!==$("tabs").value||!tid)return;
 siteBusy=true;renderRows();
 try{const d=await page("recover",{pendingOnly:true},tid);
   if(d.ok&&/快取已清除/.test(d.message||"")){$("siteStatus").textContent=d.message;await scanRows(false,true);}
 }catch(e){$("siteStatus").textContent=e.message;}finally{siteBusy=false;renderRows();}
}
async function recoverSakura(tid,explicit=false,allowTestReload=false){
 try{
   let d=await page("recover",{cancelDialog:false},tid);
   if(d.closed){await sleep(250);d=await page("recover",{cancelDialog:false},tid);}
   if(d.needsReload&&(explicit||allowTestReload)){
     const safe=await page("resetCheck",null,tid);if(!safe.safe)return {ok:false,reason:safe.reason};
     await chrome.tabs.reload(Number(tid));
     for(let i=0;i<12;i++){await sleep(500);try{const state=await page("list",null,tid);if(!state.testing)return {ok:true,message:"已重新整理原站，解除測試等待。"};}catch{}}
     return {ok:false,reason:"原站仍在載入，稍候再重新讀取。"};
   }
   if(d.cacheWait&&explicit&&confirm("上次清快取結果未確認。解除工具等待紀錄？不會再次清除，也不會自動啟動。"))d=await page("recover",{releaseCacheWait:true},tid);
   if(!d.ok&&explicit&&/尚未關閉的視窗/.test(d.reason||"")&&confirm("取消 Novelia 原站目前的視窗？不會清除小說、停止翻譯或代按其他確認；未儲存的原站編輯可能放棄。")){
     d=await page("recover",{cancelDialog:true},tid);
   }
   return d;
 }catch(e){return {ok:false,reason:e.message};}
}
async function testRow(r,tid){health.set(key(r,tid),{status:"testing",message:"等待 Novelia 測試結果（共享可能需要等待一段時間）"});$("siteStatus").textContent="正在測試 "+r.name+"，請稍候…";renderRows();let d;try{d=await page("test",{...r,timeout:prefs.testTimeout},tid)}catch(e){d={status:"unknown",message:"未能確認 Novelia 測試："+e.message}}health.set(key(r,tid),{status:d.status||"unknown",message:d.message||"Novelia 尚未確認結果"});renderRows();return d.status==="pass"}
async function siteAction(rows,action){if(siteBusy)return;siteBusy=true;cancelled=false;renderRows();const tid=$("tabs").value;let sent=0,skipped=0,failed=0,waiting=0,verified=0,lastError="";
try{if(typeof recoverSakura==="function"&&["start","stop","test"].includes(action))await recoverSakura(tid,false,action==="test");for(const r of rows){if(cancelled)break;try{
    if(action==="test"){const pass=await testRow(r,tid),h=health.get(key(r,tid));if(pass){verified++;sent++}else{lastError=h?.message||"未確認";if(h?.status==="fail"){failed++;sent++}else{waiting++;if(h?.status!=="unavailable")break}}continue}
    if(action==="start"){health.delete(key(r,tid));if(r.state==="running"){skipped++;continue}}
    if(cancelled)break;
    const act=action;const fresh=(await page("list",null,tid)).rows.filter(n=>n.name===r.name&&n.url===r.url);if(fresh.length!==1)throw Error("翻譯器已變更，未送出");const d=await page(act,fresh[0],tid);if(d.skipped){skipped++;continue}sent++;
    if(act==="trial"){await chrome.tabs.update(Number(tid),{active:true});verified++;break}
    let confirmed=false;for(let i=0;i<20;i++){await sleep(500);const matches=(await page("list",null,tid)).rows.filter(n=>n.name===r.name&&n.url===r.url);const n=matches.length===1?matches[0]:null;if(!n)break;if(n.state===(act==="start"?"running":"stopped")){verified++;confirmed=true;break}}if(!confirmed){failed++;lastError=r.name+"：尚未確認啟動或停止結果"}
}catch(e){failed++;lastError=e.message}await sleep(400)}}finally{siteBusy=false;await scanRows();$("siteStatus").textContent="已送出 "+sent+"；確認 "+verified+"；略過 "+skipped+""+(action==="test"?"；暫未測試／未確認 "+waiting:"")+"；失敗 "+failed+(cancelled?"；已取消剩餘操作":"")+(lastError?"；"+lastError:"")}}
document.querySelectorAll("[data-batch]").forEach(b=>b.addEventListener("click",()=>{const [g,a]=b.dataset.batch.split(":");siteAction(records.filter(r=>g==="all"||r.group===g),a)}));$("cancelBatch").onclick=()=>{cancelled=true;page("cancelTest",null,$("tabs").value).catch(()=>{});$("siteStatus").textContent="停止工具等待，不再送出新的操作"};
$("selectConnected").onclick=async()=>{
  if(!helperConnected){$("siteStatus").textContent="尚未連接本機助手。請到「AutoDL 本機連線」連接助手，才能辨識已接通的主機。";return}
  await refreshJobs();if(!helperConnected){$("siteStatus").textContent="本機助手連線已中斷，請重新連接再試。";return}if(await scanRows(false,true)===false)return;
  const connected=jobs.filter(j=>j.state==="connected"),ports=new Set(connected.map(j=>Number(j.port)));
  selected.clear();for(const r of records)if(r.port&&ports.has(Number(r.port)))selected.add(key(r));renderRows();
  const matches=chosen(),unverified=matches.filter(r=>!connected.some(j=>Number(j.port)===Number(r.port)&&j.service?.ok)).length;
  $("siteStatus").textContent=matches.length?"已勾選 "+matches.length+" 個已接通的翻譯器"+(unverified?"（"+unverified+" 個尚未確認翻譯服務）":"。"):connected.length?"已接通的主機埠："+[...ports].join("、")+"；Novelia 沒有對應翻譯器，請新增或核對網址。":"目前沒有已接通的 AutoDL 主機。";
};
$("selectVisible").onclick=()=>{for(const r of records.filter(shown))selected.add(key(r));renderRows()};$("selectNone").onclick=()=>{selected.clear();renderRows()};
$("testSelected").onclick=()=>siteAction(chosen(),"test");$("startSelected").onclick=()=>siteAction(chosen(),"start");$("stopSelected").onclick=()=>siteAction(chosen(),"stop");
async function nativeAction(a,ask=true){if(siteBusy)return false;const tid=$("tabs").value;if(!tid)return false;
 const prompts={clearQueue:"清空全部小說隊列？正在翻譯或儲存的任務可能保留。"};
 if(ask&&prompts[a]&&!confirm(prompts[a]))return false;
 siteBusy=true;renderRows();$("siteStatus").textContent=a==="clearCache"?"正在請 Novelia 清除快取…":"正在處理原站操作…";try{let d=await recoverSakura(tid,false);if(!(a==="clearCache"&&d.ok&&/快取已清除/.test(d.message||"")))d=await page(a,null,tid);await scanRows(false,true);$("siteStatus").textContent=d.message||"已送出；請查看即時狀態";return !!d.ok}catch(e){$("siteStatus").textContent=e.message;return false}finally{siteBusy=false;renderRows()}}
for(const id of ["clearCache","clearDone","clearQueue","retryFailed","allStart","allStop"])$(id).onclick=()=>nativeAction(id);
$("clearStart").onclick=async()=>{const targets=chosen().filter(r=>r.state==="stopped");if(!targets.length)return;const tid=$("tabs").value;if(await nativeAction("clearCache",false)&&tid===$("tabs").value)await siteAction(records.filter(r=>targets.some(t=>t.name===r.name&&t.url===r.url)),"start")};
$("resetTest").onclick=async()=>{if(siteBusy)return;const tid=Number($("tabs").value);siteBusy=true;renderRows();$("siteStatus").textContent="正在檢查原站卡住的操作…";try{const d=await recoverSakura(tid,true);if(d.ok)health.clear();await scanRows(false,true);$("siteStatus").textContent=d.message||d.reason||"已重新檢查原站。";}finally{siteBusy=false;renderRows();}};
$("refreshSite").onclick=()=>scanRows();$("viewSite").onclick=async()=>{const id=Number($("tabs").value);if(id)await chrome.tabs.update(id,{active:true});else $("siteStatus").textContent="請先開啟 Sakura 翻譯頁。"};

let editorTarget=null,editorTab="",editorInitial=null,editorSaving=false,lastSaved=null;
$("translatorFilter").onchange=()=>{lastSaved=null;renderRows()};
function editorConfig(){return {name:$("trName").value.trim(),url:$("trUrl").value.trim(),concurrency:Number($("trConcurrency").value)}}
function dirtyEditor(){return !$("editor").hidden&&editorInitial!==JSON.stringify(editorConfig())}
function currentEditorTarget(){return editorTarget&&editorTab===$("tabs").value?records.find(r=>key(r)===key(editorTarget,editorTab)):null}
function editorProblem(){
 if($("editor").hidden)return "";
 if(editorTab!==$("tabs").value||!editorTab)return "原本的 Novelia 分頁已變更或關閉。請取消編輯後重新選擇。";
 if(editorTarget){const r=currentEditorTarget();if(!r)return "暫時找不到這個翻譯器，已保留你輸入的資料。請重新讀取清單。";if(r.state!=="stopped"||!r.available?.edit)return "這個翻譯器尚未停止，或原站暫時不能修改。請先停止翻譯器。"}
 return "";
}
function updateEditorAvailability(){
 const message=editorProblem();$("editorNotice").hidden=!message;$("editorNotice").textContent=message;
 $("saveTranslator").disabled=siteBusy||!!message;$("cancelEditor").disabled=editorSaving;
}
function closeEditor(){const k=editorKey();$("editor").hidden=true;$("editorHome").append($("editor"));editorTarget=null;editorTab="";editorInitial=null;return k}
function focusTranslator(k){
 const c=translatorCards.get(k);if(!c)return;
 const b=c.slot.querySelector('[data-action="edit"]');if(b&&!b.disabled)b.focus({preventScroll:true});
 c.slot.scrollIntoView({block:"nearest",inline:"nearest"});
}
function openEditor(r){
 if(siteBusy||!$("tabs").value)return false;
 if(!$("editor").hidden){
   if((r?key(r):null)===editorKey()&&editorTab===$("tabs").value){$("trName").focus({preventScroll:true});return false}
   if(dirtyEditor()&&!confirm("目前的修改尚未儲存，要放棄這次修改嗎？"))return false;
   closeEditor();
 }
 editorTarget=r?{...r}:null;editorTab=$("tabs").value;
 $("editor").hidden=false;$("editorTitle").textContent=r?"修改 "+r.name:"新增翻譯器";
 $("trName").value=r?.name||"";$("trUrl").value=r?.url||"";$("trConcurrency").value=r?.concurrency||1;
 editorInitial=JSON.stringify(editorConfig());$("editorStatus").textContent="";$("editorOpenSite").hidden=true;lastSaved=null;renderRows();
 $("trName").focus({preventScroll:true});$("editor").scrollIntoView({block:"nearest"});return true;
}
$("addTranslator").onclick=()=>openEditor(null);
$("editorOpenSite").onclick=()=>chrome.tabs.update(Number(editorTab),{active:true}).catch(()=>{$("editorStatus").textContent="原本的 Novelia 分頁已關閉。"});
$("cancelEditor").onclick=()=>{
 if(editorSaving)return;if(dirtyEditor()&&!confirm("要放棄尚未儲存的修改嗎？"))return;
 const k=closeEditor();renderRows();if(k)focusTranslator(k);else $("addTranslator").focus({preventScroll:true});
};
function updatedTranslator(r,config){
 let group="other",port=null;try{const u=new URL(config.url);if(u.hostname==="sakura-share.one")group="share";else if(["127.0.0.1","localhost","[::1]"].includes(u.hostname)){port=Number(u.port||(u.protocol==="https:"?443:80));if(/^autodl/i.test(config.name))group="auto"}}catch{}
 return {...r,...config,group,port,count:(r.active||0)+" / "+config.concurrency};
}
$("translatorForm").onsubmit=async e=>{
 e.preventDefault();if(siteBusy||$("editor").hidden)return;
 const problem=editorProblem();if(problem){$("editorStatus").textContent=problem;return}
 const target=currentEditorTarget(),config=editorConfig(),tid=editorTab,oldKey=editorKey();
 if(editorTarget&&!target)return;
 siteBusy=true;editorSaving=true;renderRows();$("editorOpenSite").hidden=true;$("editorStatus").textContent="正在儲存到 Novelia，請稍候…";let focusKey=null;
 try{
   await page(target?"edit":"add",{...target,config},tid);
   // The bridge confirms the saved fields on the source site before returning.
   // Reuse the same card when the record's name or URL changes.
   const newKey=key(config,tid),card=oldKey?translatorCards.get(oldKey):null;
   activeScan++;scanWorking=false;
   if(target&&tid===$("tabs").value){
     records=records.map(r=>key(r)===oldKey?updatedTranslator(r,config):r);
     if(selected.delete(oldKey))selected.add(newKey);
     if(card&&newKey!==oldKey){translatorCards.delete(oldKey);translatorCards.set(newKey,card);card.host.dataset.translatorKey=newKey;card.signature=""}
   }
   closeEditor();lastSaved={key:newKey,message:"已儲存到 Novelia · "+config.name};
   health.clear();renderRows();await scanRows(false,true);
   $("siteStatus").textContent="已確認 "+config.name+" 的設定成功儲存到 Novelia。";
   if(target)focusKey=newKey;
 }catch(e){$("editorStatus").textContent=e.message+"。如有原站視窗需要處理，可按「查看 Novelia 原站」。本次輸入已保留。";$("editorOpenSite").hidden=false}
 finally{siteBusy=false;editorSaving=false;renderRows();if(focusKey)focusTranslator(focusKey)}
};
async function removeTranslator(r){
 if(siteBusy||!confirm("刪除 Novelia 的翻譯器「"+r.name+"」？此操作不會停止 AutoDL 計費。"))return;
 const tid=$("tabs").value;siteBusy=true;renderRows();
 try{await page("remove",r,tid);await scanRows();$("siteStatus").textContent="已確認刪除 "+r.name;}
 catch(e){$("siteStatus").textContent=e.message}
 finally{siteBusy=false;renderRows()}
}
$("scan").onclick=scanTabs;$("tabs").onchange=()=>{selected.clear();scanRows()};$("openWorkspace").onclick=async()=>{await chrome.tabs.create({url:WORKSPACE});$("siteStatus").textContent="開啟後請登入並重新整理清單"};
const helperHint="尚未連接本機助手。請開啟 NTM_Start.exe，貼上視窗中的驗證碼，再按「連接本機助手」。";
function setHelper(message,state){const n=$("localStatus"),badge=$("helperBadge");n.textContent=message;n.dataset.state=state;badge.dataset.state=state;badge.textContent=({online:"本機助手已連線",offline:"本機助手未連線",error:"本機助手連線異常",checking:"正在連接助手"})[state]||"本機助手未連線"}
function setAction(message,state="working"){const n=$("connectionStatus");n.textContent=message;n.dataset.state=state}
const sessionPairKey="ntmLocalPair";
async function rememberPair(code){
 if(!/^[A-Za-z0-9_-]{43}$/.test(code||""))return;
 try{await chrome.storage.session.set({[sessionPairKey]:code});}catch{}
}
async function forgetPair(code){
 try{const saved=await chrome.storage.session.get(sessionPairKey);if(saved[sessionPairKey]===code)await chrome.storage.session.remove(sessionPairKey);}catch{}
}
async function restorePair(){
 try{
   const d=await chrome.storage.session.get(sessionPairKey),code=d[sessionPairKey];
   if(pairCode||pairing||!(/^[A-Za-z0-9_-]{43}$/.test(code||"")))return false;
   pairCode=code;setHelper("正在自動接回本機助手…","checking");return await refreshJobs();
 }catch{return false;}
}
function requireHelper(){
 if(helperConnected&&!pairing)return;
 if(typeof view==="function")view("autodlLocal");$("autoDetails").open=true;
 if(!pairCode&&!pairing&&$("localStatus").dataset.state!=="error")setHelper(helperHint,"offline");
 $("token").focus();
 throw Error(pairing?"正在驗證本機助手，請稍候。":$("localStatus").textContent||helperHint);
}
function loseHelper(message,state="error"){
 helperConnected=false;jobs=[];profiles=[];if(typeof renderHome==="function")renderHome();setHelper(message,state);renderProfiles();renderJobs();renderRows();
}
async function api(path,data={}){
 if(path!=="status")requireHelper();
 if(typeof updateApplying!=="undefined"&&updateApplying&&path!=="status"&&path!=="update-apply")throw Error("正在自動更新，請稍候。");
 const code=pairCode;if(!code)throw Error(helperHint);
 let r;
 try{r=await fetch("http://127.0.0.1:18766/"+path,{method:"POST",headers:{"Authorization":"Bearer "+code,"Content-Type":"application/json"},body:JSON.stringify(data),cache:"no-store",signal:AbortSignal.timeout(5000)})}
 catch{const msg="無法連接本機助手。請確認 NTM_Start.exe 視窗仍開著；若已重新開啟，請貼上新的驗證碼。";if(code===pairCode)loseHelper(msg);throw Error(msg)}
 if(r.status===403||r.status===401){
   const msg="驗證碼不正確或已失效，請從 NTM_Start.exe 視窗重新複製，再按「連接本機助手」。";
   if(code===pairCode){pairCode="";await forgetPair(code);loseHelper(msg)}throw Error(msg);
 }
 const d=await r.json();
 if(!r.ok)throw Error(d.error||"本機助手發生錯誤");
 return d;
}
let profileSignature="";
function orderedProfiles(){return [...profiles].sort((a,b)=>(Number(b.last_used)||0)-(Number(a.last_used)||0)||a.port-b.port)}
function commandIdentity(value){try{const [port,user,host]=parseCommand(value);return JSON.stringify([Number(port),user,host.toLowerCase()])}catch{return ""}}
function updatePasswordStatus(){
 const hint=$("profilePasswordStatus"),saved=profiles.find(p=>p.port===Number($("port").value));
 const command=$("command").value.trim(),same=!!command&&!!saved?.command&&commandIdentity(command)!==""&&commandIdentity(command)===commandIdentity(saved.command);
 let message,state="neutral";
 if($("password").value){message="已輸入本次密碼，將使用這次輸入的密碼。";state="good"}
 else if(!helperConnected){message="尚未連接本機助手，無法確認已儲存的密碼。"}
 else if(saved?.has_password&&same){message="已儲存密碼，可直接登入，不用再輸入。";state="good"}
 else if(saved?.has_password&&saved.command&&!same){message="登入指令已變更，請輸入這次租用的新密碼。";state="warning"}
 else if(saved?.has_password&&!saved.command){message="曾儲存密碼，但沒有儲存登入指令；請貼上原指令或輸入這次密碼。";state="warning"}
 else {message="尚未儲存可用的密碼，請輸入這次密碼。";state="warning"}
 hint.textContent=message;hint.dataset.state=state;
 $("password").placeholder=state==="good"&&!$("password").value?"已儲存，可留空":"輸入這次租用主機的密碼";
}
function renderProfiles(){
 const prev=$("profiles").value,query=$("profileSearch").value.trim().toLowerCase(),sorted=orderedProfiles();
 const signature=JSON.stringify([helperConnected,query,sorted,prev]);
 if(signature!==profileSignature){
   profileSignature=signature;
   $("profiles").replaceChildren(new Option("建立新連線",""));
   for(const p of sorted)$("profiles").append(new Option((p.name||"AutoDL")+" · "+p.port+(p.has_password?" · 已儲存密碼":""),p.port));
   $("profiles").value=sorted.some(p=>String(p.port)===prev)?prev:"";
   const box=$("profileCards");box.replaceChildren();
   const items=sorted.filter(p=>[p.name,p.port,p.command].some(v=>String(v||"").toLowerCase().includes(query)));
   $("profileListStatus").textContent=!helperConnected?"請先連接本機助手，即可載入以前的登入資料。":!sorted.length?"尚未儲存任何主機。首次登入成功後就會出現在這裡。":!items.length?"找不到符合搜尋條件的主機。":"已儲存 "+sorted.length+" 台主機的上次資料（最近用過的排最前面）。";
   for(const p of helperConnected?items:[]){
     const row=el("div",undefined,"profile-card"),info=el("div",undefined,"profile-info"),a=el("div",undefined,"actions");
     const title=el("strong",(p.name||"AutoDL")+" · "+p.port);
     const badge=el("span",p.has_password?"已儲存密碼":"需要輸入密碼","profile-pill "+(p.has_password?"good":"warning"));
     info.append(title,badge,el("small",p.command||"未儲存登入指令"));
     if(p.last_used)info.append(el("small","上次使用："+new Date(p.last_used*1000).toLocaleString("zh-TW")));
     if(String(p.port)===$("profiles").value)row.classList.add("chosen");
     a.append(autoBtn("使用上次資料",()=>{pickProfile(p);focusProfileForm()},"primary"),autoBtn("換新主機，沿用連接埠",()=>{newProfile(p);focusProfileForm()}));
     row.append(info,a);box.append(row);
   }
 }
 updatePasswordStatus();
}
function refreshJobs(){
 if(refreshPromise)return refreshPromise;
 if(!pairCode)return Promise.resolve(false);
 const code=pairCode;
 refreshPromise=(async()=>{try{
   const d=await api("status");
   if(code!==pairCode)return false;
   if(!Array.isArray(d.jobs)||!Array.isArray(d.profiles))throw Error("本機助手回傳的狀態不完整，請確認已使用最新版本。");
   const wasConnected=helperConnected;helperConnected=true;jobs=d.jobs;profiles=d.profiles;if(!wasConnected)await rememberPair(code);if(typeof renderHome==="function")renderHome();
   renderProfiles();renderJobs();renderRows();
   setHelper("本機助手已連接 · "+jobs.filter(j=>j.state==="connected").length+" 台 AutoDL 主機已接到電腦"+(d.dpapi?"":" · 此電腦不支援 Windows 密碼加密"),"online");
   if($("token").value.trim()===code)$("token").value="";
   if(typeof handleUpdateState==="function")handleUpdateState(d.update);
   if(!wasConnected&&(pairing||!$("connectionStatus").dataset.state))setAction("本機助手已連接，可以登入 AutoDL 檢查顯卡。","success");
   return true;
 }catch(e){if(code===pairCode)loseHelper(e.message);return false}
 finally{refreshPromise=null}})();
 return refreshPromise;
}
$("pair").onclick=async()=>{
 if(pairing)return;
 const code=$("token").value.trim();
 if(!code){if(!helperConnected)setHelper(helperHint,"offline");$("token").focus();return}
 pairing=true;$("pair").disabled=true;setHelper("正在連接本機助手並確認驗證碼…","checking");
 try{
   if(refreshPromise)await refreshPromise;
   helperConnected=false;pairCode=code;setHelper("正在連接本機助手並確認驗證碼…","checking");
   await refreshJobs();
 }finally{pairing=false;$("pair").disabled=false}
};
function hidePassword(){$("showPassword").checked=false;$("password").type="password"}
function focusProfileForm(){$("form").scrollIntoView?.({block:"nearest",behavior:"smooth"});if(!$("command").value)$("command").focus();else if(!profiles.some(p=>p.port===Number($("port").value)&&p.has_password&&p.command&&commandIdentity(p.command)===commandIdentity($("command").value)))$("password").focus()}
function resetImportedHost(){const b=$("openImportedHost");b.hidden=true;b.onclick=null;}
function pickProfile(p){
 resetImportedHost();
 $("profiles").value=profiles.some(x=>x.port===p.port)?String(p.port):"";
 $("profileFormTitle").textContent="使用上次資料："+(p.name||"AutoDL")+" · "+p.port;
 $("name").value=p.name||"";$("port").value=p.port;$("command").value=p.command||"";$("password").value="";hidePassword();
 $("rate").value=p.rate||0;$("runDirectory").value="";$("rememberCommand").checked=!!p.remember_command;$("rememberPassword").checked=!!p.remember_password;$("mode").value="confirm";
 preview();renderProfiles();
}
function nextPort(){let p=6006;while(jobs.some(j=>j.port===p)||profiles.some(j=>j.port===p)||p===18766)p++;return p}
function newProfile(reuse=null){
 resetImportedHost();
 $("profiles").value="";
 const n=reuse?reuse.port:nextPort();
 $("profileFormTitle").textContent=reuse?"換新主機："+(reuse.name||"AutoDL")+" · 沿用 "+n:"新的主機連線";
 $("name").value=reuse?(reuse.name||"AutoDL-"+(n-6005)):"AutoDL-"+(n-6005);
 $("port").value=n;$("command").value="";$("password").value="";hidePassword();$("rate").value="0";$("runDirectory").value="";
 $("mode").value="confirm";$("rememberCommand").checked=true;$("rememberPassword").checked=true;
 preview();renderProfiles();
}
// Explicit import from the chosen, running AutoDL instance; keep credentials only in this form until user logs in.
function importAutoDLConnection(data,openOrigin){
 newProfile();
 $("name").value=String(data.name||"AutoDL");$("profileFormTitle").textContent="AutoDL："+$("name").value;
 let command="";try{parseCommand(String(data.command||""));command=String(data.command).trim();}catch{}
 $("command").value=command;$("password").value=command&&typeof data.password==="string"?data.password:"";hidePassword();
 if(Number.isFinite(data.rate)&&data.rate>=0)$("rate").value=data.rate;
 preview();updatePasswordStatus();
 const b=$("openImportedHost"),complete=!!command&&!!$("password").value;
 b.hidden=complete||typeof openOrigin!=="function";
 if(!b.hidden)b.onclick=async()=>{b.disabled=true;try{await openOrigin()}catch{setAction("無法開啟原站這台主機，請回主機管理重新讀取。","error")}finally{b.disabled=false}};
 const next=helperConnected?"確認連接埠後按「登入 AutoDL 主機」。":"請先連接本機助手，再登入 AutoDL 主機。";
 const why=complete?"":(command?data.credentials?.password:data.credentials?.command);
 const detail=why?"（"+why+"）":"";
 setAction(complete?"已帶入主機名稱、SSH 指令及密碼。"+next:command?"已帶入主機名稱及 SSH 指令，但未能讀到密碼"+detail+"。可按「查看原站這台主機」補上密碼。":"已帶入主機名稱，但未能讀到 SSH 登入指令"+detail+"。可按「查看原站這台主機」補上指令及密碼。",complete?"success":"warning");
 $("form").scrollIntoView?.({block:"nearest",behavior:"smooth"});
 if(!command)$("command").focus();else if(!$("password").value)$("password").focus();else $("port").focus();
}
$("profiles").onchange=()=>{const p=profiles.find(p=>p.port===Number($("profiles").value));if(p)pickProfile(p);else newProfile()};
$("newSlot").onclick=()=>newProfile();
$("newProfile").onclick=()=>{newProfile();focusProfileForm()};
$("profileSearch").oninput=()=>renderProfiles();
$("command").oninput=()=>updatePasswordStatus();
$("port").oninput=()=>updatePasswordStatus();
$("password").oninput=()=>updatePasswordStatus();
$("forget").onclick=async()=>{try{requireHelper();const port=Number($("port").value);if(!confirm("清除 "+port+" 這組連線的登入指令與密碼？不會停止 AutoDL 租用或計費。"))return;await api("forget",{port});setAction("已清除這組儲存的登入資料。","success");for(const k of passwords.keys())if(k.startsWith(port+"|"))passwords.delete(k);$("command").value="";$("password").value="";hidePassword();preview();await refreshJobs()}catch(e){setAction(e.message,"error")}};
const passKey=(p)=>p.port+"|"+p.command;
async function launch(p){const r=await api("start",p);for(const k of passwords.keys())if(k.startsWith(p.port+"|")&&k!==passKey(p))passwords.delete(k);if(p.password)passwords.set(passKey(p),p.password);return r}
function formData(){return {name:$("name").value,port:Number($("port").value),command:$("command").value.trim(),password:$("password").value,rate:Number($("rate").value),mode:$("mode").value,remember_command:$("rememberCommand").checked,remember_password:$("rememberPassword").checked,retries:prefs.retries,interval:prefs.interval,monitor:prefs.monitor}}
$("form").onsubmit=async e=>{
 e.preventDefault();const b=$("checkGpu");if(b.disabled)return;b.disabled=true;
 try{
   requireHelper();
   const p=formData();
   parseCommand(p.command);
   if(!Number.isInteger(p.port)||p.port<1024||p.port>65535||p.port===18766)throw Error("本機連接埠請填 1024～65535 的整數，不可使用 18766。");
   if(!Number.isFinite(p.rate)||p.rate<0||p.rate>10000)throw Error("租用費用請填 0～10000，或留空。");
   if(jobs.some(j=>j.port===p.port&&["connecting","connected","ready","reconnecting","stopping"].includes(j.state)))throw Error("這個連接埠還在使用中，請先切斷舊的 AutoDL 連線，再更換登入指令。");
   setAction("正在請本機助手登入 "+(p.name||"AutoDL")+" 並檢查顯卡…");
   await launch(p);$("password").value="";hidePassword();updatePasswordStatus();
   setAction("已送出 AutoDL 檢查。請看下方主機狀態；這一步尚未啟動 Novelia 翻譯。","success");
   await refreshJobs();
 }catch(err){setAction(err.message,"error")}finally{b.disabled=false}
};
async function retryJob(j,approved){try{await launch({...j,approved,password:passwords.get(passKey(j))||""});await refreshJobs()}catch(e){pickProfile({...j,remember_command:j.remember_command,remember_password:j.remember_password});$("password").focus();throw e}}
async function copy(t){await navigator.clipboard.writeText(t);setAction("已複製 "+t,"success")}
function renderJobs(){const box=$("jobs");box.replaceChildren();for(const j of jobs){const row=el("div",undefined,"listrow"),info=el("div"),h=el("strong",j.name);h.append(el("span",labels[j.state]||j.state,"chip "+j.state));const url="http://127.0.0.1:"+j.port;info.append(h,el("small",url+" · "+j.message));
if(j.gpus?.length)for(const gpu of j.gpus)info.append(el("div",gpu.name+" · 顯示卡記憶體 "+gpu.memory_used+"/"+gpu.memory_total+" MiB · 使用率 "+gpu.utilization+"%","details"));
else if(j.state==="ready")info.append(el("small","未取得顯卡資訊，請到 AutoDL 確認"));
if(j.service)info.append(el("small",(j.service.ok?"翻譯服務有回應":"翻譯服務沒有正常回應")+" · "+j.service.message));
if(j.port_ok!==null)info.append(el("small",j.port_ok?"本機連接埠可使用":"本機連接埠已被占用"));
if(j.rate>0)info.append(el("small","估計 ¥"+(Math.max(0,(Date.now()/1000-j.started)/3600)*j.rate).toFixed(2)+"（從本次檢查開始估算，非實際帳單）"));
if(j.save_warning)info.append(el("small",j.save_warning));
const controls=el("div",undefined,"job-actions"),auto=el("div"),a=el("div",undefined,"actions");auto.append(el("div","AutoDL 主機／電腦連線","job-action-label"),a);controls.append(auto);if(j.state==="connected")a.append(autoBtn("複製 Novelia 翻譯器網址",()=>copy(url)));
if(j.state==="trust"){info.append(el("small","主機身分識別碼（SSH 指紋）："+j.fingerprint+(j.changed_key?"（識別碼已變更）":"")));a.append(autoBtn("確認上方主機識別碼並登入",async()=>{if(!j.changed_key||confirm("主機識別碼已變更，請核對 AutoDL 的主機身分後再繼續：\n"+j.fingerprint))await retryJob(j,j.fingerprint)},"primary"))}
if(["ready","connected"].includes(j.state)&&!j.service?.ok){
 if(j.gpus?.length&&!j.checking&&!j.sakura_attempted){
   a.append(autoBtn(j.state==="ready"?"啟動 AutoDL 上的 Sakura 並接到電腦":"啟動 AutoDL 上的 Sakura",async()=>{const directory=$("runDirectory").value.trim();await api("sakura-start",{id:j.id,directory});setAction("已要求 AutoDL 主機執行 ./run，最多等待五分鐘；就緒後會自動接到電腦。","success");await refreshJobs()},"primary"));
 }
 if(!j.checking)a.append(autoBtn("重新檢查 AutoDL 的 Sakura",async()=>{await api("probe",{id:j.id});await refreshJobs()}));
 if(j.sakura_attempted&&!j.checking)info.append(el("small","若仍未就緒，請開啟 AutoDL 官網 → JupyterLab 確認，不會重複執行 ./run。"));
}
if(j.state==="ready"&&j.service?.ok&&j.gpus?.length&&!j.checking){a.append(autoBtn("將 AutoDL 主機接到電腦",async()=>{await api("approve",{id:j.id});setAction("已要求將 "+j.name+" 接到電腦。","success");await refreshJobs()},"primary"))}
if(j.state==="ready"&&(!j.service?.ok||!j.gpus?.length)&&!j.checking){const more=el("details");more.append(el("summary","其他操作"),autoBtn("只接到電腦（尚未確認 Sakura）",async()=>{if(!confirm("Sakura 還沒確認就緒，只建立本機連線？"))return;await api("approve",{id:j.id,override:true});await refreshJobs()}));a.append(more)}
if(j.state==="connected"){if(j.service?.ok)a.append(autoBtn("重新檢查 AutoDL 的 Sakura",async()=>{await api("probe",{id:j.id});await refreshJobs()}));const matching=records.filter(r=>Number(r.port)===Number(j.port));const site=el("div",undefined,"novelia-job-actions"),sa=el("div",undefined,"actions");site.append(el("div","Novelia 翻譯操作","job-action-label"),sa);controls.append(site);if(matching.length){sa.append(btn("勾選對應的翻譯器",()=>{view("sakura");for(const r of matching)selected.add(key(r));renderRows()}));sa.append(btn("測試 Novelia 翻譯器",()=>{view("sakura");return siteAction(matching,"test")}));sa.append(btn("啟動 Novelia 翻譯器",()=>{view("sakura");return siteAction(matching,"start")},"primary"));sa.append(btn("停止 Novelia 翻譯器",()=>siteAction(matching,"stop")))}else {info.append(el("small","尚未找到對應 Novelia 翻譯器"));sa.append(btn("新增對應的 Novelia 翻譯器",()=>{view("sakura");if(openEditor(null)){$("trName").value=j.name;$("trUrl").value=url;editorInitial=JSON.stringify(editorConfig())}}))}}
if(["connected","connecting","ready","reconnecting","stopping","trust"].includes(j.state)){const b=autoBtn("中斷電腦連線（不關機）",async()=>{await api("stop",{id:j.id});setAction("已要求切斷 "+j.name+" 的本機連線；仍須到 AutoDL 官網確認停止計費。","success");await refreshJobs()});b.disabled=j.state==="stopping";a.append(b)}
if(["error","stopped"].includes(j.state))a.append(autoBtn("重新檢查 AutoDL",()=>retryJob(j)));
const more=el("details");more.append(el("summary","修改登入資料"),autoBtn("帶回登入表單",()=>{pickProfile({...j,remember_command:j.remember_command,remember_password:j.remember_password});$("password").focus()}));a.append(more);
row.append(info,controls);box.append(row)}}
$("approveAll").onclick=async()=>{try{requireHelper();const ready=jobs.filter(j=>j.state==="ready"&&j.service?.ok&&j.gpus?.length);if(!ready.length)throw Error("目前沒有通過檢查且等待確認的 AutoDL 主機");let n=0;for(const j of ready){try{await api("approve",{id:j.id});n++}catch{}}await refreshJobs();setAction("已送出 "+n+" 台 AutoDL 主機的連線確認。","success")}catch(e){setAction(e.message,"error")}};
$("stopAll").onclick=async()=>{try{requireHelper();if(confirm("中斷所有本機 AutoDL 連線？租用中的主機仍可能計費。")){await api("stop-all");setAction("已要求切斷全部 AutoDL 本機連線；主機仍須到官網關機或退租。","success");await refreshJobs()}}catch(e){setAction(e.message,"error")}};
async function scanYoudao(){const ts=await chrome.tabs.query({url:"https://n.novelia.cc/favorite/local*"});$("youdaoTabs").replaceChildren();for(const t of ts){if(/^\/favorite\/local(?:\/|$)/.test(new URL(t.url).pathname))$("youdaoTabs").append(new Option(t.title+" · "+t.id,t.id))}if(!$("youdaoTabs").options.length)$("youdaoTabs").append(new Option("請先開啟收藏頁",""))}
$("scanYoudao").onclick=scanYoudao;
$("openFavorite").onclick=()=>chrome.tabs.create({url:FAVORITE});
$("runYoudao").onclick=async()=>{try{const id=Number($("youdaoTabs").value);if(!id)throw Error("請先開啟收藏頁");await chrome.scripting.executeScript({target:{tabId:id},world:"MAIN",files:["youdao-runtime-2.1.4.js"]});await chrome.tabs.update(id,{active:true});$("youdaoStatus").textContent="已送出面板開啟指令，請在收藏頁確認。"}catch(e){$("youdaoStatus").textContent=e.message}};
let dashboardWakeAt=0;
function dashboardWake(){
 if(document.hidden||Date.now()-dashboardWakeAt<2000)return;dashboardWakeAt=Date.now();
 refreshJobs();if(!siteBusy)scanTabs().catch(e=>$("siteStatus").textContent=e.message)
}
document.addEventListener("visibilitychange",dashboardWake);for(const event of ["focus","pageshow","online"])window.addEventListener(event,dashboardWake);
setInterval(()=>{if(!siteBusy&&!scanWorking)scanTabs().catch(e=>$("siteStatus").textContent=e.message)},15000);
setInterval(refreshJobs,2500);setInterval(()=>{if(!siteBusy){if($("tabs").value)scanRows(false);else scanTabs().catch(e=>$("siteStatus").textContent=e.message)}},3000);preview();initSettings();scanTabs();scanYoudao();initNavigation();renderHome();


const RELEASE_REPO="joeywen0830/novelia-translation-manager";
let releaseUrl="";
const installedVersion=chrome.runtime.getManifest().version;
$("headerVersion").textContent=$("currentVersion").textContent=installedVersion;
function cmpVersion(a,b){const x=a.split(".").map(Number),y=b.split(".").map(Number);for(let i=0;i<3;i++){if(x[i]!==y[i])return x[i]-y[i]}return 0}
function updateReleaseMessage(version,newer,connected,supported){
 if(!newer)return "目前已是最新免安裝版："+version;
 if(!connected)return "發現新版 "+version+"；請連接你目前已安裝的 NTM_Start.exe，即可由工具自動更新。不必先下載新版助手。";
 if(!supported)return "發現新版 "+version+"；目前連接的助手不支援自動更新，首次升級需使用 Update_NTM.cmd。";
 return "發現新版 "+version+"；已連接目前的本機助手，可直接自動下載及安裝。";
}
async function checkPublished(){const b=$("checkUpdate");b.disabled=true;$("downloadUpdate").disabled=true;releaseUrl="";try{
 const r=await fetch("https://api.github.com/repos/"+RELEASE_REPO+"/releases?per_page=50",{cache:"no-store",signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error("HTTP "+r.status);const all=await r.json();
 const valid=all.filter(x=>!x.draft&&!x.prerelease&&/^ntm-v\d+\.\d+\.\d+$/.test(x.tag_name)&&x.assets?.some(a=>a.name==="NTM-Portable-v"+x.tag_name.slice(5)+"-win-x64.zip")&&x.assets?.some(a=>a.name==="portable-manifest.json")).sort((a,b)=>cmpVersion(b.tag_name.slice(5),a.tag_name.slice(5)));
 if(!valid.length)throw Error("GitHub 尚未發布可下載的免安裝版本");
 const v=valid[0].tag_name.slice(5),newer=cmpVersion(v,chrome.runtime.getManifest().version)>0;
 if(!helperConnected||!updateState?.supported)updateStatus(updateReleaseMessage(v,newer,helperConnected,!!updateState?.supported));
 else if(newer&&!updateRequest&&!updateApplying&&updateState?.state!=="ready"&&updateState?.state!=="checking")requestPrepare();
 if(newer){releaseUrl="https://github.com/"+RELEASE_REPO+"/releases/tag/ntm-v"+v;$("downloadUpdate").disabled=false}
 }catch(e){$("updateStatus").textContent="檢查失敗："+e.message}finally{b.disabled=false}}
$("downloadUpdate").onclick=()=>{if(releaseUrl)chrome.tabs.create({url:releaseUrl})};



// Download while working, apply only when no job or UI operation is in progress.
let autoUpdateEnabled=true,updateState=null,updateRequest=false,updateApplying=false,updateStartedAt=0,updateManual=false,applyFailure="",nextUpdateCheck=0,lastInteraction=Date.now();
const currentVersion=installedVersion;
const updateStatus=(s)=>$("updateStatus").textContent=s;
const resumeKey="ntmUpdateResume";
function updateBlockers(info=updateState,manual=updateManual){
 const reasons=[];
 if(info?.busy)reasons.push("AutoDL 本機連線仍在使用，請翻譯結束後中斷本機連線（不必關機）");
 const translating=tasks.filter(t=>["处理中","處理中","翻譯中","翻译中","running"].includes(t.state)||t.status==="running"||t.active>0||t.translating>0);
 if(translating.length)reasons.push("Novelia 尚有 "+translating.length+" 本小說正在翻譯");
 else if(tasks.some(t=>!t.state||t.state==="未知")&&records.some(r=>r.state==="running"))reasons.push("Novelia 有小說的翻譯狀態無法確認，請先檢查原站");
 // An enabled translator without actual work is not a reason to block updating.
 if(siteBusy||editorSaving||pairing||$("checkGpu").disabled)reasons.push("正在處理操作");
 if(!$("editor").hidden)reasons.push("請先儲存或取消翻譯器編輯");
 if($("password").value)reasons.push("AutoDL 本機連線表單還有未使用的密碼，請先完成登入或清空該輸入框");
 if(typeof globalThis.ntmCloudUpdateBlockers==="function")reasons.push(...globalThis.ntmCloudUpdateBlockers());
 else if(typeof globalThis.ntmCloudBusy==="function"&&globalThis.ntmCloudBusy())reasons.push("AutoDL 主機管理仍有操作或餘額監測");
 if(!manual&&Date.now()-lastInteraction<15000)reasons.push("請停止操作 15 秒");
 return reasons;
}
function canAutoApply(){return updateBlockers().length===0}
async function requestPrepare(){
 if(updateRequest||updateApplying||pairing||!helperConnected)return;
 updateRequest=true;nextUpdateCheck=Date.now()+5*60000;
 try{await api("update-prepare");updateStatus("正在背景下載新版，不影響目前工作。")}
 catch(e){updateStatus("更新檢查未完成："+e.message)}
 finally{updateRequest=false}
}
async function tryApply(target){
 if(updateApplying||updateRequest||!canAutoApply())return;
 updateRequest=true;
 try{
   const open=await chrome.tabs.query({url:chrome.runtime.getURL("dashboard.html")+"*"});
   if(open.length>1){updateStatus("新版已下載；請關閉其他 NTM 管理分頁，只保留這一頁，不用關閉 Chrome。");return;}
   if(!canAutoApply()||updateState?.busy||updateState?.state!=="ready")return;
   await chrome.storage.local.set({[resumeKey]:{token:pairCode,expires:Date.now()+10*60000,view:activeView,target,reload:false}});
   if(!canAutoApply()){await chrome.storage.local.remove(resumeKey);return;}
   updateApplying=true;updateStartedAt=Date.now();updateStatus("正在自動安裝 "+target+"，本機助手會自行重新開啟。");
   await api("update-apply");
 }catch(e){updateApplying=false;await chrome.storage.local.remove(resumeKey).catch(()=>{});applyFailure=e.message;updateManual=false;updateStatus("暫未更新："+e.message)}
 finally{updateRequest=false;if(updateApplying)updateManual=false}
}
async function finishUpdate(version){
 if(updateRequest)return;
 updateRequest=true;
 try{
   const d=await chrome.storage.local.get(resumeKey),r=d[resumeKey];
   if(!r||r.target!==version||r.expires<Date.now()){
     updateStatus("本機助手已更新至 "+version+"；瀏覽器仍顯示舊版。請在 chrome://extensions 重新載入 NTM 擴充功能。");
     return;
   }
   if(!canAutoApply()&&!updateApplying){updateStatus("新版 "+version+" 已安裝，待目前操作結束後重新載入工具介面。");return;}
   await chrome.storage.local.set({[resumeKey]:{...r,reload:true}});
   updateStatus("已安裝 "+version+"，正在重新開啟新版介面。");
   chrome.runtime.reload();
 }finally{updateRequest=false}
}
function handleUpdateState(info){
 updateState=info;
 if(!info?.supported){if(autoUpdateEnabled&&Date.now()>=nextUpdateCheck){nextUpdateCheck=Date.now()+5*60000;checkPublished()}return;}
 if(cmpVersion(info.version,currentVersion)>0){
   updateStatus("本機助手已更新至 "+info.version+"；正在確認新版介面。");
   finishUpdate(info.version).catch(e=>updateStatus(e.message));return;
 }
 if(info.state==="error"){
   if(updateApplying){updateApplying=false;chrome.storage.local.remove(resumeKey).catch(()=>{});}
   updateStatus("更新未完成，原版本仍可使用："+(info.message||"請稍後再試"));if(autoUpdateEnabled&&Date.now()>=nextUpdateCheck&&!updateApplying){nextUpdateCheck=Date.now()+5*60000;requestPrepare()}return;
 }
 if(info.state==="checking"){updateStatus("正在背景檢查／下載新版。");return;}
 if(info.state==="applying"){updateStatus("正在自動安裝，請稍候。");return;}
 if(updateApplying){
   if(Date.now()-updateStartedAt<5000){updateStatus("正在自動安裝，請稍候。");return;}
   updateApplying=false;updateStatus("本機助手仍是舊版，將重新確認更新狀態。");
 }
 if(info.state==="ready"){
   if(applyFailure){updateStatus("安裝未完成："+applyFailure+"；請按「現在更新」再試。");return;}
   const reasons=updateBlockers(info);
   if(!autoUpdateEnabled&&!updateManual){updateStatus("新版 "+info.target+" 已下載；自動更新已關閉，可按「現在更新」。");return;}
   if(reasons.length){updateStatus("新版 "+info.target+" 已下載"+(updateManual?"，已排定更新":"")+"；等待："+reasons.join("；")+"。");return;}
   updateStatus("新版 "+info.target+" 已下載，正在準備安裝。");
   tryApply(info.target);return;
 }
 if(info.state==="current")updateStatus("目前已是最新版本："+info.version);
 if(autoUpdateEnabled&&Date.now()>=nextUpdateCheck)requestPrepare();
}
$("checkUpdate").onclick=async()=>{
 if(!helperConnected){if(pairCode)await refreshJobs();else await restorePair();}
 if(helperConnected&&updateState?.supported){if(updateState.state==="ready")handleUpdateState(updateState);else requestPrepare()}else checkPublished();
};
async function connectForUpdate(){
 if(helperConnected)return true;
 updateStatus("正在嘗試接回目前的本機助手…");
 if(pairCode)await refreshJobs();else await restorePair();
 if(helperConnected)return true;
 updateStatus("尚未接上目前已安裝的 NTM_Start.exe。請開啟它並連接，不需要手動安裝新版。");
 return false;
}
$("applyUpdate").onclick=async()=>{
 applyFailure="";
 if(!await connectForUpdate()){updateManual=false;return;}
 if(!updateState?.supported){updateManual=false;updateStatus("目前這個助手不支援自動更新，首次升級才需執行 Update_NTM.cmd。");return;}
 updateManual=true;
 if(updateState.state==="ready"||cmpVersion(updateState.version,currentVersion)>0)handleUpdateState(updateState);else requestPrepare();
};
$("autoUpdateEnabled").onchange=async()=>{autoUpdateEnabled=$("autoUpdateEnabled").checked;await chrome.storage.local.set({ntmAutoUpdate:autoUpdateEnabled});if(autoUpdateEnabled){nextUpdateCheck=0;if(updateState)handleUpdateState(updateState);else checkPublished()}else updateStatus("已關閉自動更新，仍可手動檢查。")};
for(const event of ["pointerdown","keydown","input"])document.addEventListener(event,()=>{lastInteraction=Date.now()},{passive:true});
(async()=>{
 try{
   const d=await chrome.storage.local.get(["ntmAutoUpdate",resumeKey]);
   autoUpdateEnabled=d.ntmAutoUpdate!==false;$("autoUpdateEnabled").checked=autoUpdateEnabled;
   const r=d[resumeKey];
   if(r&&r.expires>Date.now()&&/^[A-Za-z0-9_-]{43}$/.test(r.token||"")&&!pairing&&!pairCode){
     pairCode=r.token;view(r.view||"sakura",false);
     if(r.target===currentVersion){
       await chrome.storage.local.remove(resumeKey);if(await refreshJobs())updateStatus("已自動更新至 "+currentVersion+"。");
     }else{
       updateApplying=true;updateStartedAt=Date.now();updateStatus("正在確認自動更新結果，請稍候。");await refreshJobs();
       // If the helper reports an unapplied or failed update, its state is authoritative.
     }
   }else {
     if(r&&r.expires<=Date.now())await chrome.storage.local.remove(resumeKey);
     await restorePair();
   }
   if(autoUpdateEnabled&&!helperConnected&&!updateApplying){await checkPublished()}
 }catch(e){updateStatus("更新狀態未確認："+e.message)}
})();

setInterval(()=>{
 if(updateApplying&&!helperConnected&&Date.now()-updateStartedAt>150000){updateApplying=false;applyFailure="本機助手重新啟動尚未確認，請查看 NTM_Start.exe 視窗或重新開啟助手";updateStatus(applyFailure);return;}
 if(autoUpdateEnabled&&!helperConnected&&!updateApplying&&!applyFailure&&Date.now()>=nextUpdateCheck){nextUpdateCheck=Date.now()+5*60000;checkPublished();}
},30000);
