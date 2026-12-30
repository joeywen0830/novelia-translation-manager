(function SakuraBookmarklet() {
"use strict";
const VERSION="1.4.1", ID="ntm-sakura-bookmarklet";
const allowed=()=>location.origin==="https://n.novelia.cc"&&location.pathname.replace(/\/$/,"")==="/workspace/sakura-pipeline";
if(!allowed()){alert("請開啟 Sakura 工作區");return}
const previous=document.getElementById(ID);
if(previous){previous.hidden=false;previous.dispatchEvent(new Event("ntm-reopen"));return}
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
const host=document.createElement("div");host.id=ID;
Object.assign(host.style,{position:"fixed",right:"18px",bottom:"18px",zIndex:"2147483646",width:"min(540px,calc(100vw - 36px))",maxHeight:"min(84vh,780px)"});
document.documentElement.append(host);
const shadow=host.attachShadow({mode:"open"});
const style=document.createElement("style");
style.textContent=":host{all:initial;font:14px/1.5 system-ui,sans-serif;color:#173f45}.panel{background:#fff;border:1px solid #9bbab5;border-radius:14px;box-shadow:0 6px 30px #0003;overflow:hidden;display:flex;flex-direction:column;max-height:min(84vh,780px)}.head{display:flex;justify-content:space-between;align-items:center;padding:10px 12px;background:#136d61;color:white;gap:8px}.head b{font-size:16px}.head>div{display:flex;gap:5px}.body{overflow:auto;padding:12px;background:#fff;color:#173f45}.bar{display:flex;gap:5px;flex-wrap:wrap;margin:8px 0}button{font:inherit;border:1px solid #b4c7c3;border-radius:6px;padding:5px 8px;background:#fff;color:#164b46;cursor:pointer}button:disabled{opacity:.45;cursor:default}button.primary{background:#146e60;color:#fff;border-color:#146e60}.head button{padding:2px 7px}.row{border-top:1px solid #e2e9e8;padding:8px 0;display:flex;gap:9px;align-items:flex-start}.info{min-width:0;flex:1}.info strong,.info small{display:block;overflow-wrap:anywhere}.info small{color:#52696b}.mark{font-size:12px;margin-left:6px;color:#185f52}.bad{color:#a4311e}.status{font-size:13px;color:#385c62;background:#edf5f3;padding:7px;border-radius:6px}.note{font-size:12px;color:#526d70;margin:8px 0}.checks{display:flex;gap:12px;align-items:center;flex-wrap:wrap}label{display:flex;align-items:center;gap:5px}select{font:inherit;padding:5px;border:1px solid #b4c7c3;border-radius:6px;color:#164b46;background:white}input[type=checkbox]{accent-color:#146e60} .editor{background:#f4faf8;padding:10px;border:1px solid #b4c7c3;border-radius:8px;margin-bottom:10px}.editor label{display:grid;gap:4px;margin:7px 0}.editor input{font:inherit;min-width:0;padding:6px;border:1px solid #b4c7c3;border-radius:6px} [hidden]{display:none!important}";
shadow.append(style);
const panel=document.createElement("div");panel.className="panel";shadow.append(panel);
const make=(tag,t,cls)=>{const n=document.createElement(tag);if(t!==undefined)n.textContent=t;if(cls)n.className=cls;return n};
const button=(t,fn,cls)=>{const b=make("button",t,cls);b.type="button";b.addEventListener("click",fn);return b};
const head=make("div",undefined,"head"),heading=make("b","NTM Sakura 智慧書籤 "+VERSION),headBtns=make("div"),body=make("div",undefined,"body");
headBtns.append(button("收合",()=>{body.hidden=!body.hidden;headBtns.firstChild.textContent=body.hidden?"展開":"收合"}),button("關閉",()=>{cancel=true;closed=true;clearInterval(timer);host.remove()}));
head.append(heading,headBtns);panel.append(head,body);
const status=make("div","等待讀取翻譯器清單","status"),toolbar=make("div",undefined,"bar"),checks=make("div",undefined,"checks"),list=make("div"),note=make("div","共享可直接使用；AutoDL 一站式連線請使用 NTM 本機助手的 Sakura 工作台。停止翻譯不會停止租用費用。","note");
const filter=make("select");for(const [v,t] of [["share","共享"],["auto","AutoDL"],["other","其他"],["all","全部"]]){const o=make("option",t);o.value=v;filter.append(o)}
const label=make("label","顯示");label.append(filter);
filter.value="all";checks.append(label);body.append(status,checks,toolbar,list,note);
let records=[],tasks=[],nativeActions={},selected=new Set(),health=new Map(),busy=false,cancel=false,closed=false;
const queue=make("div"),queueTitle=make("strong","小說翻譯進度"),queueBar=make("div",undefined,"bar"),taskList=make("div");
queue.append(queueTitle,queueBar,taskList);body.insertBefore(queue,note);
function drawTasks(){queueTitle.textContent="小說翻譯進度 · "+tasks.length+" 本 · 已完成 "+tasks.filter(t=>t.state==="已完成").length;taskList.replaceChildren();for(const t of tasks){const row=make("div",undefined,"row"),info=make("div",undefined,"info");info.append(make("strong",t.name),make("small",({"处理中":"翻譯中","已完成":"已完成","等待中":"等待","失败":"失敗"}[t.state]||t.state)+" · "+(t.done??"?")+"/"+(t.total??"?")+" 章 · 錯誤 "+(t.errors??"?")));if(t.total!==null){const p=make("progress");p.max=Math.max(1,t.total);p.value=t.total===0&&t.state==="已完成"?1:t.done;p.style.width="100%";info.append(p)}row.append(info);taskList.append(row)}if(!tasks.length)taskList.append(make("small","目前沒有讀到小說任務"))}

const route=location.href;
const key=r=>JSON.stringify([r.name,r.url]),visible=()=>records.filter(r=>filter.value==="all"||r.group===filter.value);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function scan(announce=true){if(closed||!allowed()||location.href!==route){dispose();return}const d=webpage("list");if(d.error){records=[];status.textContent=d.error;render();return}records=d.rows;tasks=d.tasks||[];nativeActions=d.actions||{};drawTasks();const keys=new Set(records.map(key));for(const k of selected)if(!keys.has(k))selected.delete(k);if(announce)status.textContent="共 "+records.length+" 個翻譯器 · 共享 "+records.filter(r=>r.group==="share").length+" · AutoDL "+records.filter(r=>r.group==="auto").length;render()}
const batchButtons=[];
function addBatch(t,fn,cls){const b=button(t,fn,cls);batchButtons.push(b);toolbar.append(b)}
addBatch("重新整理清單",()=>scan());addBatch("新增翻譯器",()=>openEditor(null),"primary");addBatch("勾選全部顯示項目",()=>{for(const r of visible())selected.add(key(r));render()});
addBatch("取消勾選",()=>{selected.clear();render()});
addBatch("測試勾選項目",()=>action(visible().filter(r=>selected.has(key(r))),"test"));
addBatch("啟動勾選項目",()=>action(visible().filter(r=>selected.has(key(r))),"start"),"primary");
addBatch("停止勾選項目",()=>action(visible().filter(r=>selected.has(key(r))),"stop"));
addBatch("啟動全部共享",()=>action(records.filter(r=>r.group==="share"),"start"),"primary");
addBatch("停止全部共享",()=>action(records.filter(r=>r.group==="share"),"stop"));
const globals=[];
for(const [a,t] of [["allStart","全部啟動（原站）"],["allStop","全部停止"],["clearCache","清除翻譯快取"],["clearDone","清理已完成"],["retryFailed","重試失敗"],["clearQueue","清空全部隊列"]]){const b=button(t,()=>globalAction(a));globals.push([a,b]);(["clearDone","retryFailed","clearQueue"].includes(a)?queueBar:toolbar).append(b)}
const clearStart=button("清快取並啟動勾選",async()=>{const targets=visible().filter(r=>selected.has(key(r))&&r.state==="stopped");if(!targets.length){status.textContent="請勾選尚未啟動的翻譯器";return}if(confirm("清除快取，再啟動勾選的 "+targets.length+" 個翻譯器？")&&await globalAction("clearCache",false))await action(targets,"start")},"primary");toolbar.append(clearStart);
addBatch("解除卡住",async()=>{let d=await webpage("recover");if(d.needsReload&&confirm("原站沒有翻譯工作。重新整理以解除等待？之後請再點書籤。")){const check=webpage("resetCheck");if(check.safe)location.reload();return;}if(d.cacheWait&&confirm("解除清快取等待紀錄？不會重新清除或自動啟動。"))d=await webpage("recover",{releaseCacheWait:true});if(!d.ok&&/尚未關閉的視窗/.test(d.reason||"")&&confirm("取消原站目前視窗？未儲存的編輯可能放棄。"))d=await webpage("recover",{cancelDialog:true});scan(false);status.textContent=d.message||d.reason||d.error||"已重新檢查。";});
async function globalAction(a,ask=true){if(busy)return false;const prompts={allStart:"直接啟動全部翻譯器？包含未測試或未連線的項目。",allStop:"停止全部翻譯器？不會停止 AutoDL 計費。",clearDone:"清理已完成的小說任務？",clearQueue:"清空全部隊列？正在翻譯或儲存的任務可能保留。"};if(ask&&prompts[a]&&!confirm(prompts[a]))return false;
 busy=true;render();try{const d=await webpage(a);if(d.error)throw Error(d.error);scan(false);status.textContent=d.message||"已送出原站操作";return !!d.ok}catch(e){status.textContent=e.message;return false}finally{busy=false;render()}}

const cancelBtn=button("取消剩餘操作",()=>{cancel=true;webpage("cancelTest");status.textContent="已取消工具等待，不再送出後續操作"});toolbar.append(cancelBtn);
function render(){if(closed)return;list.replaceChildren();for(const r of visible()){
 const line=make("div",undefined,"row"),check=document.createElement("input");check.type="checkbox";check.checked=selected.has(key(r));check.disabled=busy;check.setAttribute("aria-label","選擇 "+r.name);check.onchange=()=>{if(check.checked)selected.add(key(r));else selected.delete(key(r))};
 const info=make("div",undefined,"info"),title=make("strong",r.name);title.append(make("span",r.state==="running"?"運作中":r.state==="stopped"?"已停止":"未知","mark"));info.append(title,make("small",r.url+" · 目前／同時翻譯數 "+(r.count||"未知")+(r.errors?" · 錯誤 "+r.errors:"")));const h=r.state==="running"?null:health.get(key(r));if(h)info.append(make("small",({pass:"測試成功",fail:"測試失敗",unknown:"未確認",testing:"測試中",blocked:"等待處理",unavailable:"暫未測試",cancelled:"已取消等待"}[h.status]||"")+" · "+h.message,h.status==="fail"?"bad":""));
 const controls=make("div",undefined,"bar");controls.style.margin="4px 0 0";
 for(const [a,t] of [["test","測試"],["trial","試翻一小段"],["start","啟動"],["stop","停止"]]){
  const b=button(t,()=>action([r],a),a==="start"?"primary":"");b.disabled=busy||!r.url||r.name==="未辨識"||(a!=="test"&&!r.available?.[a]);controls.append(b)}
 const edit=button("修改設定",()=>openEditor(r)),del=button("刪除",()=>removeTranslator(r));edit.disabled=busy||r.state!=="stopped"||!r.available?.edit;del.disabled=busy||r.state!=="stopped"||!r.available?.remove;controls.append(edit,del);info.append(controls);line.append(check,info);list.append(line)
 }for(const b of batchButtons)b.disabled=busy;cancelBtn.disabled=!busy;filter.disabled=busy;clearStart.disabled=busy;for(const [a,b] of globals)b.disabled=busy||!nativeActions[a]}
async function test(r){health.set(key(r),{status:"testing",message:"等待 Novelia 測試結果，共享可能需要等待一段時間"});status.textContent="正在測試 "+r.name+"，請稍候…";render();let d;try{d=await webpage("test",{...r,timeout:45})}catch(e){d={status:"unknown",message:"未能確認 Novelia 測試："+e.message}}
 const h={status:d.status||"unknown",message:d.message||d.error||"無明確測試結果"};health.set(key(r),h);render();return h.status==="pass"}
async function action(rows,act){
 if(busy||closed||!allowed())return;if(!rows.length){status.textContent="請先勾選翻譯器";return}
 busy=true;cancel=false;render();let sent=0,ok=0,skipped=0,errors=0,waiting=0,lastError="";
 try{for(const r of rows){if(cancel||closed||!allowed()||location.href!==route)break;
   try{if(act==="test"){if(await test(r)){ok++;sent++}else{const h=health.get(key(r));lastError=h?.message||"未確認";if(h?.status==="fail"){errors++;sent++}else{waiting++;if(h?.status!=="unavailable")break}}continue}
   if(act==="start")health.delete(key(r));
   if(act==="start"&&r.state==="running"||act==="stop"&&r.state==="stopped"){skipped++;continue}
   if(cancel||closed||location.href!==route)break;
   const operation=act,d=await webpage(operation,r);
   if(d.error){errors++;lastError=d.error;continue}if(d.skipped){skipped++;continue}sent++;
   if(operation==="trial"){ok++;body.hidden=true;headBtns.firstChild.textContent="展開";break}
   let confirmed=false;for(let i=0;i<12;i++){await sleep(350);if(closed||!allowed()||location.href!==route)break;const current=webpage("list").rows?.[r.i];if(!current||current.name!==r.name||current.url!==r.url)break;if(current.state===(operation==="start"?"running":"stopped")){ok++;confirmed=true;break}}if(!confirmed){errors++;lastError=r.name+"：尚未確認啟動或停止結果"}
   }catch(e){errors++;lastError=e.message}
   await sleep(400)
 }}finally{busy=false;if(!closed){scan(false);status.textContent="已送出 "+sent+" · 已確認 "+ok+" · 略過 "+skipped+""+(act==="test"?" · 暫未測試／未確認 "+waiting:"")+" · 失敗 "+errors+(cancel?" · 已取消剩餘操作":"")+(lastError?" · "+lastError:"")}}
}
const editor=make("div",undefined,"editor");editor.hidden=true;body.insertBefore(editor,list);
let editorTarget=null;
const editorHeading=make("strong"),form=make("form"),editorStatus=make("div",undefined,"status");
function field(title,type){const l=make("label",title),i=make("input");i.type=type;i.required=true;l.append(i);form.append(l);return i}
const en=field("翻譯器名稱","text"),eu=field("翻譯器網址","url"),ec=field("同時翻譯數（併發數）","number");
en.maxLength=120;ec.min=1;ec.max=100;ec.step=1;
const save=make("button","儲存到 Novelia","primary");save.type="submit";
const cancelEditor=button("取消",()=>editor.hidden=true),editorButtons=make("div",undefined,"bar");
editorButtons.append(save,cancelEditor);form.append(make("div","1～100，請依顯卡性能及原站規則調整。","note"),editorButtons,editorStatus);editor.append(editorHeading,form);
function openEditor(r){if(busy)return;editorTarget=r?{...r}:null;editor.hidden=false;editorHeading.textContent=r?"修改 "+r.name:"新增翻譯器";en.value=r?.name||"";eu.value=r?.url||"";ec.value=r?.concurrency||1;editorStatus.textContent="";en.focus();editor.scrollIntoView({block:"nearest"})}
form.onsubmit=async e=>{
 e.preventDefault();if(busy||closed||!allowed())return;
 const config={name:en.value.trim(),url:eu.value.trim(),concurrency:Number(ec.value)};
 busy=true;render();save.disabled=true;cancelEditor.disabled=true;editorStatus.textContent="正在儲存到 Novelia…";
 try{const d=await webpage(editorTarget?"edit":"add",{...editorTarget,config});if(d.error)throw Error(d.error);editor.hidden=true;health.clear();scan(false);status.textContent="已確認 "+config.name+" 的設定成功儲存到 Novelia。"}
 catch(e){editorStatus.textContent=e.message;body.hidden=true;headBtns.firstChild.textContent="展開";alert(e.message)}
 finally{busy=false;save.disabled=false;cancelEditor.disabled=false;render()}
};
async function removeTranslator(r){if(busy||!confirm("刪除 Novelia 翻譯器「"+r.name+"」？此操作不會停止 AutoDL 計費。"))return;busy=true;render();try{const d=await webpage("remove",r);if(d.error)throw Error(d.error);scan(false);status.textContent="已確認刪除 "+r.name}catch(e){status.textContent=e.message}finally{busy=false;render()}}
filter.onchange=render;
function dispose(){closed=true;cancel=true;clearInterval(timer);host.remove()}
host.addEventListener("ntm-reopen",()=>{body.hidden=false;headBtns.firstChild.textContent="收合";if(!busy)scan()});
const timer=setInterval(()=>{if(!allowed()||location.href!==route||!host.isConnected){dispose();return}if(!busy)scan(false);else{const d=webpage("list");if(!d.error){tasks=d.tasks||[];drawTasks()}}},3000);
scan();
})();

