/* AutoDL console bridge. Explicit row-scoped controls and user-confirmed rental; no automatic purchase or release. */
(function(){
"use strict";
const ROOT="https://www.autodl.com";
// Each operation is explicit, grouped by purpose. Advanced settings open the exact native dialog.
const hostManagement=[
 {group:"日常管理",items:[["rename","設定名稱","form"],["schedule","設定定時關機","form"],["cpu","無卡模式開機","cpu"]]},
 {group:"鏡像與資料",items:[["imageChange","更換鏡像","risk"],["imageSave","保存鏡像","form"],["copyData","跨實例複製資料","risk"],["clone","複製實例","cost"]]},
 {group:"硬體與費用",items:[["resize","升級／降級配置","cost"],["diskGrow","擴充資料碟","cost"],["diskShrink","縮減資料碟","risk"],["billing","改為包年／包月","cost"]]},
 {group:"維護",items:[["sshPassword","修改 SSH 密碼","risk"],["reset","重設系統","risk"]]}
];
const paths={instances:"/console/instance/list",rental:"/create"};
function orderedHosts(rows){
 const rank=r=>r.power?.kind==="running"?0:r.power?.kind==="pending"?1:r.power?.kind==="stopped"&&r.power.available==="available"?2:r.power?.kind==="stopped"?3:4;
 return [...rows].sort((a,b)=>rank(a)-rank(b));
}
function pageKind(url){
 try{const u=new URL(url);if(!["https://autodl.com","https://www.autodl.com"].includes(u.origin))return null;
 const p=u.pathname.replace(/\/$/,"");return Object.keys(paths).find(k=>paths[k]===p)||null;
 }catch{return null;}
}
function pickTab(tabs,kind){return tabs.filter(t=>pageKind(t.url)===kind&&Number.isInteger(t.id)).sort((a,b)=>(b.lastAccessed||0)-(a.lastAccessed||0))[0]||null;}
// Exact region/model names from the ordinary AutoDL rental screenshots, not live stock.
const regionCatalog={
 "西北B区":["vGPU-32GB","RTX 5090","RTX PRO 6000","RTX 6000D","vGPU-48GB","RTX 5090 D","H800","RTX 4090D","RTX 4090","RTX 3090","RTX 3080 Ti","RTX 3080x2","RTX A4000","RTX 3060","GTX 1080 Ti","CPU","CPU-close-HT","vGPU-48GB-350W"],
 "北京B区":["vGPU-32GB","RTX 5090","RTX PRO 6000","A800-80GB-NVLink","vGPU-48GB","vGPU-48GB-425W","RTX 5090 D","RTX 4090D","RTX 4090","RTX 3080 Ti","CPU"],
 "重庆A区":["vGPU-32GB","RTX PRO 6000","RTX 6000D","RTX 4090D","RTX 4090","RTX 3090","CPU","RTX 2080 Ti x2"],
 "内蒙B区":["vGPU-32GB","RTX 4090","RTX 3090","RTX 3080 Ti","RTX 3080x2","RTX 2080 Ti x2","TITAN Xp"],
 "北京A区":["H20-NVLink","RTX 3090","V100-SXM2-32GB","RTX 2080 Ti","RTX 3080"],
 "佛山区":["A100-PCIE-40GB","V100-32GB","Tesla T4"],
 "V100专区":["V100-32GB"],"A800专区":["A800-80GB"],"摩尔线程专区":["MTT S4000"]
};
const allRegions=Object.keys(regionCatalog);
function canonicalRegion(v){return String(v||"").trim().replace(/區/g,"区").replace(/重慶/g,"重庆").replace(/內蒙/g,"内蒙").replace(/專/g,"专").replace(/摩爾線程/g,"摩尔线程").toUpperCase();}
function hostConnectionName(r){
 // Prefer the physical location and machine as shown in the original console, not the random instance ID.
 const region=String(r?.region||"").trim().replace(/重庆/g,"重慶").replace(/内蒙/g,"內蒙").replace(/摩尔线程/g,"摩爾線程").replace(/专/g,"專").replace(/区/g,"區").replace(/机/g,"機").replace(/\s*\/\s*/g," / ");
 const name=String(r?.name||"").trim();
 return region?(name&&name!==r.id&&name!==r.region&&name!==region?region+" · "+name:region):name||r?.id||"AutoDL";
}
function regionName(v){return allRegions.find(x=>canonicalRegion(x)===canonicalRegion(v))||String(v||"").trim();}
function regionTargets(value){const items=Array.isArray(value)?value:String(value||"").split(/[,，\n]+/);const chosen=items.map(x=>regionName(x)).filter(Boolean);return chosen.length?[...new Set(chosen)]:allRegions.slice();}
function modelKey(v){return String(v||"").trim().replace(/\s+/g," ").toUpperCase();}
function modelOptions(regions,stocks=[],rows=[]){return [...new Set([...regionTargets(regions).flatMap(r=>regionCatalog[r]||[]),...stocks.map(x=>x.model),...rows.map(x=>x.model)])].sort((a,b)=>a.localeCompare(b));}
function snapshotKey(d,which){const a=which==="rows"?d.rows.map(r=>[r.machine,r.model,r.free,r.price,r.vram]):d.stocks.map(r=>[r.model,r.free,r.total]);return JSON.stringify(a.map(x=>JSON.stringify(x)).sort());}
function confirmedRegion(d,target){return d&&d.region===target&&!d.loading;}
function consistentRows(d){
 return d.rows.every(r=>(!d.region||!r.region||canonicalRegion(r.region)===canonicalRegion(d.region))&&(!d.stocks?.length||d.stocks.some(x=>modelKey(x.model)===modelKey(r.model)&&(!Number.isInteger(x.free)||!Number.isInteger(r.free)||r.free<=x.free))));
}
function staleRows(before,after){return before&&before.rows.length&&after.rows.length&&snapshotKey(before,"rows")===snapshotKey(after,"rows");}
function mergeRegionResults(results,targets){
 const rows=[],stocks=[],coverage=[],headers=[];let balance=null;
 for(const r of targets){const x=results.find(z=>z.region===r);coverage.push({region:r,state:x?.state||"not-scanned",reason:x?.reason||"",rows:x?.data?.rows.length||0,at:x?.at||null,observedAt:x?.data?.observedAt||null});
  if(!x?.data)continue;const d=x.data;if(Number.isFinite(d.balance))balance=d.balance;
  headers.push(...d.headers);rows.push(...d.rows.filter(v=>!v.region||canonicalRegion(v.region)===canonicalRegion(r)).map(v=>({...v,region:r})));stocks.push(...d.stocks.map(v=>({...v,region:r})));
 }
 return {kind:"rental",rows,stocks,balance,coverage,headers:[...new Map(headers.map(h=>[JSON.stringify(h),h])).values()],warnings:coverage.filter(x=>x.state!=="read").map(x=>x.region+"："+x.reason),observedAt:Math.max(0,...results.map(x=>x.data?.observedAt||0)),layout:{regions:coverage.length,read:coverage.filter(x=>x.state==="read").length}};
}
function validRules(r,allowNoMax=false){
 const models=String(r.models||"").split(/[,，\n]+/).map(modelKey).filter(Boolean);
 const regions=String(r.regions||"").split(/[,，\n]+/).map(canonicalRegion).filter(Boolean),vram=Number(r.vram||0);
 const max=allowNoMax&&!String(r.max??"").trim()?null:Number(r.max),count=Number(r.count),minutes=Number(r.minutes),hours=Number(r.hours),reserve=Number(r.reserve);
 if(!Number.isFinite(vram)||vram<0||vram>1024||(max!==null&&(!String(r.max).trim()||!(max>0&&max<=10000)))||!Number.isInteger(count)||![1,2,3,4,5,6,7,8,10,12].includes(count)||!Number.isInteger(minutes)||minutes<1||minutes>180||!(hours>0&&hours<=168)||!Number.isFinite(reserve)||reserve<0)throw Error("請確認最高每卡時價、張數、顯卡記憶體、預計使用與等待時間。");
 return {models,regions,vram,max,count,minutes,hours,reserve,specs:String(r.specs||"").split(/[,，]+/).map(x=>x.trim().toUpperCase()).filter(Boolean),sort:r.sort==="stock"?"stock":"price"};
}
function matchesSelection(x,r){return (!r.models.length||r.models.includes(modelKey(x.model)))&&(!(r.regions||[]).length||r.regions.includes(canonicalRegion(x.region)));}
function filterStock(stocks,r){return stocks.filter(x=>matchesSelection(x,r));}
function candidates(rows,r){
 return rows.filter(x=>matchesSelection(x,r)&&(!r.vram||(Number.isFinite(x.vram)&&x.vram>=r.vram))&&(!(r.specs||[]).length||r.specs.every(k=>String(x.specs||"").toUpperCase().includes(k)))&&Number.isFinite(x.price)&&x.price>0&&(r.max===null||x.price<=r.max)&&Number.isInteger(x.free)&&x.free>=r.count).sort((a,b)=>r.sort==="stock"?b.free-a.free||a.price-b.price:a.price-b.price||b.free-a.free);
}
function funds(balance,r,rate=0){
 if(!Number.isFinite(balance))return {level:"unknown",message:"尚未讀到餘額，請到 AutoDL 確認。"};
 if(r.max===null)return {level:balance<r.reserve?"low":"ok",message:"可用餘額 ¥"+balance.toFixed(2)+"；未設定最高價格，無法估算費用。"+(balance<r.reserve?" 餘額低於保留金額！":"")};
 const hourly=rate+r.max*r.count,need=r.reserve+hourly*r.hours;
 return {level:balance<need?"low":"ok",message:"可用餘額 ¥"+balance.toFixed(2)+"；依預算估計每小時最多 ¥"+hourly.toFixed(2)+"，預計使用需 ¥"+(need-r.reserve).toFixed(2)+"，保留 ¥"+r.reserve.toFixed(2)+(balance<need?"。餘額可能不足！":"。")};
}
// Runs in the signed-in tab, isolated world. Reads only visible, recognized table cells.
function cloudPage(action,arg){
 const p=location.pathname.replace(/\/$/,""), list=p==="/console/instance/list", create=p==="/create";
 if(!["https://autodl.com","https://www.autodl.com"].includes(location.origin)||(!list&&!create&&!(action==="balance"&&(/^\/console(?:\/|$)/.test(p)||/^\/(?:recharge|finance|wallet)(?:\/|$)/.test(p)))))return {error:"請開啟 AutoDL 主機清單或租用新實例頁。"};
 const visible=e=>e.getClientRects().length>0&&getComputedStyle(e).visibility!=="hidden";
 const clean=s=>String(s||"").replace(/\s+/g," ").trim();
 const text=e=>clean(e?.innerText||e?.textContent);
 const fullRentText=/^(?:(?:错误|錯誤|失败|失敗)\s*[:：]?\s*)?(?:当前|當前)主机已满租[，,、]\s*请更换其它主机[。！!]?$/;
 const fullRentVisible=()=>[...document.querySelectorAll('[role="alert"],[role="status"],[role="dialog"],.el-message,.el-notification,.el-message-box,.ant-message,.ant-notification,.arco-message,.arco-notification,.n-message,.n-notification,div,span,p')].some(e=>visible(e)&&fullRentText.test(text(e)));
 if(action==="rentalOutcome")return create?{full:fullRentVisible()}:{error:"原站租用頁已變更"};
 const lines=e=>String(e?.innerText||e?.textContent||"").split(/\n+/).map(clean).filter(Boolean);
 const header=s=>clean(s).replace(/\s+/g,"").replace(/[（]/g,"(").replace(/[）]/g,")").replace(/[▲▼↑↓]/g,"");
 const columns=(cells,rx)=>cells.findIndex(x=>rx.test(header(x)));
 const value=(cells,i)=>i<0?"":text(cells[i]);
 const stock=s=>{const m=s.match(/^(\d+)\s*(?:\/\s*(\d+))?$/);return m&&(!m[2]||+m[1]<=+m[2])?Number(m[1]):null};
 const cost=s=>{const m=s.match(/^(?:[¥￥]\s*)?(\d+(?:\.\d+)?)\s*(?:元)?\s*\/(?:小时|小時|时|時|h)(?:\/卡)?$/i);return m?Number(m[1]):null};
 const currentPrice=e=>{if(!e)return null;const parts=lines(e);if(parts.length===1){const single=cost(parts[0]);if(single!==null)return single;const m=parts[0].match(/^([¥￥]\s*\d+(?:\.\d+)?\s*\/(?:小时|小時|时|時|h))\s+([¥￥]\s*\d+(?:\.\d+)?\s*\/(?:小时|小時|时|時|h))$/i);return m&&cost(m[1])<=cost(m[2])?cost(m[1]):null;}const first=cost(parts[0]);if(first!==null&&parts.slice(1).every(x=>cost(x)!==null))return first;return null};
 // Normalize only a plain SSH login command, never additional options or shell syntax.
 const validCommand=v=>{
   const value=String(v||"").trim().replace(/^[\u200B\uFEFF]+|[\u200B\uFEFF]+$/g,"");
   const m=value.match(/^ssh\s+(?:-p\s*(\d+)\s+([\w.-]+)@([a-zA-Z0-9.-]+)|([\w.-]+)@([a-zA-Z0-9.-]+)\s+-p\s*(\d+))$/i);
   if(!m)return "";const [port,user,host]=m[1]?[m[1],m[2],m[3]]:[m[6],m[4],m[5]];
   return +port>=1&&+port<=65535&&!host.startsWith("-")?"ssh -p "+port+" "+user+"@"+host:"";
 };
 const masked=v=>/^(?:ssh\s*)?[*•●·＊…]{3,}$/i.test(clean(v));
 const validPassword=v=>{const value=String(v??"");return value.length>=4&&value.length<=256&&!masked(value)&&!/[\s\x00-\x1f\x7f]/.test(value)&&!/(?:复制|複製|密码|密碼|登录|登入|登錄)/.test(value)&&!validCommand(value)?value:"";};
 const sshLabel={command:/^(?:SSH\s*)?(?:登录|登入|登錄)(?:指令|命令)\s*[:：]?$/i,password:/^(?:SSH\s*)?(?:登录|登入|登錄)?\s*(?:密码|密碼)\s*[:：]?$/i};
 const copyLabel={command:/^(?:复制|複製|拷贝|拷貝|copy)\s*(?:(?:SSH\s*)?(?:登录|登入|登錄)?\s*(?:指令|命令|command)|SSH)(?:\s*(?:登录|登入|登錄))?$/i,password:/^(?:复制|複製|拷贝|拷貝|copy)\s*(?:SSH\s*)?(?:登录|登入|登錄)?\s*(?:密码|密碼|password)$/i};
 function explicitCredential(cell,kind){
   const values=lines(cell),rx=sshLabel[kind],test=kind==="command"?validCommand:validPassword;
   const found=[];
   for(let i=0;i<values.length;i++){
     const line=values[i],sep=line.search(/[:：]/);
     if(sep>=0&&rx.test(line.slice(0,sep).trim())){const v=test(line.slice(sep+1).trim());if(v)found.push(v);}
     else if(rx.test(line)&&i+1<values.length){const v=test(values[i+1]);if(v)found.push(v);}
   }
   if(kind==="command")for(const line of values){const v=test(line);if(v)found.push(v);}
   const unique=[...new Set(found)];return unique.length===1?unique[0]:"";
 }
 function copyControl(cell,kind){
   const all=[...cell.querySelectorAll("*")].filter(visible);
   const hint=e=>["aria-label","title","data-original-title","data-tooltip","data-icon","alt"].map(k=>clean(e.getAttribute?.(k))).concat(text(e));
   const clickable=e=>typeof e?.click==="function"||typeof e?.dispatchEvent==="function";
   const outer=items=>[...new Set(items)].filter(e=>!items.some(o=>o!==e&&o.contains?.(e)));
   const tag=e=>String(e?.localName||e?.tagName||e?.tag||"").toLowerCase();
   const toClickable=e=>{
     const wrapper=e.closest?.('button,a,[role="button"],[data-clipboard-text]');
     if(wrapper&&wrapper!==cell&&cell.contains?.(wrapper)&&visible(wrapper)&&clickable(wrapper))return wrapper;
     if(clickable(e))return e;
     return e.parentElement!==cell&&cell.contains?.(e.parentElement)&&clickable(e.parentElement)?e.parentElement:null;
   };
   const explicit=outer(all.filter(e=>hint(e).some(v=>copyLabel[kind].test(v))).map(toClickable).filter(Boolean));
   if(explicit.length===1)return {control:explicit[0],method:"label"};
   if(explicit.length>1)return {reason:"複製按鈕不唯一"};
   // Look only within the chosen row's SSH cell. Labels and masked values establish
   // which control copies the command and which copies the password.
   const leaves=rx=>all.filter(e=>rx.test(text(e))&&!all.some(o=>o!==e&&e.contains?.(o)&&rx.test(text(o))));
   const labels=Object.fromEntries(Object.entries(sshLabel).map(([k,rx])=>[k,leaves(rx)]));
   const otherKind=kind==="command"?"password":"command";
   const maskLeaves=all.filter(e=>masked(text(e))&&!all.some(o=>o!==e&&e.contains?.(o)&&masked(text(o))));
   const maskFor=kind==="command"?maskLeaves.filter(e=>/^ssh/i.test(text(e))):maskLeaves.filter(e=>!/^ssh/i.test(text(e)));
   const otherMask=kind==="command"?maskLeaves.filter(e=>!/^ssh/i.test(text(e))):maskLeaves.filter(e=>/^ssh/i.test(text(e)));
   const iconHint=e=>[...hint(e),...["class","data-testid","href","xlink:href"].map(k=>clean(e.getAttribute?.(k)))].some(v=>/^(?:复制|複製|拷贝|拷貝|copy(?: to clipboard)?)$/i.test(v)||/(?:^|[-_\s#])(?:copy|clipboard|fuzhi)(?:[-_\s]|$)/i.test(v))||e.hasAttribute?.("data-clipboard-text");
   const icons=outer(all.filter(iconHint).map(toClickable).filter(e=>e&&e!==cell&&cell.contains?.(e)&&visible(e)));
   // Icon-only SVGs in AutoDL sometimes have no accessible name/class.
   // A uniquely identifiable, empty icon beside the exact masked value is the fallback.
   const glyphs=outer(all.filter(e=>["svg","i","img","use"].includes(tag(e))&&!text(e)).map(toClickable).filter(e=>e&&e!==cell&&cell.contains?.(e)&&visible(e)));
   const opposite=[...labels[otherKind],...otherMask];
   const anchors=[...(maskFor.length===1?maskFor:[]),...(labels[kind].length===1?labels[kind]:[])];
   for(const anchor of anchors){
     for(let group=anchor.parentElement;group&&group!==cell&&cell.contains?.(group);group=group.parentElement){
       if(opposite.some(e=>group.contains?.(e)))break;
       const scoped=items=>items.filter(e=>group.contains?.(e)&&e!==anchor&&!e.contains?.(anchor));
       const named=icons.filter(e=>group.contains?.(e)&&!opposite.some(o=>e.contains?.(o)));
       if(named.length===1)return {control:named[0],method:"icon"};
       if(named.length>1)return {reason:"同一登入欄位有多個複製圖示"};
       if(maskFor.length===1&&group.contains?.(maskFor[0])){
         const visual=scoped(glyphs);
         if(visual.length===1)return {control:visual[0],method:"masked-icon"};
         if(visual.length>1)return {reason:"同一登入欄位有多個圖示"};
       }
     }
   }
   // Some versions render the label and masked text as direct text nodes
   // (no separate label span). Accept only a single smallest credential group.
   const groupRx=kind==="command"?/^(?:SSH\s*)?(?:登录|登入|登錄)(?:指令|命令)\s*[:：]?\s*ssh\s*[*•●·＊…]{3,}$/i:/^(?:SSH\s*)?(?:登录|登入|登錄)?\s*(?:密码|密碼)\s*[:：]?\s*[*•●·＊…]{3,}$/i;
   const groups=all.filter(e=>groupRx.test(text(e))&&!all.some(o=>o!==e&&e.contains?.(o)&&groupRx.test(text(o))));
   if(groups.length===1){
     for(const items of [icons,glyphs]){
       const one=items.filter(e=>groups[0].contains?.(e));
       if(one.length===1)return {control:one[0],method:"combined-mask"};
       if(one.length>1)return {reason:"同一登入欄位有多個圖示"};
     }
   }
   // The two controls may be siblings rather than in separate div groups.
   const follows=(a,b)=>!!(a.compareDocumentPosition?.(b)&4);
   if(labels.command.length===1&&labels.password.length===1&&icons.length===2&&follows(labels.command[0],labels.password[0])){
     const commands=icons.filter(e=>follows(labels.command[0],e)&&follows(e,labels.password[0]));
     const passwords=icons.filter(e=>follows(labels.password[0],e));
     if(commands.length===1&&passwords.length===1)return {control:kind==="command"?commands[0]:passwords[0],method:"ordered-icons"};
   }
   return {reason:"未辨識到這個欄位的複製圖示"};
 }
 async function copyCredential(cell,kind,stillSame){
   const validate=kind==="command"?validCommand:validPassword;
   let located=copyControl(cell,kind);
   for(let i=0;!located.control&&/未辨識/.test(located.reason||"")&&stillSame()&&document.visibilityState!=="visible"&&i<4;i++){await new Promise(resolve=>setTimeout(resolve,200));located=copyControl(cell,kind);}
   const control=located.control;
   if(!control||!enabled(control))return {value:"",reason:located.reason||"複製圖示目前無法使用"};
   if(!stillSame())return {value:"",reason:"主機已變更"};
   const payloads=[control,...control.querySelectorAll?.("[data-clipboard-text]")||[]].map(e=>e.getAttribute?.("data-clipboard-text")).filter(v=>v!=null);
   const declared=[...new Set(payloads)];
   if(declared.length===1&&validate(declared[0]))return {value:validate(declared[0]),method:"declared"};
   if(declared.length>1)return {value:"",reason:"複製內容不唯一"};
   if(declared.length===1&&!masked(declared[0]))return {value:"",reason:"原站複製內容格式不正確"};
   // Run only in the NTM-owned background tab and only during the requested
   // click. Capture the site's outbound copy payload, never the OS clipboard.
   if(document.visibilityState==="visible")return {value:"",reason:"原站分頁已切到前景，請回到工具再試"};
   const captured=[],restore=[];let copying=false,cancelled=false,signal;
   const signalPromise=new Promise(resolve=>signal=resolve);
   const safe=()=>copying&&!cancelled&&document.visibilityState!=="visible"&&stillSame();
   const capture=v=>{if(safe()&&typeof v==="string"&&v){captured.push(v);if(validate(v))signal();}};
   const patch=(obj,key,replacement)=>{
     if(!obj||typeof obj[key]!=="function")return;
     const old=Object.getOwnPropertyDescriptor(obj,key);
     try{Object.defineProperty(obj,key,{configurable:true,writable:true,value:replacement});restore.push(()=>{if(old)Object.defineProperty(obj,key,old);else delete obj[key];});}catch{}
   };
   const cancel=()=>{if(document.visibilityState==="visible"||!stillSame()){cancelled=true;signal();}};
   const activeBefore=document.activeElement,selectionBefore=document.getSelection?.()?.toString()||"";
   const selectionValue=()=>{
     const active=document.activeElement,sel=document.getSelection?.();
     if(active&&typeof active.value==="string"&&Number.isInteger(active.selectionStart)&&Number.isInteger(active.selectionEnd)&&active.selectionEnd>active.selectionStart&&(active!==activeBefore||sel?.toString()!==selectionBefore))return active.value.slice(active.selectionStart,active.selectionEnd);
     const value=sel?.toString()||"";
     return value!==selectionBefore?value:"";
   };
   let timer;
   try{
     let clipboard;try{clipboard=typeof navigator==="undefined"?null:navigator.clipboard;}catch{}
     patch(clipboard,"writeText",v=>{capture(v);return Promise.resolve();});
     patch(clipboard,"write",async items=>{
       try{for(const item of items||[])if(item.types?.includes("text/plain")){const blob=await item.getType("text/plain");capture(await blob.text());}}catch{}
     });
     const nativeExec=document.execCommand;
     patch(document,"execCommand",function(command,...args){
       if(String(command).toLowerCase()!=="copy")return nativeExec.apply(document,[command,...args]);
       if(safe()){
         let eventText="";
         // Some copy libraries populate a ClipboardEvent rather than using selection text.
         try{
           if(typeof ClipboardEvent==="function"&&typeof DataTransfer==="function"){
             const data=new DataTransfer(),event=new ClipboardEvent("copy",{clipboardData:data,bubbles:true,cancelable:true});
             (document.activeElement||document).dispatchEvent(event);eventText=data.getData("text/plain")||data.getData("text");
           }
         }catch{}
         capture(eventText||selectionValue());
       }
       return true;
     });
     if(!restore.length)return {value:"",reason:"原站複製方式目前無法讀取"};
     document.addEventListener?.("visibilitychange",cancel);
     copying=true;
     if(typeof control.click==="function")control.click();
     else if(typeof MouseEvent==="function")control.dispatchEvent(new MouseEvent("click",{bubbles:true,cancelable:true,view:window}));
     // First try synchronous copy, then give async clipboard libraries a bounded
     // moment to return the requested value. Never retain hooks on a foreground page.
     if(!captured.some(validate))await Promise.race([signalPromise,new Promise(resolve=>{timer=setTimeout(resolve,1800)})]);
     await Promise.resolve();
   }catch{return {value:"",reason:"原站複製操作未完成"};}
   finally{copying=false;clearTimeout(timer);document.removeEventListener?.("visibilitychange",cancel);for(const undo of restore.reverse())try{undo()}catch{}}
   if(cancelled||!stillSame())return {value:"",reason:"主機或原站分頁已變更"};
   const unique=[...new Set(captured.map(validate).filter(Boolean))];
   // Don't accept a password-like value from an unrelated or ambiguous payload.
   const valid=unique.length===1&&captured.every(v=>masked(v)||validate(v)===unique[0]);
   return valid?{value:unique[0],method:located.method}:{value:"",reason:captured.length?"原站複製內容無法確認":"原站複製圖示未回傳內容"};
 }
 const navigationAt=typeof performance!=="undefined"&&Number.isFinite(performance.timeOrigin)?performance.timeOrigin:null;
 if(action==="pageStamp")return {navigationAt,ready:document.readyState||"",visibility:document.visibilityState||""};
 const out={kind:list?"instances":"rental",rows:[],stocks:[],balance:null,headers:[],warnings:[],navigationAt,observedAt:Date.now()};
 const pageLoading=()=>[...document.querySelectorAll('.el-loading-mask,.ant-spin-spinning,.arco-spin-loading,[aria-busy="true"]')].some(visible);
 out.loading=pageLoading();
 // Read the visible cash-balance label and amount, including split label/value layouts.
 const balanceLabel="(?:(?:我的|可用|当前|當前|账户|帐户|帳戶|帳戶現金|账户现金|可用现金|可用現金|现金|現金)[余餘][额額]|[余餘][额額])";
 const money="(?:[¥￥]\\s*)?(-?(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d{1,3})?)\\s*(?:元|CNY|RMB)?";
 const full=new RegExp("^"+balanceLabel+"\\s*(?:[（(]\\s*(?:元|人民币|人民幣)[）)])?\\s*[:：]?\\s*"+money+"(?:\\s*(?:充值|儲值|查看明细|查看明細))?$","i");
 const labelOnly=new RegExp("^"+balanceLabel+"\\s*(?:[（(]\\s*元[）)])?\\s*[:：]?$","i");
 const moneyOnly=new RegExp("^"+money+"$","i");
 const amounts=new Set();
 const footerBalance=/(?:账户余额|帳戶餘額|帐户余额)\s*[:：]\s*[¥￥]\s*(-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,3})?)(?![\d.,])/g;
 const addFooter=t=>{for(const m of t.matchAll(footerBalance)){const n=Number(m[1].replace(/,/g,""));if(Number.isFinite(n))amounts.add(n)}};
 const explicit=t=>{const m=t.match(full);if(m){const n=Number(m[1].replace(/,/g,""));if(Number.isFinite(n))amounts.add(n)}};
 for(const e of document.querySelectorAll("span,div,label,p,strong,b,dt,dd,a,button,li,td,th,h1,h2,h3")){
   if(!visible(e))continue;
   const t=text(e);if(t.length>180)continue;explicit(t);if(create)addFooter(t);
   if(!labelOnly.test(t))continue;
   const next=e.nextElementSibling;
   if(next&&visible(next)){const v=text(next),m=v.match(moneyOnly);if(m&&(/[¥￥元]|CNY|RMB/i.test(v)||!/^余额|^餘額/.test(t))){const n=Number(m[1].replace(/,/g,""));if(Number.isFinite(n))amounts.add(n)}}
   if(e.parentElement&&visible(e.parentElement))explicit(text(e.parentElement));
 }
 // Conflicting labels are not guessed, and missing balance is never converted to zero.
 if(amounts.size===1)out.balance=[...amounts][0];
 out.balanceReason=amounts.size>1?"找到不同餘額，請只保留目前帳戶的餘額頁":"原站此頁沒有可辨識的餘額";
 if(action==="balance")return {balance:out.balance,reason:out.balanceReason};
 const matched=[],seen=new Set(),duplicateIds=new Set();
 const stateKind=t=>{
   // AutoDL combines power state and GPU availability in the very same cell.
   const v=clean(t).replace(/[（(]\s*(GPU[^）)]*)[）)]/g," $1").trim();
   if(/^(运行中|運行中|运行|運行|已开机|已開機|已启动|已啟動)$/.test(v))return "running";
   if(/^(已释放|已釋放)$/.test(v))return "released";
   if(/^(已关机|已關機|关机|關機|已停止|停止|已停机|已停機)(?:\s*GPU\s*(?:充足|足够|足夠|不足|存量未知|存量未确认|存量未確認))?$/.test(v))return "stopped";
   if(/开机中|開機中|关机中|關機中|创建中|創建中|启动中|啟動中|释放中|釋放中|正在[开開关關]机|正在[启啟]动|正在[释釋]放/.test(v))return "pending";
   return "unknown";
 };
 const buttons=tr=>Array.from(tr.querySelectorAll('button,a,[role="button"]')).filter(e=>visible(e)&&typeof e.click==="function");
 const enabled=e=>!e.disabled&&e.getAttribute("aria-disabled")!=="true"&&!e.hasAttribute?.("disabled")&&!e.classList?.contains("is-disabled")&&!e.classList?.contains("ant-btn-disabled")&&!e.classList?.contains("ant-dropdown-menu-item-disabled")&&!e.classList?.contains("arco-dropdown-menu-item-disabled")&&!e.classList?.contains("n-dropdown-option--disabled")&&getComputedStyle(e).pointerEvents!=="none";
 // Rental-region radio controls: exact visible labels, unique control, and explicit selected state.
 const normalizeRegion=v=>String(v||"").trim().replace(/區/g,"区").replace(/重慶/g,"重庆").replace(/內蒙/g,"内蒙").replace(/專/g,"专").replace(/摩爾線程/g,"摩尔线程");
 const knownRegions=["西北B区","北京B区","重庆A区","内蒙B区","北京A区","佛山区","V100专区","A800专区","摩尔线程专区"];
 const regionControls=()=>{const candidates=[...document.querySelectorAll('label,button,[role="radio"],[role="button"]')].filter(e=>visible(e)&&knownRegions.includes(normalizeRegion(text(e)))&&typeof e.click==="function");
   return candidates.filter(e=>!candidates.some(other=>other!==e&&other.contains?.(e)&&text(other)===text(e)));
 };
 const selected=e=>e.checked===true||e.getAttribute?.("aria-checked")==="true"||e.getAttribute?.("aria-pressed")==="true"||e.getAttribute?.("aria-selected")==="true"||e.getAttribute?.("data-state")==="checked"||["is-active","is-checked","ant-radio-button-wrapper-checked","ant-radio-wrapper-checked","ant-radio-checked","el-radio-button--active","arco-radio-checked","n-radio--checked","selected","active"].some(c=>e.classList?.contains(c))||[...e.querySelectorAll?.('input[type="radio"],[role="radio"]')||[]].some(i=>i.checked===true||i.getAttribute?.("aria-checked")==="true");
 const modelNorm=v=>clean(v).toUpperCase(),machineNorm=v=>clean(v).replace(/機/g,"机").toUpperCase();
 const sameRental=(r,a)=>machineNorm(r.machine)===machineNorm(a.machine)&&modelNorm(r.model)===modelNorm(a.model)&&(!r.region||normalizeRegion(r.region)===normalizeRegion(a.region));
 const modelLabel=t=>clean(t).match(/^([a-z][a-z0-9 ._-]{1,48})\s*[（(]\s*(\d+)\s*\/\s*(\d+)\s*[）)]$/i);
 const checkboxState=e=>{
   const inputs=[...e.querySelectorAll?.('input[type="checkbox"],[role="checkbox"]')||[]];
   for(const x of [e,...inputs]){if(typeof x.checked==="boolean")return x.checked;const a=x.getAttribute?.("aria-checked");if(a==="true"||a==="false")return a==="true";}
   const cls=e.classList;if(cls&&["is-checked","ant-checkbox-wrapper-checked","ant-checkbox-checked","arco-checkbox-checked","n-checkbox--checked"].some(k=>cls.contains(k)))return true;
   if(cls&&["el-checkbox","ant-checkbox-wrapper","arco-checkbox","n-checkbox"].some(k=>cls.contains(k)))return false;
   return null;
 };
 function rentalModels(){
   const elements=[...document.querySelectorAll('label,[role="checkbox"],.el-checkbox,.ant-checkbox-wrapper,.arco-checkbox,.n-checkbox,.el-checkbox__label')].filter(visible);
   const raw=[...new Set(elements.map(e=>{
     const p=e.closest?.('label,[role="checkbox"],.el-checkbox,.ant-checkbox-wrapper,.arco-checkbox,.n-checkbox');return p&&visible(p)?p:e;
   }))].filter(e=>typeof e.click==="function"&&(modelLabel(text(e))||/^(全部|全選|全选)$/.test(text(e))));
   const controls=raw.filter(e=>!raw.some(o=>o!==e&&o.contains?.(e)&&text(o)===text(e)));
   return controls.map(e=>{const m=modelLabel(text(e));return {e,model:m?m[1].trim():null,selected:checkboxState(e)};});
 }
 const exactControl=(nodes)=>[...new Set(nodes)].filter(e=>!nodes.some(o=>o!==e&&o.contains?.(e)&&text(o)===text(e)));
 if(create){
   const controls=regionControls(),active=controls.filter(selected);
   out.region=active.length===1?normalizeRegion(text(active[0])):null;
   out.regions=[...new Set(controls.map(e=>normalizeRegion(text(e))))];
   const billing=[...document.querySelectorAll('label,button,[role="radio"],[role="button"]')].filter(e=>visible(e)&&/^(按量计费|按量計費|包日|包周|包週|包月)$/.test(text(e))&&selected(e));out.billing=billing.length===1?text(billing[0]):null;
   out.loading=pageLoading();
   if(action==="rentalModel"){
     if(!arg?.model||out.region!==normalizeRegion(arg.region)||out.loading)return {state:"loading",reason:"原站地區尚在載入"};
     if([...document.querySelectorAll('[role="dialog"],[role="alertdialog"],.el-message-box,.ant-modal,.el-dialog')].some(visible))return {state:"manual",reason:"原站有對話視窗"};
     const controls=rentalModels(),models=controls.filter(x=>x.model),target=models.filter(x=>modelNorm(x.model)===modelNorm(arg.model));
     // Exact checkbox and checked state are required; never click an approximate model or an unrelated control.
     if(target.length!==1||target[0].selected===null||!enabled(target[0].e))return {state:"manual",reason:"未能辨識指定顯卡的原站篩選"};
     const chosen=target[0],others=models.filter(x=>x!==chosen&&x.selected===true);
     if(models.some(x=>x.selected===null))return {state:"manual",reason:"未能確認原站顯卡勾選狀態"};
     if(chosen.selected&&!others.length)return {state:"ready"};
     const all=controls.filter(x=>!x.model&&x.selected===true);
     if(others.length&&all.length===1&&enabled(all[0].e)&&models.every(x=>x.selected===true)){
       all[0].e.click();return {state:"changed"};
     }
     if(!chosen.selected){chosen.e.click();return {state:"changed"};}
     if(others.length&&enabled(others[0].e)){others[0].e.click();return {state:"changed"};}
     return {state:"manual",reason:"原站其他型號無法取消勾選"};
   }
   if(action==="switchRegion"){
     if(!knownRegions.includes(arg?.region))return {error:"不支援此地區。"};
     const target=controls.filter(e=>normalizeRegion(text(e))===arg.region);
     if(target.length!==1||!enabled(target[0]))return {error:"原站地區按鈕無法唯一辨識，未切換："+arg.region};
     if(out.region===arg.region)return {ok:true,changed:false};
     if(!out.region||out.loading)return {error:"無法確認原站目前地區或正在載入，未切換。"};
     if([...document.querySelectorAll('[role="dialog"],[role="alertdialog"],.el-message-box,.ant-modal,.el-dialog')].some(visible))return {error:"原站有對話視窗，未切換。"};
     target[0].click();return {ok:true,changed:true};
   }
 }

 const actionPatterns={
   on:/^(有卡开机|有卡開機|正常开机|正常開機|开机|開機)$/,off:/^(关机|關機)$/,release:/^(释放|釋放|释放实例|釋放實例)$/,more:/^(更多|更多操作|\.\.\.|…|⋯)$/,
   cpu:/^(无卡模式开机|無卡模式開機|无卡开机|無卡開機)$/,
   rename:/^(设置名称|设置名字|設置名稱|設定名稱|修改名称|修改名稱)$/,
   schedule:/^(设置定时关机|設置定時關機|設定定時關機)$/,
   detail:/^(查看详情|查看詳情|查看GPU|查看显卡|查看顯卡|GPU空闲情况|GPU空閒情況)$/,
   imageChange:/^(更换镜像|更換鏡像)$/,imageSave:/^(保存镜像|保存鏡像)$/,
   resize:/^(升降配置|升级配置|升級配置|升降配置)$/,
   diskGrow:/^(扩容数据盘|擴容資料碟|擴容數據盤|扩容数据盘)$/,
   diskShrink:/^(缩容数据盘|縮容資料碟|縮容數據盤)$/,
   billing:/^(转包年包月|轉包年包月)$/,
   clone:/^(克隆实例|克隆實例|複製實例)(?:\s*新)?$/,
   copyData:/^(跨实例拷贝数据|跨實例拷貝數據|跨實例複製資料)$/,
   sshPassword:/^(修改SSH密码|修改SSH密碼)$/,
   reset:/^(重置系统|重置系統|重設系統)$/
 };
 const advanced=new Set(["cpu","rename","schedule","imageChange","imageSave","resize","diskGrow","diskShrink","billing","clone","copyData","sshPassword","reset"]);
 const actionPattern=mode=>Object.hasOwn(actionPatterns,mode)?actionPatterns[mode]:null;
 const hostControls=(scope,mode)=>{
   const rx=actionPattern(mode);if(!rx)return [];const label=e=>[text(e),e.getAttribute?.("aria-label"),e.getAttribute?.("title")].map(clean).filter(Boolean);
   const base=[...buttons(scope),...scope.querySelectorAll('[role="menuitem"],.el-dropdown-menu__item,.ant-dropdown-menu-item,span[title],span[aria-label],span.el-dropdown-link,span[role="link"],[aria-haspopup="menu"],.el-popover a,.el-popover button,.arco-dropdown-menu-item,.n-dropdown-option,.ant-popover a,.ant-popover button')];
   const found=[...new Set(base)].filter(e=>visible(e)&&typeof e.click==="function"&&label(e).some(x=>rx.test(x)||mode==="sshPassword"&&rx.test(x.replace(/\s+/g,""))));
   return found.filter(e=>!found.some(o=>e!==o&&o.contains?.(e)));
 };
 const powerMatches=(tr,mode)=>hostControls(tr,mode);
 const menuControls=tr=>hostControls(tr,"more");
 const menuScopes=()=>{
   const list=[...document.querySelectorAll('[role="menu"],.el-dropdown-menu,.ant-dropdown-menu,.arco-dropdown-menu,.n-dropdown-menu,.el-popover,.ant-popover,.arco-popover,.el-popper,[role="tooltip"]')].filter(visible);
   // Avoid counting nested menu containers twice; require a known item for generic popovers.
   return list.filter(e=>(!e.matches?.('.el-popover,.ant-popover,.arco-popover,.el-popper,[role="tooltip"]')||["on","off","cpu","release","imageChange","resize","reset"].some(k=>hostControls(e,k).length))&&!list.some(o=>o!==e&&e.contains?.(o)&&["on","off","cpu","release","imageChange","resize","reset"].some(k=>hostControls(o,k).length)));
 };
 // Each action is scoped to one confirmed dashboard request and one original document.
 // The dashboard polls the original page (no background page timers, no repeat dispatch).
 const compact=t=>clean(t).replace(/\s+/g,"").replace(/[關機釋實確認啟閉開閉續刪無這臺當與個選擇]/g,c=>({"關":"关","機":"机","釋":"释","實":"实","確":"确","認":"认","啟":"启","閉":"闭","開":"开","續":"续","刪":"删","無":"无","這":"这","臺":"台","當":"当","與":"与","個":"个","選":"选","擇":"择"}[c]||c));
 const dialogSelector='[role="dialog"],[role="alertdialog"],[aria-modal="true"],.el-message-box,.el-message-box__wrapper,.ant-modal,.ant-modal-content,.el-dialog,.arco-modal,.n-dialog,.el-popconfirm,.ant-popconfirm,.arco-popconfirm,.ant-modal-confirm,.semi-modal,.t-dialog,.v-dialog,.layui-layer,.modal.show,.modal.in';
 const dialogControlSelector='button,a,[role="button"],input[type="button"],input[type="submit"],.el-button,.ant-btn,.arco-btn,.n-button,.btn,.layui-layer-btn a';
 const confirmControls=d=>{
   const all=[...new Set([...buttons(d),...d.querySelectorAll(dialogControlSelector),...d.querySelectorAll('input[type="button"],input[type="submit"]')])].filter(e=>visible(e)&&typeof e.click==="function");
   // A styled wrapper and its nested native button are a single control.
   return all.filter(e=>!all.some(o=>o!==e&&e.contains?.(o)&&controlLabel(e)===controlLabel(o)));
 };
 const controlLabel=e=>compact(text(e)||e.value||e.getAttribute?.("aria-label")||e.getAttribute?.("title"));
 const dialogTitle=d=>[...d.querySelectorAll('.el-message-box__title,.el-dialog__title,.ant-modal-title,.ant-modal-confirm-title,.arco-modal-title,.n-dialog__title,.semi-modal-title,.t-dialog__header,.layui-layer-title,.modal-title,[role="heading"],h1,h2,h3')].filter(visible).map(text).join(" ")||clean(d.getAttribute?.("aria-label"));
 const yesOff=/^(?:确定|确认|是|继续|关机|确认关机|确定关机|立即关机|确认并关机|确定并关机|确认关闭实例)$/;
 const noOff=/^(?:取消|否|返回|暂不关机|不关机)$/;
 // Warnings about what happens AFTER shutdown are not separate requests to release or restart.
 const shutdownQuestion=t=>{
   const v=compact(t);
   if(/^(?:关机(?:确认|提示|提醒|警告)?|(?:确认|确定|是否)(?:要)?关机)[?？。!！]?$/.test(v))return true;
   const verb="(?:关机|关闭(?:该|此|当前|这台|此台)?(?:实例|主机)|停止(?:该|此|当前|这台)?(?:实例|主机))";
   return new RegExp("(?:确认|确定|是否|要不要|是否要|是否需要)[^，。！？!?；;]{0,60}"+verb+"(?:吗|么|[？?]|[。！!]|$|取消|确认|确定)").test(v)
       ||new RegExp("(?:要|进行|执行|立即)"+verb+"(?:吗|么|[？?])").test(v)
       ||new RegExp(verb+"(?:吗|么|[？?])").test(v);
 };
 const popupDescription=d=>{
   let body=compact(text(d));
   for(const b of confirmControls(d)){const label=controlLabel(b);if(label)body=body.replace(label,"");}
   return body||compact(dialogTitle(d));
 };
 const powerDialogs=()=>{
   const popupSelector='.el-popover,.el-popper,.ant-popover,.arco-popover,[role="tooltip"]';
   const popups=[...document.querySelectorAll(popupSelector)].filter(e=>{
     const controls=confirmControls(e);
     return !!e.querySelectorAll?.('.el-popconfirm__action,.ant-popconfirm-buttons,.arco-popconfirm-content').length||controls.some(b=>yesOff.test(controlLabel(b))||/^(?:确认释放|确认开机)$/.test(controlLabel(b)))&&controls.some(b=>noOff.test(controlLabel(b)));
   });
   const all=[...new Set([...document.querySelectorAll(dialogSelector),...popups])].filter(e=>visible(e)&&e.getAttribute?.("aria-hidden")!=="true"&&e.getAttribute?.("data-state")!=="closed");
   // If the site renders a confirmation using an unlabelled, custom overlay,
   // identify ONLY an explicit shutdown question with one affirmative and one cancel.
   if(!all.length){
     for(const b of document.querySelectorAll(dialogControlSelector)){
       if(!visible(b)||!yesOff.test(controlLabel(b)))continue;
       let d=b.parentElement;
       for(let depth=0;d&&depth<6;depth++,d=d.parentElement){
         if(d===document.body||d===document.documentElement||d.matches?.("main,table,tbody,tr,nav,header,form")||d.querySelector?.("table"))break;
         const controls=confirmControls(d);
         if(controls.length>5)break;
         if(controls.filter(x=>yesOff.test(controlLabel(x))).length===1&&controls.filter(x=>noOff.test(controlLabel(x))).length===1&&shutdownQuestion(text(d))){if(!all.includes(d))all.push(d);break;}
       }
     }
   }
   // Exclude nested footer-only wrappers: keep the smallest complete prompt
   // having both the descriptive content and the actual confirmation button.
   const complete=d=>popupDescription(d).length>=3&&confirmControls(d).some(b=>/^(确定|确认|是|继续|同意|(?:确认|确定|继续)?(?:开机|关机|释放(?:实例)?))$/.test(controlLabel(b))||yesOff.test(controlLabel(b)));
   return all.filter(e=>!all.some(o=>o!==e&&e.contains?.(o)&&complete(o))&&
     !(!complete(e)&&all.some(o=>o!==e&&o.contains?.(e)&&complete(o))));
 };
 const operationLabels={on:"開機",off:"關機",release:"釋放實例"};
 const terms={on:"(?:有卡|正常|GPU)?开机|启动(?:该|此|这台)?(?:实例|主机)",off:"关机|关闭(?:该|此|当前|这台)?(?:实例|主机)|停止(?:该|此|当前|这台)?(?:实例|主机)",release:"释放(?:该|此|这台|当前)?(?:实例|主机)|释放(?!GPU|显卡|资源)"};
 const intent=(value,mode,heading=false)=>{
   const t=compact(value),word=terms[mode];
   // Action heading, explicit question, or a release warning with an explicit question.
   return new RegExp("^(?:(?:确认|确定|再次确认|二次确认|最终确认|最后确认|是否|即将|请确认|操作确认)[:：]?)?(?:"+word+")(?:确认|提示|提醒|操作|警告|吗|[？?！!。:：])?$","i").test(t)
      ||new RegExp("(?:确认|确定|是否|即将|请确认|再次确认|最后确认|最终确认|您确定|您确认)[^。！？!?]{0,48}(?:"+word+")","i").test(t)
      ||new RegExp("(?:"+word+")(?:(?:该|此|这台|当前)?(?:实例|主机))?[^。！？!?]{0,40}(?:吗[？?]?|[？?])","i").test(t)
      ||(!heading&&mode==="release"&&/释放(?:该|此|这台|当前)?(?:实例|主机)|实例释放后/.test(t)&&/(?:数据|磁盘).{0,40}(?:无法恢复|不可恢复|永久|清空|删除)/.test(t)&&/(?:是否继续|确定继续|确认继续|确认释放|确定释放)/.test(t));
 };
 const foreignIntent=(t,mode,heading=false)=>Object.keys(terms).some(k=>k!==mode&&intent(t,k,heading));
 const otherAction=t=>/重启|重置系统|更换镜像|保存镜像|删除实例|定时关机|无卡(?:模式)?开机|变更配置|包年包月|转为包/.test(compact(t));
 const idsMatch=(t,id)=>!(String(t).match(/\b[a-z0-9]{6,}-[a-z0-9]{5,}\b/gi)||[]).some(x=>x.toLowerCase()!==id.toLowerCase());
 const noticeNodes=()=>[...document.querySelectorAll('[role="alert"],[role="status"],.el-message,.el-notification,.ant-message-notice,.ant-notification-notice,.arco-message,.n-message,.n-notification')].filter(visible);
 const operationKey="__ntmHostOperation1621";
 function stopShutdownObserver(op){
   op?.observer?.disconnect?.();if(op?.observerTimer!=null&&typeof clearTimeout==="function")clearTimeout(op.observerTimer);
   if(op?.humanListener)document.removeEventListener?.("pointerdown",op.humanListener,true);
   if(op){op.observer=null;op.observerTimer=null;op.humanListener=null;}
 }
 function watchShutdown(op,arg){
   if(op.mode!=="off"||typeof MutationObserver!=="function"||!document.body)return;
   const watchUntil=Math.min(op.expiresAt,Date.now()+20000);
   const inspect=()=>{
     if(globalThis[operationKey]!==op||location.pathname.replace(/\/$/,"")!=="/console/instance/list"||Date.now()>=watchUntil||op.blocked||op.userIntervened||op.clicks.length){stopShutdownObserver(op);return;}
     try{
       // The exact operation object lives in this same original document. This
       // detects the next DOM mutation directly, independent of background tab timers.
       const step=confirmHostAction({id:op.id,mode:"off",operationId:op.token},null);
       if(step.confirmCount||step.confirmation==="manual"||step.confirmation==="rejected")stopShutdownObserver(op);
     }catch{stopShutdownObserver(op);}
   };
   op.humanListener=e=>{if(e.isTrusted){op.userIntervened=true;stopShutdownObserver(op);}};
   document.addEventListener?.("pointerdown",op.humanListener,true);
   op.observer=new MutationObserver(inspect);
   op.observer.observe(document.body,{subtree:true,childList:true,attributes:true,characterData:true});
   op.observerTimer=setTimeout(()=>stopShutdownObserver(op),Math.max(0,watchUntil-Date.now()));
   op.inspectShutdown=inspect;
 }
 function beginHostAction(control,r,mode,arg){
   if(powerDialogs().length)return {manual:true,reason:"原站已有待確認視窗"};
   if(arg?.operationId){
     if(!Number.isFinite(arg.expiresAt)||Date.now()>=arg.expiresAt)return {manual:true,reason:"本次操作已逾時，尚未送出"};
     const prior=globalThis[operationKey];
     if(prior&&prior.token===arg.operationId)return {manual:true,reason:"本次要求已送出，未重複點擊"};
     if(prior)stopShutdownObserver(prior);
     const op=globalThis[operationKey]={token:arg.operationId,id:r.id,mode,name:r.name,expiresAt:arg.expiresAt,clicks:[],notices:new Map(noticeNodes().map(e=>[e,text(e)])),outcome:null,blocked:false,userIntervened:false};
     watchShutdown(op,arg);
   }
   try{control.click();}catch(e){const op=globalThis[operationKey];if(op&&op.token===arg?.operationId){op.blocked=true;stopShutdownObserver(op);}throw e;}
   // Handle a synchronously rendered confirmation without waiting a round trip.
   const active=globalThis[operationKey];if(active&&active.token===arg?.operationId&&active.mode==="off")active.inspectShutdown?.();
   return {clicked:true,mode};
 }
 function confirmHostAction(arg,data){
   const op=globalThis[operationKey],ret=(confirmation,reason="",extra={})=>({confirmation,reason,confirmCount:op?.clicks.length||0,data,...extra});
   if(!list||!op||!arg?.operationId||arg.operationId!==op.token||arg.id!==op.id||arg.mode!==op.mode)return ret("manual","原站頁面或本次操作已變更，未再按任何按鈕",{dialogOpen:powerDialogs().length>0});
   const dialogs=powerDialogs();
   if(arg.disarm){op.blocked=true;stopShutdownObserver(op);return ret("manual","最新主機狀態已核對，停止舊操作確認",{dialogOpen:dialogs.length>0,outcome:op.outcome});}
   // Observe only NEW, action-specific toasts. An old success cannot confirm this operation.
   for(const e of noticeNodes()){
     const t=text(e);if(op.notices.get(e)===t||!idsMatch(t,op.id))continue;
     const v=compact(t);
     if(new RegExp("^(?:(?:成功|提示)[:：]?)?(?:(?:实例|主机))?(?:"+terms[op.mode]+")(?:操作)?成功[。！!]?$","i").test(v)){op.outcome="success";break;}
     if(new RegExp("(?:"+terms[op.mode]+")(?:操作)?(?:失败|失敗)|(?:GPU|显卡)(?:不足|不够|已被占用)|余额不足|操作失败","i").test(v)){op.outcome="rejected";break;}
   }
   if(op.outcome==="rejected"){op.blocked=true;return ret("rejected","原站回報操作失敗，未再送出",{dialogOpen:dialogs.length>0,outcome:op.outcome});}
   if(arg.resume===true&&Number.isFinite(arg.resumeUntil)&&arg.resumeUntil>Date.now()&&arg.resumeUntil<=Date.now()+60000){
     op.expiresAt=arg.resumeUntil;op.blocked=false;op.userIntervened=false;
   }
   if(!dialogs.length)return ret(op.clicks.length?"confirmed":"waiting","",{dialogOpen:false,outcome:op.outcome});
   if(arg.observeOnly)return ret("manual","原站確認視窗尚未結束",{dialogOpen:true,outcome:op.outcome});
   // Re-arm only this very same operation and document, following the user's explicit recovery request.
   // Keep click history and never re-dispatch a power/release action.
   if(op.blocked||op.userIntervened||Date.now()>=op.expiresAt)return ret("manual","自動確認已停止，可按「繼續處理」重新核對本次視窗",{dialogOpen:true,outcome:op.outcome});
   // A second distinct popup may appear while the first is closing; only the new one is eligible.
   const candidates=dialogs.filter(d=>!op.clicks.some(c=>c.dialog===d&&c.signature===compact(dialogTitle(d)+" "+text(d))));
   if(!candidates.length)return ret("waiting","原站確認視窗正在關閉或送出",{dialogOpen:true,outcome:op.outcome});
   if(candidates.length!==1){op.blocked=true;return ret("manual","原站同時出現多個確認視窗",{dialogOpen:true});}
   const d=candidates[0],head=dialogTitle(d),body=text(d),signature=compact(head+" "+body);
   const exactHeading=intent(head,op.mode,true)||op.mode==="off"&&shutdownQuestion(head);
   const ordinaryOff=op.mode==="off"&&(exactHeading||shutdownQuestion(body));
   const unexpectedOff=op.mode==="off"&&(/强制关机|强行关机|定时关机|重启|释放实例|重置系统/.test(compact(head))||/(?:是否|确认|确定|要不要)[^，,。！？!?；;]{0,24}(?:释放(?:该|此|当前)?实例|重启|重置系统|强制关机|定时关机)/.test(compact(body)));
   if(!idsMatch(head+" "+body,op.id)||foreignIntent(head,op.mode,true)||unexpectedOff||(!ordinaryOff&&(otherAction(head)||!exactHeading&&(foreignIntent(body,op.mode)||otherAction(body))))||op.mode==="on"&&/无卡(?:模式)?开机|转为包|包年包月/.test(compact(body))){op.blocked=true;return ret("manual","確認視窗的主機或操作與本次要求不符",{dialogOpen:true});}
   if(!exactHeading&&!ordinaryOff&&!intent(body,op.mode)){
     return ret("waiting","未辨識到與本次操作相符的確認文字",{dialogOpen:true});
   }
   // Required input, option selection or acknowledgement must be handled by the user.
   const forms=[...d.querySelectorAll('input:not([type="hidden"]):not([type="button"]):not([type="submit"]),textarea,select,[role="checkbox"],[role="radio"],[role="combobox"]')].filter(x=>visible(x)||visible(x.closest?.("label,.el-checkbox,.ant-checkbox-wrapper,.arco-checkbox,.n-checkbox")||x));
   if(forms.some(x=>!(x.type==="checkbox"||x.getAttribute?.("role")==="checkbox")||checkboxState(x)!==true)){op.blocked=true;return ret("manual","原站要求輸入文字、勾選或選擇開機模式，請親自確認",{dialogOpen:true});}
   const affirmative=new RegExp("^(?:确定|确认|是|继续|同意|(?:确认|确定|继续|仍要|立即|我确认)(?:并|要)?(?:"+terms[op.mode]+")|(?:"+terms[op.mode]+"))$","i");
   const controls=confirmControls(d).filter(e=>affirmative.test(controlLabel(e))||ordinaryOff&&yesOff.test(controlLabel(e)));
   if(controls.length!==1){if(controls.length>1){op.blocked=true;return ret("manual","原站有多個可能的確認按鈕",{dialogOpen:true});}return ret("waiting","等待原站確認按鈕載入",{dialogOpen:true});}
   const b=controls[0];
   if(!enabled(b))return ret("waiting","原站確認按鈕尚未啟用",{dialogOpen:true});
   const same=op.clicks.find(c=>c.control===b||c.signature===signature||c.dialog===d);
   const explicitSecond=/再次确认|二次确认|最后确认|最终确认|再次确定/.test(signature);
   if(same&&(!explicitSecond||same.signature===signature)||op.clicks.length>=2){op.blocked=true;return ret("manual","原站仍停在已確認的視窗或需要更多確認，未重複點擊",{dialogOpen:true});}
   // Track before clicking; even a throwing or slow click is never repeated.
   op.clicks.push({dialog:d,control:b,signature});
   stopShutdownObserver(op);b.click();return ret("confirmed","已確認原站"+operationLabels[op.mode]+"視窗",{dialogOpen:true,outcome:op.outcome});
 }
 async function fromHostMenu(scope,tr,r,mode,stateCell,identityCell,arg){
   const more=menuControls(scope);
   if(more.length!==1||!enabled(more[0]))return {manual:true,reason:"原站沒有可辨識的更多選單"};
   const trigger=more[0],before=menuScopes(),linked=()=>{
     const ids=[trigger.getAttribute?.("aria-controls"),trigger.getAttribute?.("aria-owns")].filter(Boolean);
     return menuScopes().filter(m=>scope.contains?.(m)||ids.includes(m.id)||trigger.id&&m.getAttribute?.("aria-labelledby")===trigger.id);
   };
   let scopes=linked();
   if(!scopes.length){
     if(before.length)return {manual:true,reason:"原站已有其他選單開啟"};
     trigger.click();
     for(let i=0;i<12;i++){scopes=linked();if(scopes.length)break;const now=menuScopes().filter(m=>!before.includes(m));if(now.length===1){scopes=now;break;}if(now.length>1)break;if(i===2&&typeof MouseEvent==="function"&&trigger.dispatchEvent){trigger.dispatchEvent(new MouseEvent("mouseover",{bubbles:true}));trigger.dispatchEvent(new MouseEvent("mouseenter",{bubbles:false}));}await new Promise(resolve=>setTimeout(resolve,200));}
   }
   // Only an associated or uniquely newly opened menu can be used; do not click another row.
   if(scopes.length!==1||tr.isConnected===false||stateCell&&stateKind(text(stateCell))!==r.power.kind||identityCell&&r.id&&!(tr.getAttribute("data-row-key")===r.id||text(identityCell).split(/\s+/).includes(r.id)))return {manual:true,reason:"沒有確認這台主機的操作選單"};
   if(mode==="on"&&stateCell&&/GPU\s*(?:数量|數量)?不足/.test(text(stateCell)))return {manual:true,reason:"目前 GPU 不足"};
   if(powerDialogs().length)return {manual:true,reason:"原站有待確認視窗"};
   const controls=hostControls(scopes[0],mode);
   if(controls.length!==1||!visible(controls[0])||!enabled(controls[0])||[...controls[0].querySelectorAll?.('input[type="radio"]')||[]].some(e=>!enabled(e)))return {manual:true,reason:"原站選單沒有這個可用的操作（可能須先關機）"};
   if(["on","off","release"].includes(mode))return beginHostAction(controls[0],r,mode,arg);
   controls[0].click();return {clicked:true,mode};
 }
 const getPower=(tr,r,freeText="")=>{
   const kind=stateKind(r.state),required=Number(r.gpu.match(/(?:[*×x]\s*)?(\d+)\s*卡/i)?.[1]||0);
   const t=[text(tr),...buttons(tr).map(e=>[e.getAttribute("title"),e.getAttribute("aria-label")].filter(Boolean).join(" "))].join(" "),m=t.match(/(?:(?:空闲|空閒|可用)\s*(?:GPU|显卡|顯卡)|GPU\s*(?:空闲|空閒|可用))(?:数量|數量|卡数|卡數)?\s*[:：]?\s*(\d+)(?:\s*\/\s*\d+)?/i);
   const n=freeText?stock(freeText):m?Number(m[1]):null;
   const insufficient=/GPU\s*(?:数量|數量)?不足|空闲(?:GPU|显卡)不足|空閒(?:GPU|顯卡)不足|(?:显卡|顯卡)不足|不可有卡开机|不可有卡開機/.test(t);
   const explicit=/GPU\s*(?:充足|足够|足夠)|(?:显卡|顯卡)(?:充足|足够|足夠)|(?:可|能够|能夠)有卡[开開]机/.test(t);
   const available=kind!=="stopped"?"unknown":insufficient||(n!==null&&required>0&&n<required)?"insufficient":explicit||(n!==null&&required>0&&n>=required)?"available":"unknown";
   const mode=kind==="running"?"off":kind==="stopped"?"on":"",matches=mode?powerMatches(tr,mode):[],menu=menuControls(tr),release=kind==="stopped"?hostControls(tr,"release"):[];
   const menuOK=menu.length===1&&enabled(menu[0]),direct=matches.length===1&&enabled(matches[0]);
   return {kind,required:required||null,free:n,available,mode,canPower:!!r.id&&(direct||matches.length===0&&menuOK),canRelease:!!r.id&&kind==="stopped"&&(release.length===1&&enabled(release[0])||release.length===0&&menuOK),powerReason:!r.id?"無法確認實例編號":matches.length>1?"原站操作按鈕不唯一":matches.length===1&&!direct?"原站暫時停用按鈕":!direct&&!menuOK?"未辨識到原站操作按鈕":""};
 };
 const nameRx=/^(?:实例ID\/?名称|实例ID\/?名稱|实例名称|实例名|实例|實例名稱|名称|名稱|實例ID\/?名稱)$/i;
 const stateRx=/^(?:状态|狀態|运行状态|運行狀態)$/;
 const gpuRx=/^(?:GPU|显卡|顯卡|GPU型号|显卡型号|顯卡型號|规格详情|規格詳情|算力型号\/显存|算力型號\/顯存)$/i;
 const priceRx=/^(?:价格|单价|计费|费用|價格|單價|租用价格|每小时价格)(?:\([^)]*\))?$/;
 const stockRx=/^(?:空闲|剩余|可用|空閒|剩餘|可用数量|剩余数量|可租数量|可用GPU|空闲GPU|空闲显卡|空闲卡数|可用卡数)(?:\([^)]*\))?$/i;
 const regionRx=/^(?:地区|区域|地區|區域|机房|機房)$/;
 const recognized=h=>list?columns(h,nameRx)>=0&&columns(h,stateRx)>=0:columns(h,gpuRx)>=0&&columns(h,priceRx)>=0&&columns(h,stockRx)>=0;
 const getHeaders=t=>[...t.querySelectorAll("thead th")].map(text);
 const tables=[...document.querySelectorAll("table")].filter(visible);
 // Element/Ant-style tables sometimes split the header and scrolling body into two tables.
 const headerTables=tables.map(t=>({t,h:getHeaders(t)})).filter(x=>recognized(x.h));
 const radioCell=c=>!!c?.querySelectorAll?.('input[type="radio"],[role="radio"],.el-radio,.ant-radio-wrapper,.arco-radio,.n-radio').length;
 const aligned=(h,cells)=>h.length===cells.length?h:!list&&h.length+1===cells.length&&radioCell(cells[0])?["",...h]:[];
 function matchHeaders(t,cells){
   const own=getHeaders(t);if(recognized(own))return aligned(own,cells);
   const nearby=headerTables.filter(x=>aligned(x.h,cells).length&&x.t!==t&&
     ([t.closest?.(".el-table,.ant-table,.arco-table,.n-data-table"),x.t.closest?.(".el-table,.ant-table,.arco-table,.n-data-table")].every(Boolean)&&t.closest(".el-table,.ant-table,.arco-table,.n-data-table")===x.t.closest(".el-table,.ant-table,.arco-table,.n-data-table")
      ||(t.parentElement&&x.t.parentElement&&t.parentElement.parentElement===x.t.parentElement.parentElement)));
   if(nearby.length===1)return aligned(nearby[0].h,cells);
   const compatible=headerTables.filter(x=>aligned(x.h,cells).length);return compatible.length===1?aligned(compatible[0].h,cells):[];
 }
 function readRow(tr,cells,h){
   if(!recognized(h)||cells.length!==h.length||!visible(tr))return;
   const name=columns(h,nameRx),state=columns(h,stateRx),gpu=columns(h,gpuRx),price=columns(h,priceRx),free=columns(h,stockRx),region=columns(h,regionRx);
   if(list){
     const n=lines(cells[name]).filter(x=>!/^设置名称$|^設置名稱$|^設定名稱$/.test(x)),raw=n.join(" "),stateText=value(cells,state);
     if(!raw||!stateText||raw.length>220)return;
     const instanceId=raw.match(/\b[a-z0-9]{6,}-[a-z0-9]{5,}\b/i)?.[0]||"";
     const id=tr.getAttribute("data-row-key")||instanceId||"";
     const siteRegion=n.find(x=>/区\s*\/|區\s*\//.test(x))||value(cells,region);
     const r={name:n.find(x=>x!==siteRegion&&!x.includes(instanceId||"\u0000"))||instanceId||raw,state:stateText,gpu:lines(cells[gpu])[0]||"",region:siteRegion,price:currentPrice(cells[price]),id,
       disk:value(cells,columns(h,/^(本地磁盘|本地磁碟|本機磁碟)$/)),
       health:value(cells,columns(h,/^(健康状态|健康狀態)$/)),
       billing:value(cells,columns(h,/^(付费方式|付費方式)$/)),
       releaseTime:value(cells,columns(h,/^(释放时间\/停机时间|釋放時間\/停機時間)$/)).replace(/设置定时关机|設置定時關機|設定定時關機/g,"").trim()};
     const dedup=id||raw+"|"+stateText;if(seen.has(dedup)){if(id&&!matched.some(x=>x.row.id===id&&x.tr===tr))duplicateIds.add(id);return;}seen.add(dedup);r.power=getPower(tr,r,free>=0&&/GPU|显卡|顯卡/.test(h[free])?value(cells,free):"");matched.push({row:r,tr,stateCell:cells[state],identityCell:cells[name],sshCell:cells[columns(h,/^(SSH登录|SSH登入|SSH登錄|SSH连接|SSH連線)$/i)]});out.rows.push(r);
   }else{
     const model=lines(cells[gpu])[0],p=currentPrice(cells[price]),f=stock(value(cells,free)),machine=columns(h,/^主机ID$|^主機ID$/i);
     const mem=lines(cells[gpu]).slice(1).join(" ").match(/\b(\d+(?:\.\d+)?)\s*(?:GB|GiB)\b/i)||model?.match(/[- ](\d+(?:\.\d+)?)\s*(?:GB|GiB)\b/i);
     const vram=mem?Number(mem[1]):null;
     if(!model||p===null||f===null)return;const machineName=value(cells,machine),k=machineName+"|"+model+"|"+p+"|"+f;if(machineName&&seen.has(k))return;seen.add(k);const specs=h.map((label,i)=>/CPU|内存|內存|记忆体|記憶體|RAM|硬盘|硬碟|驱动|驅動|CUDA|每GPU分配/i.test(label)?label+" "+value(cells,i):"").filter(Boolean).join(" · ");const row={model,price:p,free:f,region:value(cells,region)||out.region||"",machine:machineName,vram,specs};out.rows.push(row);matched.push({row,tr});
   }
 }
 for(const t of tables){
   const h=getHeaders(t);if(h.length)out.headers.push(h.map(x=>x.slice(0,40)).slice(0,25));
   for(const tr of t.querySelectorAll("tbody tr")){const cells=[...tr.querySelectorAll(":scope > td")];readRow(tr,cells,matchHeaders(t,cells))}
 }
 for(const grid of document.querySelectorAll('[role="table"],[role="grid"]')){
   if(!visible(grid))continue;const h=[...grid.querySelectorAll('[role="columnheader"]')].map(text);if(!recognized(h))continue;out.headers.push(h.map(x=>x.slice(0,40)));
   for(const tr of grid.querySelectorAll('[role="row"]'))readRow(tr,[...tr.querySelectorAll('[role="cell"],[role="gridcell"]')],h);
 }
 if(list&&!out.rows.length){
   for(const tr of document.querySelectorAll('tr,[role="row"],.el-table__row,.arco-table-tr,.ant-table-row,.n-data-table-tr')){
     if(!visible(tr))continue;const t=text(tr),instanceId=t.match(/\b[a-z0-9]{6,}-[a-z0-9]{5,}\b/i)?.[0],state=t.match(/运行中|運行中|已关机|已關機|开机中|開機中|关机中|關機中|创建中|創建中/);
     if(!instanceId||!state)continue;if(seen.has(instanceId)){if(!matched.some(x=>x.row.id===instanceId&&x.tr===tr))duplicateIds.add(instanceId);continue;}
     const gpu=t.match(/(?:vGPU[-\w]+|RTX(?: PRO)? [\w-]+(?: Ti)?|GTX [\w-]+(?: Ti)?|A[0-9]+|H[0-9]+|V[0-9]+|CPU)\s*[*×]\s*\d+\s*卡/i)?.[0]||"";
     const region=t.match(/[\u4e00-\u9fffA-Z0-9]+[区區]\s*\/\s*[A-Z0-9]+[机機]/)?.[0]||"";
     const r={name:instanceId,id:instanceId,state:state[0],gpu,region,price:null};seen.add(instanceId);r.power=getPower(tr,r);matched.push({row:r,tr});out.rows.push(r);
   }
 }
 out.empty=!out.loading&&!out.rows.length&&headerTables.length>0&&[...document.querySelectorAll('.el-table__empty-text,.ant-empty-description,.ant-table-placeholder,.arco-table-empty,.n-data-table-empty,td[colspan]')].some(e=>visible(e)&&/^(暂无数据|暫無資料|暂无实例|暫無實例|暂无主机|没有数据|沒有資料|暂无可用主机|暂无可租用主机|No data)$/i.test(text(e)));
 out.layout={tables:tables.length,headerGroups:headerTables.length,ariaTables:document.querySelectorAll('[role="table"],[role="grid"]').length,visibleRows:document.querySelectorAll('tr,[role="row"],.el-table__row,.arco-table-tr,.ant-table-row,.n-data-table-tr').length};
 if(create){
   const unique=new Map();
   for(const label of document.querySelectorAll('label,[role="checkbox"],.el-checkbox__label,.ant-checkbox-wrapper')){
     if(!visible(label))continue;const m=text(label).match(/^([a-z][a-z0-9 ._-]{1,48})\s*[（(]\s*(\d+)\s*\/\s*(\d+)\s*[）)]$/i);
     if(m&&+m[2]<=+m[3])unique.set(m[1].trim(),{model:m[1].trim(),free:+m[2],total:+m[3]});
   }
   out.stocks=[...unique.values()].map(x=>({...x,region:out.region||""}));
 }
 const imageName="FishHawk/auto-novel/Sakura-LNovel:v1.0.0";
 const mirrorKey=t=>clean(t).replace(/\s/g,"").replace(/：/g,":");
 const isSakura=e=>mirrorKey(text(e))===mirrorKey(imageName);
 const selectedImage=()=>{
   const nodes=[...document.querySelectorAll("span,div,label,p")].filter(e=>visible(e)&&isSakura(e));
   return nodes.some(e=>{
     if(e.closest?.('[role="dialog"],.el-dialog,.ant-modal'))return false;
     for(let p=e,i=0;p&&i<4;p=p.parentElement,i++){
       const t=text(p);if(t.length>500)break;
       if((isSakura(p)&&selected(p))||/重新选择|重新選擇|更换镜像|更換鏡像|已选择|已選擇/.test(t))return true;
     }
     return false;
   });
 };
 const createButton=()=>{
   const controls=[...document.querySelectorAll('button,[role="button"],input[type="submit"],input[type="button"]'),...document.querySelectorAll('button,[role="button"]')];
   return exactControl(controls.filter(e=>visible(e)&&typeof e.click==="function"&&/^(创建并开机|創建並開機|建立並開機)$/.test(text(e)||clean(e.value)||clean(e.getAttribute?.("aria-label")))));
 };
 const quoteNumbers=t=>{
   const a=t.match(/(?:配置费用|配置費用)\s*[:：]?\s*[¥￥]\s*(\d+(?:\.\d+)?)\s*\/(?:小时|小時|时|時)/);
   const b=t.match(/(?:日常费用|日常費用)\s*[:：]?\s*[¥￥]\s*(\d+(?:\.\d+)?)\s*\/日/);
   return {hourly:a?Number(a[1]):null,daily:b?Number(b[1]):null};
 };
 const footerQuote=button=>{
   // Prefer the footer enclosing the actual "创建并开机" button and all displayed fees.
   for(let p=button?.parentElement,i=0;p&&i<6;p=p.parentElement,i++){
     const t=text(p);if(t.length>900)break;
     const q=quoteNumbers(t);
     if(q.hourly!==null&&q.daily!==null)return q;
   }
   // Conservative fallback for a sticky footer whose labels are split into separate DOM regions.
   const totals=new Set(),daily=new Set();
   for(const e of document.querySelectorAll("span,div,p")){if(!visible(e))continue;const t=text(e);if(t.length>250)continue;const q=quoteNumbers(t);if(q.hourly!==null)totals.add(q.hourly);if(q.daily!==null)daily.add(q.daily);}
   return {hourly:totals.size===1?[...totals][0]:null,daily:daily.size===1?[...daily][0]:null};
 };
 if(action==="rentalImage"){
   if(!create||!arg?.machine||out.region!==arg.region||out.loading)return {error:"原站尚未準備完成。"};
   if(selectedImage())return {ready:true};
   const dialogs=[...document.querySelectorAll('[role="dialog"],.el-dialog,.ant-modal')].filter(visible);
   if(dialogs.length){
     if(dialogs.length!==1||!/镜像|鏡像|Sakura-LNovel/i.test(text(dialogs[0])))return {manual:true,reason:"原站有其他對話視窗"};
     const dialog=dialogs[0],options=exactControl([...dialog.querySelectorAll('button,a,label,[role="button"],[role="radio"],tr,li')].filter(e=>visible(e)&&enabled(e)&&isSakura(e)));
     const picked=options.filter(selected);
     if(picked.length===1){const ok=exactControl([...dialog.querySelectorAll('button,[role="button"]')].filter(e=>visible(e)&&enabled(e)&&/^(确定|確認|确认|確定|使用此镜像|使用此鏡像|选择|選擇)$/.test(text(e))));if(ok.length===1){ok[0].click();return {changed:true};}}
     if(options.length===1&&!picked.length&&typeof options[0].click==="function"){options[0].click();return {changed:true};}
     // Some image rows have the title and separate scoped select button.
     const rows=[...dialog.querySelectorAll('tr,li,[role="row"]')].filter(e=>visible(e)&&mirrorKey(text(e)).includes(mirrorKey(imageName)));
     if(rows.length===1){const picks=exactControl([...rows[0].querySelectorAll('button,a,[role="button"]')].filter(e=>visible(e)&&enabled(e)&&/^(选择|選擇|使用|确定|確定)$/.test(text(e))));if(picks.length===1){picks[0].click();return {changed:true};}}
     // Some image pickers offer a search box. Do not fill unrelated inputs or guess a result.
     const inputs=[...new Set(dialogs.flatMap(d=>[...d.querySelectorAll("input")]))].filter(e=>visible(e)&&enabled(e)&&/搜索|搜尋|查找/.test(e.placeholder||"")&&/镜像|鏡像/.test(e.placeholder||""));
     if(inputs.length===1&&inputs[0].value!==imageName){const e=inputs[0],setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")?.set;if(setter){setter.call(e,imageName);e.dispatchEvent(new Event("input",{bubbles:true}));e.dispatchEvent(new Event("change",{bubbles:true}));return {changed:true};}}
     return {manual:true};
   }
   const community=[...document.querySelectorAll('label,button,[role="radio"],[role="button"]')].filter(e=>visible(e)&&enabled(e)&&/^(社区镜像|社區鏡像)$/.test(text(e)));
   const exact=community.filter(e=>!community.some(o=>o!==e&&o.contains?.(e)&&text(o)===text(e)));
   if(exact.length===1&&!selected(exact[0])){exact[0].click();return {changed:true};}
   const pick=[...document.querySelectorAll('button,a,[role="button"]')].filter(e=>visible(e)&&enabled(e)&&/^(选择镜像|選擇鏡像|重新选择|重新選擇|请选择镜像|請選擇鏡像)$/.test(text(e))).filter(e=>{for(let p=e.parentElement,i=0;p&&i<3;p=p.parentElement,i++)if(/社区镜像|社區鏡像|镜像[:：]|鏡像[:：]/.test(text(p))&&text(p).length<500)return true;return false;});
   if(pick.length===1){pick[0].click();return {changed:true};}
   return {manual:true};
 }
 if(action==="rentalProbe"){
   if(!create||!arg?.machine||out.region!==normalizeRegion(arg.region)||out.loading)return {state:"loading",reason:"指定地區尚在載入"};
   if(!/^(按量计费|按量計費)$/.test(out.billing||""))return {state:"billing",reason:"無法確認原站按量計費"};
   const exact=matched.filter(x=>sameRental(x.row,arg));
   if(exact.length>1)return {state:"ambiguous",reason:"原站同時出現多筆同名同型號主機，未選取"};
   if(!exact.length)return {state:"missing",rows:out.rows.length,modelStock:out.stocks.find(x=>modelNorm(x.model)===modelNorm(arg.model))?.free??null};
   const row=exact[0].row,stock=out.stocks.find(x=>modelNorm(x.model)===modelNorm(arg.model));
   return {state:row.free>=arg.count?"ready":"insufficient",row:{...row,region:out.region},stockConflict:!!(stock&&Number.isInteger(stock.free)&&stock.free<row.free)};
 }
 if(action==="rentalScroll"){
   if(!create||out.region!==normalizeRegion(arg?.region)||out.loading)return {state:"loading"};
   const containers=[...new Set(tables.flatMap(t=>{const a=[];for(let e=t.parentElement,i=0;e&&i<5;e=e.parentElement,i++){if(e===document.body||e===document.documentElement)break;if(e.clientHeight>0&&e.scrollHeight-e.clientHeight>4&&/auto|scroll|overlay/.test(getComputedStyle(e).overflowY||"")){a.push(e);break;}}return a;}))].filter(e=>matched.some(x=>e.contains?.(x.tr)));
   if(containers.length!==1)return {state:"unavailable"};
   const e=containers[0],start=e.scrollTop;
   if(start+e.clientHeight>=e.scrollHeight-3)return {state:"end"};
   e.scrollTop=Math.min(e.scrollHeight-e.clientHeight,start+Math.max(1,Math.floor(e.clientHeight*0.8)));
   return {state:e.scrollTop>start?"moved":"end"};
 }
 if(["rentalQuantity","prepareRental","rentalQuote","submitRental"].includes(action)){
   if(!create||!arg?.machine||out.region!==arg.region||out.loading)return {error:"無法確認原站地區或尚在載入。"};
   if(!/^(按量计费|按量計費)$/.test(out.billing||""))return {error:"無法確認按量計費，請到原站確認。"};
   if([...document.querySelectorAll('[role="dialog"],[role="alertdialog"],.el-message-box,.ant-modal,.el-dialog')].some(visible))return {error:"原站有對話視窗，請先處理。"};
   if(![1,2,3,4,5,6,7,8,10,12].includes(arg.count))return {error:"原站不支援此顯卡張數。"};
   // Locate the numeric radio group by its nearby exact GPU-count label, not arbitrary numeric buttons.
   const countLabels=[...document.querySelectorAll("label,span,div")].filter(e=>visible(e)&&/^GPU[数量數量]+[:：]?$/.test(text(e).replace(/\s/g,"")));
   const sets=[];
   for(const label of countLabels){for(let p=label.parentElement,i=0;p&&i<3;p=p.parentElement,i++){
     const opts=[...p.querySelectorAll('label,button,[role="radio"],[role="button"]')].filter(e=>visible(e)&&/^(1|2|3|4|5|6|7|8|10|12)$/.test(text(e))&&typeof e.click==="function");
     const distinct=opts.filter(e=>!opts.some(o=>o!==e&&o.contains?.(e)&&text(o)===text(e)));
     if(new Set(distinct.map(text)).size>=8&&distinct.length===new Set(distinct.map(text)).size){sets.push(distinct);break;}
   }}
   const opts=sets[0]||[],unique=sets.every(x=>x.length===opts.length&&x.every(e=>opts.includes(e)));
   const target=opts.filter(e=>Number(text(e))===arg.count),active=opts.filter(selected);
   if(!unique||target.length!==1||!enabled(target[0]))return {error:"無法辨識原站 GPU 張數，請到原站選擇。"};
   if(action==="rentalQuantity"){
     if(active.length===1&&active[0]===target[0])return {ok:true,changed:false};
     target[0].click();return {ok:true,changed:true};
   }
   if(active.length!==1||active[0]!==target[0])return {error:"原站 GPU 張數未確認。"};
   const rows=matched.filter(x=>sameRental(x.row,arg));
   if(rows.length!==1)return {error:"原站目前清單未能唯一確認這台主機，未送出承租。"};
   const {row,tr}=rows[0];
   if(row.free<arg.count)return {error:"這台主機目前僅有 "+row.free+" 張空卡，需要 "+arg.count+" 張。"};
   if(Math.abs(row.price-arg.price)>0.000001)return {error:"每卡價格已變更：¥"+arg.price.toFixed(2)+" → ¥"+row.price.toFixed(2)+"/小時，尚未送出承租。"};
   const radios=[...tr.querySelectorAll('input[type="radio"],[role="radio"],label.el-radio,label.ant-radio-wrapper,.el-radio,.ant-radio-wrapper,.arco-radio,.n-radio')].filter(e=>typeof e.click==="function");
   let controls=radios.filter(e=>!radios.some(o=>o!==e&&o.contains?.(e)));
   // An invisible native radio often has a clickable label or framework wrapper.
   controls=[...new Set(controls.map(e=>{
     if(visible(e)&&enabled(e))return e;
     const wrapper=e.parentElement?.closest?.('label,[role="radio"],.el-radio,.ant-radio-wrapper,.arco-radio,.n-radio')||e.closest?.('label,[role="radio"],.el-radio,.ant-radio-wrapper,.arco-radio,.n-radio');
     return wrapper&&tr.contains?.(wrapper)&&visible(wrapper)&&enabled(wrapper)?wrapper:e;
   }))];
   if(controls.length!==1||!visible(controls[0])||!enabled(controls[0])||[...controls[0].querySelectorAll?.('input[type="radio"]')||[]].some(e=>!enabled(e)))return {error:"無法唯一辨識原站這台主機的選取按鈕。"};
   const checked=selected(controls[0]);
   if(action==="prepareRental"){
     if(!checked)controls[0].click();tr.scrollIntoView?.({block:"center"});return {ok:true};
   }
   if(!checked)return {error:"原站尚未選取指定主機。"};
   // Only submit the known Sakura image, when it is actually displayed as selected.
   if(!selectedImage())return {manual:true,reason:"尚未確認 Sakura 社區鏡像（"+imageName+"），請核對原站鏡像區。"};
   const submit=createButton();
   if(submit.length!==1||!enabled(submit[0]))return {manual:true,reason:"原站「创建并开机」按鈕尚未可用，請確認鏡像及其他必填選項。"};
   const fee=footerQuote(submit[0]);
   if(fee.hourly===null||fee.daily===null||Math.abs(fee.hourly-row.price*arg.count)>0.005||!Number.isFinite(out.balance))return {manual:true,reason:"未能確認原站底部配置費用、日常費用或帳戶餘額，請核對。"};
   const quote={image:imageName,hourly:fee.hourly,daily:fee.daily,balance:out.balance};
   if(quote.balance<quote.hourly+quote.daily)return {error:"AutoDL 餘額不足，未承租。"};
   if(action==="rentalQuote")return {ok:true,quote};
   if(!arg.quote||JSON.stringify(arg.quote)!==JSON.stringify(quote))return {error:"費用或餘額已改變，未送出，請重新核對。"};
   if(submit.length!==1||!enabled(submit[0]))return {error:"無法確認原站建立並開機按鈕，未送出。"};
   if(fullRentVisible())return {full:true,manual:true,reason:"原站仍顯示滿租提示，尚未送出新的承租要求。"};
   submit[0].click();return {submitted:true};
 }
 if(action==="locateRental"){
   if(!create||!arg?.machine||out.region!==arg.region||out.loading)return {error:"無法確認目標地區或主機。"};
   const rows=matched.filter(x=>sameRental(x.row,arg));
   if(rows.length!==1)return {error:"該主機目前不在已讀取的清單，請重新搜尋。"};
   rows[0].tr.scrollIntoView?.({block:"center"});return {ok:true,price:rows[0].row.price,free:rows[0].row.free};
 }
 if(!out.rows.length&&!out.stocks.length)out.warnings.push("尚未辨識到原站主機或顯卡清單，請確認已登入且頁面載入完成。");
 for(const r of out.rows)if(duplicateIds.has(r.id)&&r.power){r.power.canPower=false;r.power.canRelease=false;r.power.powerReason="原站重複顯示這筆主機，需重新讀取";}
 if(action==="hostConfirm")return confirmHostAction(arg,out);
 if(action==="power"||action==="gpuDetail"||action==="release"||action==="manageHost"){
   if(!list||!arg?.id||duplicateIds.has(arg.id))return {error:"無法唯一確認這台主機，請在原站操作。"};
   const matches=matched.filter(x=>x.row.id===arg.id&&x.row.name===arg.name);
   if(matches.length!==1)return {error:"主機清單已變更，請重新讀取。"};
   const {row:r,tr,stateCell,identityCell}=matches[0];
   if(powerDialogs().length)return {error:"原站已有對話視窗，請先完成或關閉。"};
   if(out.loading)return {error:"原站主機列表仍在載入，尚未操作。"};
   if(action==="release"){
     if(r.power?.kind!=="stopped"||stateKind(arg.state)!=="stopped")return {error:"主機必須已關機，才能釋放。"};
     const release=hostControls(tr,"release");
     if(!release.length)return menuControls(tr).length?fromHostMenu(tr,tr,r,"release",stateCell,identityCell,arg):{manual:true};
     if(release.length!==1||!enabled(release[0]))return {manual:true};
     return beginHostAction(release[0],r,"release",arg);
   }
   if(action==="manageHost"){
     const mode=arg.mode;
     if(!advanced.has(mode))return {error:"不支援這項主機操作"};
     if(!["running","stopped"].includes(r.power.kind)||stateKind(arg.state)!==r.power.kind)return {error:"主機狀態變更或處理中，請重新讀取"};
     // Only the explicit no-GPU start is a potentially immediate power action; never substitute it for normal start.
     if(mode==="cpu"&&r.power.kind!=="stopped")return {error:"無卡模式開機必須先關機"};
     if(["imageChange","resize","diskShrink","reset"].includes(mode)&&r.power.kind!=="stopped")return {error:"請先關閉這台主機，再操作"};
     tr.scrollIntoView?.({block:"center"});
     const controls=hostControls(tr,mode);
     if(controls.length===1&&enabled(controls[0])){controls[0].click();return {clicked:true,mode};}
     if(controls.length)return {manual:true,reason:"原站操作目前停用或不唯一"};
     if(menuControls(tr).length)return fromHostMenu(tr,tr,r,mode,stateCell,identityCell);
     return {manual:true,reason:"原站未辨識到這個操作"};
   }
   if(action==="gpuDetail"){
     const exact=hostControls(tr,"detail");
     const links=exact.length?exact:buttons(tr).filter(e=>text(e)===r.id||text(e)===r.name);
     tr.scrollIntoView?.({block:"center"});
     if(links.length!==1||!enabled(links[0]))return {manual:true};
     links[0].click();return {clicked:true};
   }
   if(!["on","off"].includes(arg.mode)||r.power?.mode!==arg.mode||r.power.kind!==stateKind(arg.state))return {error:"主機狀態已變更，請重新讀取。"};
   if(arg.mode==="on"&&r.power.available==="insufficient")return {error:"目前 GPU 不足，未送出開機。"};
   const controls=powerMatches(tr,arg.mode);
   if(!controls.length&&menuControls(tr).length)return fromHostMenu(tr,tr,r,arg.mode,stateCell,identityCell,arg);
   if(!r.power.canPower||controls.length!==1||!enabled(controls[0]))return {error:"原站開關機按鈕目前無法安全辨識，請在原站操作。"};
   tr.scrollIntoView?.({block:"center"});return beginHostAction(controls[0],r,arg.mode,arg);
 }
 if(action==="locate"||action==="ssh"||action==="jupyter"){
   if(!list||!arg)return {error:"主機清單未開啟。"};
   if(action==="ssh"&&(!arg.id||duplicateIds.has(arg.id)))return {error:"無法唯一確認這台主機，未帶入登入資料。"};
   const rows=matched.filter(x=>x.row.name===arg.name&&x.row.id===arg.id);
   if(rows.length!==1)return {error:"無法唯一確認是同一台主機，請重新讀取或直接在原站操作。"};
   const {tr,row,sshCell,stateCell,identityCell}=rows[0];
   if(action==="locate"){tr.scrollIntoView?.({block:"center"});return {ok:true};}
   if(action==="jupyter"){
     const links=[...tr.querySelectorAll("a,button,[role=button]")].filter(x=>visible(x)&&/^JupyterLab$/i.test(text(x)));
     if(links.length!==1){tr.scrollIntoView?.({block:"center"});return {manual:true};}
     const href=links[0].getAttribute("href");
     if(href&&href!=="#"){try{const u=new URL(href,location.origin);if(u.protocol==="https:"&&!u.username&&!u.password)return {url:u.href}}catch{}}
     // For site-controlled JS actions, use the exact row link, not a guessed URL.
     links[0].click();return {clicked:true};
   }
   if(row.power?.kind!=="running"||out.loading||!sshCell)return {error:"請先確認這台 AutoDL 主機已開機且登入欄位已載入。"};
   const stillSame=()=>tr.isConnected!==false&&(!stateCell||stateKind(text(stateCell))==="running")&&(!identityCell||tr.getAttribute("data-row-key")===row.id||text(identityCell).split(/\s+/).includes(row.id))&&tr.contains?.(sshCell)!==false;
   if(!stillSame())return {error:"主機狀態已變更，未帶入登入資料。"};
   const host={id:row.id,name:row.name,region:row.region,price:row.price};
   if(arg.copy!==true){
     const command=explicitCredential(sshCell,"command");
     return command?{command,password:"",host}:{error:"AutoDL 已遮蔽登入指令，請使用帶入登入資料功能。"};
   }
   return (async()=>{
     let command=explicitCredential(sshCell,"command"),password="",commandResult={value:command,method:"visible"},passwordResult={value:""};
     if(!command)commandResult=await copyCredential(sshCell,"command",stillSame);
     command=commandResult.value;
     if(!stillSame())return {error:"主機狀態已變更，未帶入登入資料。"};
     // Retrieve the second field only after the exact command was validated; never
     // pair an unknown password with an old or another machine's SSH command.
     if(command){
       password=explicitCredential(sshCell,"password");
       const first=copyControl(sshCell,"command").control,second=copyControl(sshCell,"password").control;
       passwordResult=password?{value:password,method:"visible"}:first&&second&&first===second?{value:"",reason:"兩個登入欄位的複製圖示未能區分"}:await copyCredential(sshCell,"password",stillSame);
       password=passwordResult.value;
     }
     if(!stillSame())return {error:"主機狀態已變更，未帶入登入資料。"};
     return {command,password,host,reason:!command?commandResult.reason||"未能取得原站登入指令":!password?passwordResult.reason||"未能取得原站密碼":"",credentials:{command:command?"ok":commandResult.reason||"未取得",password:password?"ok":command?passwordResult.reason||"未取得":"尚未取得登入指令"}};
   })();
 }
 return out;
}
if(typeof module!=="undefined"){module.exports={orderedHosts,hostConnectionName,validRules,candidates,filterStock,funds,cloudPage,pageKind,pickTab,regionCatalog,regionTargets,modelOptions,mergeRegionResults,confirmedRegion,staleRows,consistentRows};return;}
const $c=id=>document.getElementById(id), status=s=>$c("cloudStatus").textContent=s;
let lastHostAction=null;
let timer=null,deadline=0,watchRules=null,busy=false,sourceId=null,lastAlert="",lowAlert=false,watchSerial=0,watchMode="",watchRound=0,watchSeen=new Set(),rentalHandoffId=null,scanEpoch=0,mode="instances",lastSource=null,marketTabId=null,marketOpening=null,hostTabId=null,hostOpening=null,lastHostData=null,lastReadAt=0;
const loginBlocked=new Set();
const ids=["models","regions","vram","specs","sort","max","count","minutes","hours","reserve"];
const readRules=(requireMax=false)=>{const r=validRules(Object.fromEntries(ids.map(k=>[k,$c("cloud_"+k).value])),!requireMax);if(!r.models.length||!r.regions.length)throw Error("請至少勾選一個地區及一種顯卡。");return r;};
function notify(title,message){try{chrome.notifications.create({type:"basic",iconUrl:chrome.runtime.getURL("icons/ntm-128.png"),title,message});}catch{}}
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const kindLabel=k=>k==="instances"?"我的主機":"租用新實例";
async function autodlTabs(){return within(chrome.tabs.query({url:["https://www.autodl.com/*","https://autodl.com/*"]}),5000,"AutoDL 分頁清單讀取逾時","SOURCE_TIMEOUT");}
async function sourceTab(kind,open=false,active=false){
 const existing=pickTab(await autodlTabs(),kind);
 if(existing){if(active)await chrome.tabs.update(existing.id,{active:true});return existing;}
 if(!open)return null;
 return within(chrome.tabs.create({url:ROOT+paths[kind],active}),10000,"AutoDL 開啟頁面逾時","SOURCE_TIMEOUT");
}
function sourceError(message,code="SOURCE_NOT_READY"){const e=Error(message);e.code=code;return e;}
function within(promise,ms,label,code="SOURCE_NOT_READY"){
 let timeout;return Promise.race([promise,new Promise((_,reject)=>{timeout=setTimeout(()=>reject(sourceError(label,code)),ms)})]).finally(()=>clearTimeout(timeout));
}
async function boundedTabGet(id){return within(chrome.tabs.get(id),5000,"AutoDL 分頁讀取逾時","SOURCE_TIMEOUT")}
async function protectTab(t){try{await within(chrome.tabs.update(t.id,{autoDiscardable:false}),5000,"AutoDL 分頁設定逾時","SOURCE_TIMEOUT");}catch{}return t;}
async function detachReadTab(id){
 if(id===marketTabId)marketTabId=null;if(id===hostTabId)hostTabId=null;
 try{await within(chrome.tabs.update(id,{autoDiscardable:true}),5000,"AutoDL 分頁設定逾時","SOURCE_TIMEOUT");}catch{}
}
async function discardReadTab(kind,id){
 // Only a dedicated read tab may be closed; never a user-owned, foreground or prepared rental page.
 if(id!==(kind==="rental"?marketTabId:hostTabId))return;
 const t=await boundedTabGet(id).catch(()=>null);await detachReadTab(id);
 if(t&&!t.active&&id!==rentalHandoffId&&pageKind(t.url)===kind)await within(chrome.tabs.remove(id),5000,"AutoDL 關閉讀取頁逾時","SOURCE_TIMEOUT").catch(()=>{});
}
async function dedicatedTab(kind,force=false){
 const currentId=kind==="rental"?marketTabId:hostTabId;
 if(currentId!==null){
   const t=await boundedTabGet(currentId).catch(()=>null);
   if(t&&!force&&pageKind(t.url)===kind&&!t.active&&!t.discarded&&!t.frozen&&currentId!==rentalHandoffId)return t;
   await discardReadTab(kind,currentId);
 }
 const t=await within(chrome.tabs.create({url:ROOT+paths[kind],active:false}),10000,"AutoDL 開啟讀取頁逾時","SOURCE_TIMEOUT");
 if(kind==="rental")marketTabId=t.id;else hostTabId=t.id;
 await protectTab(t);return {...t,ntmNew:true};
}
async function marketTab(force=false){
 if(marketOpening)return marketOpening;
 marketOpening=dedicatedTab("rental",force);
 try{return await marketOpening;}finally{marketOpening=null;}
}
async function instanceTab(force=false){
 if(hostOpening)return hostOpening;
 hostOpening=dedicatedTab("instances",force);
 try{return await hostOpening;}finally{hostOpening=null;}
}
async function tabExists(id){return id!=null&&!!await boundedTabGet(id).catch(()=>null);}
async function readWithRecovery(tab,kind,isCurrent,read,onRecover,open=true,recover=null){
 // Retry read-only work once. Never repeat a power, release or rental submit action.
 try{return {data:await read(tab),tab};}
 catch(e){
   if(!open||!isCurrent())throw e;
   const exists=await tabExists(tab.id);
   if(exists&&(!recover||!["SOURCE_NOT_READY","SOURCE_TIMEOUT"].includes(e.code)))throw e;
   if(!isCurrent())return {data:null,tab};
   onRecover();
   const replacement=recover?await recover(tab,kind):kind==="rental"?await marketTab():await sourceTab(kind,true,false);
   if(!isCurrent())return {data:null,tab:replacement};
   return {data:await read(replacement),tab:replacement};
 }
}
async function refreshReadTab(t,kind,current){
 if(!current())return null;
 const original=await boundedTabGet(t.id);
 if(original.active||original.discarded||original.frozen)throw sourceError("AutoDL 讀取分頁已休眠或切到前景");
 if(t.ntmNew)return null;
 if(pageKind(original.url)!==kind)throw sourceError("AutoDL 登入或頁面已變更，請確認登入","SOURCE_LOGIN");
 // Reused tabs must reload and prove a new document.
 if(original.status!=="complete")throw sourceError("上次頁面仍在載入");
 const before=await call(t.id,"pageStamp",null,kind);
 if(!Number.isFinite(before.navigationAt))throw sourceError("無法確認原站載入時間");
 if(!current())return null;
 await within(chrome.tabs.reload(t.id,{bypassCache:true}),6000,"AutoDL 重新整理逾時","SOURCE_TIMEOUT");
 return before.navigationAt;
}
async function scanRegions(tab,targets,isCurrent,onProgress,onRegion=()=>{},initialData=null){
 const results=[];
 const initial=initialData||await readSource(tab,"rental",scanEpoch);
 if(!initial||!isCurrent())return null;
 for(const region of targets){
   if(!isCurrent())return null;
   onProgress(region,results.length,targets.length);
   try{
     if(!allRegions.includes(region))throw Error("截圖未確認此地區，請核對名稱");
     const current=await boundedTabGet(tab.id);
     if(current.active)throw Error("搜尋分頁目前已切到前景，為避免干擾手動租用而停止");
     // Reuse the first ready read, rather than scanning the entire DOM again.
     let before=results.length===0?initial:await call(tab.id,"read",null,"rental");
     if(before.loading||!before.region)before=await readSource(tab,"rental",scanEpoch);
     if(!isCurrent())return null;
     if(!before.region||before.loading)throw Error("無法確認原站已選地區或尚在載入");
     if(before.billing&&!/^按量[计計]費$|^按量计费$/.test(before.billing))throw Error("原站目前不是按量計費，未比對時租。");
     const switched=before.region===region?{changed:false}:await call(tab.id,"switchRegion",{region},"rental");
     // For a ready, unchanged region use the existing snapshot as the first observation.
     const seeded=!switched.changed&&consistentRows(before)&&(before.rows.length||before.stocks.length||before.empty);
     let prev=seeded?snapshotKey(before,"rows")+snapshotKey(before,"stocks"):"",latest=seeded?before:null,stable=seeded?1:0,full=!!seeded;
     // Fast response for normally loaded pages; back off if the site is slow.
     // Retain about 8 seconds of total waiting and require two consecutive fresh observations.
     for(let i=0;i<19;i++){
       if(!isCurrent())return null;
       await pause(i===0?150:i<5?250:500);
       if(!isCurrent())return null;
       const d=await call(tab.id,"read",null,"rental");
       if(!isCurrent())return null;
       if(!confirmedRegion(d,region)||(!d.rows.length&&!d.stocks.length&&!d.empty)){stable=0;latest=null;full=false;continue;}
       const oldRows=(switched.changed&&staleRows(before,d))||!consistentRows(d);
       const oldStocks=switched.changed&&before.stocks.length&&snapshotKey(before,"stocks")===snapshotKey(d,"stocks");
       if(oldStocks){stable=0;latest=null;full=false;continue;}
       const signature=snapshotKey(d,"rows")+snapshotKey(d,"stocks");
       stable=signature===prev?stable+1:1;prev=signature;latest={...d,rows:oldRows?[]:d.rows};full=!oldRows;
       if(stable>=2&&full)break;
     }
     if(!latest||stable<2)throw Error("切換後未能確認已完成載入");
     const data=latest,state=data.rows.length||data.empty?"read":"partial";
     results.push({region,state,reason:state==="read"?"":"僅取得型號存量，未確認主機價格",data,at:new Date().toLocaleTimeString("zh-TW")});
   }catch(e){if(!isCurrent())return null;if(!await tabExists(tab.id)||["SOURCE_TIMEOUT","SOURCE_LOGIN"].includes(e.code))throw e;results.push({region,state:"failed",reason:e.message,at:new Date().toLocaleTimeString("zh-TW")});}
   if(!isCurrent())return null;
   // Show verified regions immediately instead of waiting for the slowest region.
   onRegion(mergeRegionResults(results,targets),results.length,targets.length);
 }
 return mergeRegionResults(results,targets);
}
async function call(id,action,arg,expected){
 const t=await boundedTabGet(id),kind=pageKind(t.url);
 if(!kind||(expected&&kind!==expected))throw sourceError("這個 AutoDL 分頁已不是"+kindLabel(expected||mode)+"，請確認已登入原站。","SOURCE_LOGIN");
 if(t.discarded||t.frozen)throw sourceError("AutoDL 分頁休眠，無法讀取","SOURCE_TIMEOUT");
 if(t.active&&["switchRegion","rentalModel","rentalQuantity","rentalScroll","prepareRental","rentalImage","submitRental"].includes(action))throw Error("原站租用頁已切到前景，暫停自動操作，請回到工具後再試。");
 const readOnly=action==="hostConfirm"&&arg?.observeOnly||["read","pageStamp","switchRegion","balance","rentalOutcome","ssh","rentalProbe","rentalScroll","rentalModel","rentalQuantity"].includes(action);
 const [r]=await within(chrome.scripting.executeScript({target:{tabId:id},func:cloudPage,args:[action,arg||null],...(action==="ssh"&&arg?.copy===true?{world:"MAIN"}:{})}),action==="ssh"&&arg?.copy===true?8500:readOnly?6000:15000,"AutoDL "+(readOnly?"讀取":"操作")+"逾時"+(readOnly?"":"，請核對原站，勿重複送出"),readOnly?"SOURCE_TIMEOUT":"ACTION_UNKNOWN");
 if(!r?.result||r.result.error){const e=Error(r?.result?.error||"未能讀取 AutoDL 畫面");if(r?.result?.error&&["power","release"].includes(action))e.code="HOST_NOT_SENT";throw e;}
 if(action==="read"&&r.result.kind!==kind)throw Error("原站頁面類型不符，未使用其他清單代替。");
 return r.result;
}
async function readSource(tab,kind,epoch,afterNavigation=null){
 let data=null,error=null;
 for(let i=0;i<20;i++){
   if(epoch!==scanEpoch)return null;
   try{const current=await boundedTabGet(tab.id);
     if(current.discarded||current.frozen)throw sourceError("AutoDL 分頁已休眠","SOURCE_TIMEOUT");
     if(current.status==="complete"&&pageKind(current.url)===kind){
       data=await call(tab.id,"read",null,kind);
       const fresh=afterNavigation===null||Number.isFinite(data.navigationAt)&&data.navigationAt>afterNavigation;
       if(fresh&&!data.loading&&(data.rows.length||data.stocks?.length||data.empty)&&(kind!=="rental"||data.region))return data;
     }
   }catch(e){if(!await tabExists(tab.id)||e.code==="SOURCE_TIMEOUT")throw e;error=e;}
   if(i<19)await pause(i<5?250:500);
 }
 const current=await boundedTabGet(tab.id).catch(()=>null);
 if(!current||pageKind(current.url)!==kind)throw sourceError("AutoDL 未停留在"+kindLabel(kind)+"頁。請按「開啟原站」確認已登入","SOURCE_LOGIN");
 throw sourceError(error?.message||"AutoDL 未確認最新頁面或清單尚未載入","SOURCE_NOT_READY");
}
function setMode(kind){
 if(kind===mode)return;
 if(timer||busy||watchMode)stopWatch();
 if(kind==="rental")rentalAutoPaused=true;
 mode=kind;scanEpoch++;busy=false;lastSource=null;
 $c("cloudRows").replaceChildren();$c("cloudHeaders").textContent="";$c("cloudFreshness").textContent="尚未讀取";
 updateMode();if(kind==="rental")restoreSearch();
}
function updateMode(){
 const rental=mode==="rental";
 $c("cloudList").classList.toggle("primary",!rental);$c("cloudCreate").classList.toggle("primary",rental);
 $c("cloudList").setAttribute("aria-pressed",String(!rental));$c("cloudCreate").setAttribute("aria-pressed",String(rental));
 $c("cloudFilterBlock").hidden=!rental;
 $c("cloudResultTitle").textContent=rental?"可租用顯卡":"我的 AutoDL 主機";
 $c("cloudResultHint").textContent=rental?"各地區依序讀取；只顯示已確認資料，找不到或讀取失敗不等於沒有庫存。":"綠色表示已知 GPU 足夠；開關機依原站狀態執行。清單可能只包含原站目前頁碼。";
 $c("cloudRead").textContent=rental?"更新顯卡清單":"更新主機清單";
 $c("cloudOpen").textContent=rental?"開啟原站租用頁":"開啟原站主機頁";
}
function button(label,fn){const b=document.createElement("button");b.textContent=label;b.onclick=async()=>{b.disabled=true;try{await fn()}catch(e){status(e.message)}finally{b.disabled=false}};return b;}
function cell(x){const e=document.createElement("div");e.textContent=x;return e}
const pendingPower=new Set(),releaseRequested=new Map(),powerRequested=new Map(),hostPending=new Map();
const hostPendingKey="autodlPendingHostActions";
let hostPendingReady=Promise.resolve();
try{hostPendingReady=Promise.resolve(chrome.storage.local.get(hostPendingKey)).then(d=>{
 for(const item of d?.[hostPendingKey]||[])if(item?.id&&["on","off","release"].includes(item.mode)&&Number.isInteger(item.tab))hostPending.set(item.id,item);
}).catch(()=>{});}catch{}
function saveHostPending(){try{return chrome.storage.local.set({[hostPendingKey]:[...hostPending.values()]}).catch(()=>{});}catch{return Promise.resolve();}}
function clearHostPending(id){hostPending.delete(id);saveHostPending();}
function rememberHostStep(op,step){
 if(!step)return;
 const count=Number(step.confirmCount)||0,reason=step.reason||"";
 if(op.confirmCount===count&&op.lastReason===reason&&op.dialogOpen===!!step.dialogOpen)return;
 op.confirmCount=count;op.lastReason=reason;op.dialogOpen=!!step.dialogOpen;saveHostPending();
}
function pendingHostLabel(op){return op.confirmCount?hostOperationLabel(op.mode)+"已確認・等待結果":hostOperationLabel(op.mode)+"尚待確認";}
function hostOperationLabel(mode){return {on:"開機",off:"關機",release:"釋放實例"}[mode]||"操作";}
async function openHostOperation(r){
 const op=hostPending.get(r.id);if(!op)return;
 const t=await boundedTabGet(op.tab).catch(()=>null);
 if(t&&pageKind(t.url)==="instances"){await chrome.tabs.update(op.tab,{active:true});return;}
 status("本次原站分頁已關閉，請開啟原站核對主機狀態，再解除等待。");await sourceTab("instances",true,true);
}
async function clearHostOperation(r){
 const op=hostPending.get(r.id);if(!op||pendingPower.has(r.id))return;
 if(!confirm("請先在 AutoDL 原站核對「"+r.name+"」（"+r.id+"），確認沒有未完成的"+hostOperationLabel(op.mode)+"或確認視窗。\n確定解除本次等待？工具不會重新送出操作。"))return;
 await call(op.tab,"hostConfirm",{id:op.id,mode:op.mode,operationId:op.operationId,disarm:true},"instances").catch(()=>null);
 clearHostPending(r.id);releaseRequested.delete(r.id);powerRequested.delete(r.id);await detachReadTab(op.tab);
 status("已解除等待，正在更新主機清單。");if(mode==="instances")scan();
}
async function resumeHostOperation(r){
 await hostPendingReady;
 const op=hostPending.get(r.id);if(!op)return;
 if(pendingPower.size||pendingCheckBusy||busy||rentalInProgress){status("正在處理原站操作，稍候再試。");return;}
 const t=await boundedTabGet(op.tab).catch(()=>null);
 if(!t||pageKind(t.url)!=="instances"){status("本次原站頁面已關閉，不能自動續接；請更新清單核對。");return;}
 if(!confirm("繼續處理 AutoDL「"+op.name+"」的"+hostOperationLabel(op.mode)+"確認視窗？只會續接上次操作，不會重新送出。"))return;
 pendingPower.add(r.id);await protectTab(t);const resumeUntil=Date.now()+45000;let completed=false;
 try{
   let last=null;
   for(let i=0;i<35&&Date.now()<resumeUntil;i++){
     const step=await call(op.tab,"hostConfirm",{id:op.id,mode:op.mode,operationId:op.operationId,resume:i===0,resumeUntil},"instances");last=step;rememberHostStep(op,step);
     const d=step.data,next=d?.rows?.find(x=>x.id===op.id);
     const done=!step.dialogOpen&&!d?.loading&&(
       step.confirmation==="rejected"||op.mode==="release"&&(next?.power?.kind==="released"||step.outcome==="success"&&!next&&(d?.empty||d?.rows?.length))||
       op.mode!=="release"&&next?.power?.kind===(op.mode==="on"?"running":"stopped"));
     if(done){completed=true;clearHostPending(op.id);releaseRequested.delete(op.id);powerRequested.delete(op.id);await detachReadTab(op.tab);
       if(d&&mode==="instances"){lastHostData=d;render(d,op.tab);localHostPicker(d,op.tab);}
       status(step.confirmation==="rejected"?"原站回報操作失敗；沒有重送。":"原站已確認"+hostOperationLabel(op.mode)+"完成。");return;}
     if(step.confirmation==="manual"||step.confirmation==="rejected"){status(step.reason||"原站尚待確認。");return;}
     status("正在續接原站"+hostOperationLabel(op.mode)+"確認，未重送要求…");await pause(step.dialogOpen?500:1000);
   }
   status(last?.reason||"原站仍未確認完成；可稍後再按繼續處理。");
 }catch(e){status("尚未確認："+e.message);}
 finally{pendingPower.delete(r.id);if(!completed&&mode==="instances"&&lastHostData)render(lastHostData,lastSource,true);}
}
let pendingCheckBusy=false;
async function reconcileHostPending(data,id,current){
 await hostPendingReady;
 if(pendingCheckBusy||!current()||!hostPending.size)return [];
 pendingCheckBusy=true;const messages=[];
 try{
   for(const op of [...hostPending.values()]){
     if(!current()||pendingPower.has(op.id))break;
     const t=await boundedTabGet(op.tab).catch(()=>null);
     // Only the original operation document can observe its own newly generated success notice.
     const fresh=data?.rows?.find(r=>r.id===op.id),wanted=op.mode==="on"?"running":"stopped";
     const observedAfter=Number(data?.observedAt||0)>Number(op.startedAt||Math.max(0,op.expiresAt-120000));
     const freshEnded=op.mode!=="release"&&observedAfter&&!data?.loading&&fresh?.power?.kind===wanted;
     const canResume=!freshEnded&&!!t&&!t.active&&Date.now()<op.expiresAt;
     const step=t&&pageKind(t.url)==="instances"&&!t.frozen&&!t.discarded?await call(op.tab,"hostConfirm",{id:op.id,mode:op.mode,operationId:op.operationId,observeOnly:!canResume,disarm:freshEnded},"instances").catch(()=>null):null;
     if(!current())break;
     rememberHostStep(op,step);
     const next=step?.data?.rows?.find(r=>r.id===op.id);
     const ended=step&&!step.dialogOpen&&!step.data?.loading&&(
       step.confirmation==="rejected"||op.mode==="release"&&(next?.power?.kind==="released"||step.outcome==="success"&&!next&&(step.data?.empty||step.data?.rows?.length))||
       op.mode!=="release"&&next?.power?.kind===wanted);
     const closedAndEnded=freshEnded;
     if(ended||closedAndEnded){
       clearHostPending(op.id);releaseRequested.delete(op.id);powerRequested.delete(op.id);
       if(t)await detachReadTab(op.tab);
       messages.push(op.name+"："+hostOperationLabel(op.mode)+(step?.confirmation==="rejected"?"失敗":"完成"));
     }
   }
 }finally{pendingCheckBusy=false;}
 return messages;
}
function operationLocked(map,id){const until=map.get(id)||0;if(until<=Date.now()){map.delete(id);return false;}return true;}
function reserveOperation(map,id){map.set(id,Date.now()+60000);}
function badge(text,kind){const e=cell(text);e.className="cloud-badge "+kind;return e;}
function fact(label,value){const e=cell("");e.className="cloud-fact";const l=document.createElement("small"),v=document.createElement("strong");l.textContent=label;v.textContent=value; e.append(l,v);return e;}
function cloudCard(title,subtitle){const row=cell("");row.className="cloud-card";const head=cell("");head.className="cloud-card-head";const t=cell("");const h=document.createElement("strong");h.textContent=title;t.append(h);if(subtitle){const sub=document.createElement("small");sub.textContent=subtitle;t.append(sub)}head.append(t);row.append(head);return {row,head};}
async function hostSource(id,r,fresh=false,allowLocal=false){
 const existing=id==null?null:await boundedTabGet(id).catch(()=>null);
 if(!fresh&&existing&&!existing.discarded&&!existing.frozen&&pageKind(existing.url)==="instances")return id;
 const epoch=scanEpoch,current=()=>epoch===scanEpoch&&(mode==="instances"||allowLocal&&activeView==="autodlLocal");
 const tab=await instanceTab();
 const result=await readWithRecovery(tab,"instances",current,async t=>{
   const after=await refreshReadTab(t,"instances",current);
   return current()?await readSource(t,"instances",epoch,after):null;
 },()=>status("主機資料讀取卡住，正在重新連接…"),true,()=>instanceTab(true));
 if(!current()||!result.data)throw Error("已切換畫面，未送出操作。");
 if(!result.data.rows.some(x=>x.id===r.id&&x.name===r.name))throw Error("最新清單沒有這台主機，請確認原站頁碼，未送出操作。");
 return result.tab.id;
}
let localHostRows=[],localHostSource=null;
function localHostPicker(data,id){
 const select=$c("localRunningHosts"),previous=select.value;
 localHostRows=(data?.rows||[]).filter(r=>r.id&&r.power?.kind==="running");localHostSource=id;
 select.replaceChildren(new Option(localHostRows.length?"請選擇已開機主機":"沒有讀到已開機主機",""));
 for(const r of localHostRows)select.append(new Option(hostConnectionName(r)+" · "+(r.gpu||"AutoDL"),r.id));
 select.value=localHostRows.some(r=>r.id===previous)?previous:localHostRows.length===1?localHostRows[0].id:"";
 $c("localBringHost").disabled=!select.value;
 $c("localHostStatus").textContent=data?(localHostRows.length+" 台已開機（原站目前頁面）"+(data.observedAt?" · "+new Date(data.observedAt).toLocaleTimeString("zh-TW"):"")+"；帶入時會重新核對。"):"按「讀取已開機主機」取得原站清單。";
}
async function refreshLocalHosts(){
 if(busy||rentalInProgress||pendingPower.size){$c("localHostStatus").textContent="AutoDL 正在讀取或操作主機，請稍候。";return;}
 const epoch=scanEpoch,current=()=>epoch===scanEpoch&&activeView==="autodlLocal";pendingPower.add("local-host-read");
 $c("localHostStatus").textContent="正在讀取 AutoDL 已開機主機…";$c("localReadHosts").disabled=true;
 try{
   const tab=await instanceTab();
   const result=await readWithRecovery(tab,"instances",current,async t=>{
     const after=await refreshReadTab(t,"instances",current);return current()?await readSource(t,"instances",epoch,after):null;
   },()=>{$c("localHostStatus").textContent="原站讀取卡住，正在自動重新連接…";},true,()=>instanceTab(true));
   if(!current()||!result.data)return;lastHostData=result.data;localHostPicker(result.data,result.tab.id);
 }catch(e){if(current())$c("localHostStatus").textContent="未能更新清單："+e.message;}
 finally{pendingPower.delete("local-host-read");$c("localReadHosts").disabled=false;}
}
async function importRunningHost(id,r,fromLocal=false){
 const report=m=>{if(fromLocal)$c("localHostStatus").textContent=m;else status(m)};
 if(busy||rentalInProgress||pendingPower.size){report("AutoDL 正在讀取或操作主機，請稍候。");return;}
 const initialView=activeView;pendingPower.add(r.id);
 try{
   report("正在從 AutoDL 取得這台主機的登入資料…");
   const tid=await hostSource(id,r,true,fromLocal);
   const d=await call(tid,"ssh",{id:r.id,name:r.name,copy:true},"instances");
   if(activeView!==initialView||fromLocal&&$c("localRunningHosts").value!==r.id){report("已切換分頁或主機，本次沒有帶入登入資料。");return;}
   if(!fromLocal)view("autodlLocal");
   importAutoDLConnection({name:hostConnectionName(d.host||r),command:d.command||"",password:d.password||"",rate:d.host?.price??r.price,credentials:d.credentials},async()=>{
     const target=await hostSource(tid,r,false,true);await call(target,"locate",r,"instances");await chrome.tabs.update(target,{active:true});
   });
   const result=d.command&&d.password?"已帶入主機名稱、登入指令與密碼。":d.command?"已帶入主機名稱及指令；密碼未取得（"+(d.credentials?.password||"原站未回傳")+"）。":"已帶入主機名稱；指令未取得（"+(d.credentials?.command||"原站未回傳")+"）。";
   $c("localHostStatus").textContent=result;report(result);
 }catch(e){report(e.message);}
 finally{pendingPower.delete(r.id);}
}
async function releaseHost(id,r){return performHostOperation(id,r,"release");}
async function manageHost(id,r,item){
 const [mode,label,type]=item;
 await hostPendingReady;
 if(hostPending.has(r.id)||busy||rentalInProgress||pendingPower.size||operationLocked(releaseRequested,r.id)||operationLocked(powerRequested,r.id)){status("主機資料正在讀取或操作尚待確認，請稍候。");return;}
 const caution=type==="cpu"?"無卡模式不提供 GPU，不能用它正常啟動 Sakura；仍可能產生費用。":type==="cost"?"這項操作可能新增或變更費用，請核對原站價格。":type==="risk"?"這項操作可能改變資料、登入設定或系統，請先備份；不要在翻譯中操作。":"";
 if(caution&&!confirm("AutoDL「"+r.name+"」： "+label+"\n"+caution+"\n確定開啟這項操作？"))return;
 pendingPower.add(r.id);
 try {
   id=await hostSource(id,r,true);lastHostAction=id;
   reserveOperation(powerRequested,r.id);await detachReadTab(id);
   const d=await call(id,"manageHost",{id:r.id,name:r.name,state:r.state,mode},"instances");
   if(!d.clicked){powerRequested.delete(r.id);status("尚未執行「"+label+"」："+(d.reason||"原站未提供操作")+"。可按「開啟原站主機頁」查看。");return;}
   if(type==="cpu"){status("已送出無卡模式開機要求；請更新主機清單確認，若原站另外要求確認，請到原站核對。");return;}
   // Parameterized or sensitive operations use the original site form and leave its final confirmation to the user.
   await chrome.tabs.update(id,{active:true});status("已開啟「"+label+"」原站操作。請核對設定並在 AutoDL 完成；NTM 不會代為確認。");
 }finally{pendingPower.delete(r.id);}
}
function managementSection(r,id){
 const panel=document.createElement("details");panel.className="cloud-host-menu";
 const summary=document.createElement("summary");summary.textContent="更多主機管理";panel.append(summary);
 for(const group of hostManagement){
   const box=cell("");box.className="cloud-host-group";const title=document.createElement("strong");title.textContent=group.group;box.append(title);
   const a=cell("");a.className="cloud-card-actions";
   for(const item of group.items){const b=button(item[1],()=>manageHost(id,r,item));b.disabled=!r.id||!["running","stopped"].includes(r.power?.kind)||(["cpu","imageChange","resize","diskShrink","reset"].includes(item[0])&&r.power.kind!=="stopped");if(item[2]==="risk")b.className="cloud-danger";a.append(b);}
   box.append(a);panel.append(box);
 }
 const hint=cell("無卡開機與一般 GPU 開機不同；需填寫資料或費用的項目會開啟 AutoDL 對應設定。");hint.className="muted";panel.append(hint);return panel;
}
async function powerHost(id,r){return performHostOperation(id,r,r.power.mode);}
async function performHostOperation(id,r,opMode){
 await hostPendingReady;
 if(hostPending.has(r.id)){status("這台主機上次操作尚未確認，請按「查看本次原站」核對；不會重複送出。");return;}
 if(busy||rentalInProgress||pendingPower.size||(typeof pendingCheckBusy!=="undefined"&&pendingCheckBusy)||operationLocked(powerRequested,r.id)||operationLocked(releaseRequested,r.id)){status("正在讀取或先前操作尚待確認，請等候主機清單更新。");return;}
 if(!["on","off","release"].includes(opMode))return;
 const label=hostOperationLabel(opMode);
 const caution=opMode==="release"?"釋放不是關機，可能永久刪除這台主機及其資料。請先備份。":opMode==="on"?"一般 GPU 開機會開始計費；不會自動改成無卡開機。":"關機會中斷這台主機的 Sakura 翻譯及 SSH 連線。";
 if(!confirm("確定要"+label+" AutoDL 主機「"+r.name+"」（"+r.id+"）？\n"+caution))return;
 pendingPower.add(r.id);let dispatched=false,terminal=false,actionPage=false,op=null,latest=null,formerState=r.power?.kind;
 const publish=d=>{if(!d||d.loading||!d.rows?.length&&!d.empty)return;lastHostData=d;if(mode==="instances"){render(d,id);localHostPicker(d,id);}};
 const complete=(d,message)=>{terminal=true;clearHostPending(r.id);releaseRequested.delete(r.id);powerRequested.delete(r.id);pendingPower.delete(r.id);publish(d);status(message);};
 try{
   status("正在核對 AutoDL「"+r.name+"」最新狀態…");
   id=await hostSource(id,r,true);lastHostAction=id;
   // Keep the exact action page separate from background refresh/reload. Preserve it until verified.
   await detachReadTab(id);actionPage=true;await protectTab({id});
   if(mode!=="instances"){terminal=true;status("已切換畫面，尚未送出操作。");return;}
   const operationId=globalThis.crypto?.randomUUID?.()||Date.now()+"-"+Math.random().toString(36).slice(2);
   op={id:r.id,name:r.name,tab:id,mode:opMode,operationId,startedAt:Date.now(),expiresAt:Date.now()+120000};
   hostPending.set(r.id,op);await saveHostPending();reserveOperation(opMode==="release"?releaseRequested:powerRequested,r.id);dispatched=true;
   const result=await call(id,opMode==="release"?"release":"power",{id:r.id,name:r.name,state:r.state,mode:opMode,operationId,expiresAt:op.expiresAt},"instances");
   if(!result.clicked){complete(null,"未送出"+label+"："+(result.reason||"原站操作暫時無法辨識")+"。");return;}
   status("已按下 AutoDL "+label+"，正在處理原站確認視窗…");
   let absent=0,lastSummary="",waitingReason="";const foregroundUntil=Date.now()+18000;
   while(Date.now()<foregroundUntil){
     const step=await call(id,"hostConfirm",{id:r.id,mode:opMode,operationId},"instances"),d=step.data;
     if(typeof rememberHostStep==="function")rememberHostStep(op,step);
     if(d&&!d.loading&&(d.rows?.length||d.empty))latest=d;
     const next=d?.rows?.find(x=>x.id===r.id);
     if(step.confirmation==="rejected"&&!step.dialogOpen){complete(latest,"AutoDL "+label+"失敗：原站已回報失敗，未自動重試。");return;}
     if(step.confirmation==="manual"||step.confirmation==="rejected"){status("AutoDL "+label+"尚待確認："+step.reason+"。可按「繼續處理」或查看原站。");return;}
     if(!step.dialogOpen&&step.outcome!=="rejected"&&d&&!d.loading){
       if(opMode==="release"){
         if(next?.power?.kind==="released"){complete(d,"AutoDL 原站顯示實例已釋放。");return;}
         if(!next&&(d.rows?.length||d.empty)){
           absent++;
           if(step.outcome==="success"){complete(d,"AutoDL 已確認釋放實例，主機清單已更新。");return;}
           if(absent>=3){publish(d);status("本次實例已不在原站目前清單，但尚未看到明確釋放成功通知。請核對原站；未重複送出。");return;}
         }else absent=0;
       }else if(next?.power?.kind===(opMode==="on"?"running":"stopped")){
         complete(d,"AutoDL 已"+label+"：原站顯示「"+next.state+"」。");return;
       }
     }else absent=0;
     if(next?.power?.kind&&next.power.kind!==formerState){formerState=next.power.kind;publish(d);}
     waitingReason=step.reason||"";
     const summary=step.dialogOpen?"正在處理原站確認"+(step.confirmCount?"（已確認 "+step.confirmCount+" 次）":"…"):next?.power?.kind==="pending"?"原站正在"+label+"，等待完成…":"已送出"+label+"，等待原站回報…";
     if(summary!==lastSummary){status(summary);lastSummary=summary;}
     await pause(step.dialogOpen?450:1000);
   }
   publish(latest);status("AutoDL "+label+"尚未確認完成；"+(waitingReason?waitingReason+"。":"")+"已保留原站分頁，工具將繼續核對；可按「繼續處理」。");
 }catch(e){
   if(!dispatched||e.code==="HOST_NOT_SENT"){terminal=true;if(op)clearHostPending(r.id);releaseRequested.delete(r.id);powerRequested.delete(r.id);status("未送出"+label+"："+e.message);}
   else status("AutoDL "+label+"結果未確認，已保留原站分頁，請核對："+e.message);
 }finally{
   pendingPower.delete(r.id);
   if(terminal&&actionPage&&Number.isInteger(id))await detachReadTab(id);
   // Preserve unresolved operation's tab and lock even after the normal polling window.
   if(op&&!terminal&&mode==="instances"&&lastHostData)render(lastHostData,lastSource,true);
 }
}
let rentalInProgress=false,rentalAutoPaused=true;const rentalAttempted=new Set(),rentalFullUntil=new Map(),rentalRecheckUntil=new Map();
const rentalKey=r=>[r.region,r.machine,r.model].join("|");
function availableCandidates(rows,rules){const now=Date.now();for(const cache of [rentalFullUntil,rentalRecheckUntil])for(const [key,until] of cache)if(until<=now)cache.delete(key);return candidates(rows,rules).filter(r=>!rentalFullUntil.has(rentalKey(r))&&!rentalRecheckUntil.has(rentalKey(r)));}
function rentalHandoff(){const b=$c("cloudRentalPage");if(b)b.hidden=false;}
// Reuse an idle NTM-owned search tab if possible; take it out of the scanner before touching its form.
async function takeRentalTab(preferExisting){
 if(preferExisting&&marketTabId!==null&&marketTabId!==rentalHandoffId){
   const t=await boundedTabGet(marketTabId).catch(()=>null);
   if(t&&!t.active&&!t.discarded&&!t.frozen&&t.status==="complete"&&pageKind(t.url)==="rental"){
     await detachReadTab(t.id);await protectTab(t);return {...t,ntmNew:false};
   }
 }
 const t=await chrome.tabs.create({url:ROOT+paths.rental,active:false});await protectTab(t);return {...t,ntmNew:true};
}
async function prepareRentalTarget(tab,r,rules,current,report,requireFilter=false){
 const order={...r,count:rules.count};
 // Count and model filters affect which rows the original site renders. Set them before checking stock.
 report("正在設定 "+r.region+" / "+r.model+"，"+rules.count+" 張顯卡…");
 let countReady=false,lastCountError=null;
 for(let i=0;i<12&&current();i++){
   try{const q=await call(tab.id,"rentalQuantity",order,"rental");if(!q.changed){countReady=true;break;}}
   catch(e){lastCountError=e;if(!/載入|張數未確認/.test(e.message))throw e;}
   await pause(i<4?250:500);
 }
 if(!current())return null;
 if(!countReady)throw lastCountError||Error("原站 GPU 張數尚未完成設定，未承租。");
 let modelReady=false,modelReason="";
 for(let i=0;i<24&&current();i++){
   const q=await call(tab.id,"rentalModel",order,"rental");
   if(q.state==="ready"){modelReady=true;break;}
   if(q.state==="manual"){modelReason=q.reason;break;}
   await pause(i<4?200:350);
 }
 if(!current())return null;
 if(requireFilter&&!modelReady)return {state:"loading",reason:modelReason||"原站指定地區或型號清單尚未完成載入。"};
 report("正在核對原站 "+r.machine+" 的最新庫存及價格…");
 let last=null,stable=0,scrolls=0,previous="",scrollEnded=false;
 for(let i=0;i<22&&current();i++){
   const probe=await call(tab.id,"rentalProbe",order,"rental");
   if(!current())return null;
   const sig=JSON.stringify([probe.state,probe.row?.machine,probe.row?.model,probe.row?.price,probe.row?.free]);
   stable=sig===previous?stable+1:1;previous=sig;last=probe;
   if(probe.state==="ready"&&stable>=(probe.stockConflict?3:2)){
     // Preserve the exact selected machine/model, but use its freshly displayed price.
     const fresh=probe.row;
     if(!candidates([fresh],rules).length){
       const reason=rules.max!==null&&Number.isFinite(rules.max)&&fresh.price>rules.max?"原站新價格 ¥"+fresh.price.toFixed(2)+"/小時，超過你設定的每卡價格上限。":"原站目前規格不符合你選擇的條件。";
       return {state:"conditions",reason};
     }
     return {state:"ready",order:{...fresh,count:rules.count},changedPrice:Math.abs(fresh.price-r.price)>0.000001};
   }
   // A recognized host with fewer cards is not the same as a missing or partially rendered row.
   if(probe.state==="insufficient"&&stable>=3&&i>=4)return {state:"insufficient",reason:"這台主機現在只有 "+probe.row.free+" 張空卡，需要 "+rules.count+" 張。"};
   if(probe.state==="ambiguous"||probe.state==="billing")return {state:probe.state,reason:probe.reason};
   if(probe.state==="missing"&&i>=4&&stable>=2&&!scrollEnded&&scrolls<8){
     const step=await call(tab.id,"rentalScroll",order,"rental");scrolls++;
     if(step.state==="moved"){stable=0;previous="";await pause(400);continue;}
     if(step.state==="end"||step.state==="unavailable")scrollEnded=true;
   }
   if(i<21)await pause(i<5?250:400);
 }
 if(!current())return null;
 if(last?.state==="insufficient")return {state:"insufficient",reason:"這台主機現在只有 "+last.row.free+" 張空卡，需要 "+rules.count+" 張。"};
 if(last?.state==="missing")return {state:"missing",reason:"原站目前未顯示 "+r.machine+"（"+r.model+"）；可能已租走或清單尚未顯示完整。"+(!modelReady&&modelReason?" "+modelReason+"。":"")};
 return {state:"loading",reason:"原站主機資料仍未穩定載入，尚未確認庫存。"};
}
async function focusRental(r,rules,feedback=()=>{},showHandoff=()=>{}){
 const report=message=>{status(message);feedback(message);};
 let handedOff=false;const handoff=()=>{handedOff=true;rentalHandoffId=tab?.id??marketTabId;rentalHandoff();showHandoff();};
 const key=rentalKey(r);
 if((rentalFullUntil.get(key)||0)>Date.now()){report("原站剛回覆這台主機已滿租，暫略 60 秒，請選其他主機。");return;}
 if((rentalRecheckUntil.get(key)||0)>Date.now()){report("這台主機剛重新核對尚未確認可租，暫略 20 秒，請選其他主機。");return;}
 if(rentalAttempted.has(key)){report("這台主機已送出過承租要求，請先確認 AutoDL 主機清單，再重新搜尋。");return;}
 if(rentalInProgress){report("正在準備另一台主機，請稍候。");return;}
 const continuous=watchMode==="continuous"&&!!timer,separate=true,preferExisting=!busy;
 rentalInProgress=true;rentalAutoPaused=true;if(!continuous)stopWatch();const epoch=++scanEpoch;busy=true;$c("cloudStop").disabled=false;
 let tab=null,submitted=false;
 const markFull=()=>{submitted=false;rentalAttempted.delete(key);rentalFullUntil.set(key,Date.now()+60000);report("原站回覆：這台主機已滿租，請選其他主機。暫時略過 60 秒，不會重複送出。");};
 report("正在準備承租： "+r.region+" / "+r.machine+"，讀取最新庫存及價格…");
 try{
   tab=await takeRentalTab(preferExisting);if(epoch!==scanEpoch)return;
   const current=()=>epoch===scanEpoch&&mode==="rental";
   const prepared=await readWithRecovery(tab,"rental",current,async t=>{const nav=t.ntmNew?null:await refreshReadTab(t,"rental",current);const initial=await readSource(t,"rental",epoch,nav);if(!initial||!current())return null;return scanRegions(t,[r.region],current,()=>report("正在定位 "+r.region+" / "+r.machine+"…"),()=>{},initial);},()=>report("原站分頁已關閉，正在重新讀取主機資料…"),false);
   tab=prepared.tab;const d=prepared.data;
   if(!d||epoch!==scanEpoch)return;
   // The first scan is only to establish the original region; it does not decide whether the host is still rentable.
   // Even a partial initial list must not prevent targeted lookup. The next step requires the exact region and hourly billing.
   const requireFilter=!!(d.coverage?.length&&d.coverage.every(c=>c.state==="failed"||c.state==="not-scanned"));
   let target=await prepareRentalTarget(tab,r,rules,current,report,requireFilter);
   if(!target||!current())return;
   if(target.state!=="ready"){
     if(continuous&&["insufficient","missing"].includes(target.state))rentalRecheckUntil.set(key,Date.now()+20000);
     if(!continuous||!["insufficient","missing","conditions"].includes(target.state))handoff();
     report("尚未承租："+target.reason+(handedOff?" 可按「開啟本次租用頁」查看。":""));return;
   }
   let order=target.order;
   if(target.changedPrice)report("原站價格已更新：¥"+r.price.toFixed(2)+" → ¥"+order.price.toFixed(2)+"/小時；稍後會請你確認最新費用。");
   report("正在選取原站 "+r.machine+" 的單選按鈕…");
   let chosen=false,lastSelectionError=null;
   for(let i=0;i<6&&current();i++){
     try{await call(tab.id,"prepareRental",order,"rental");chosen=true;break;}
     catch(e){
       lastSelectionError=e;
       if(/每卡價格已變更/.test(e.message)){
         target=await prepareRentalTarget(tab,r,rules,current,report,requireFilter);
         if(!target||!current())return;if(target.state!=="ready")throw Error(target.reason);order=target.order;
       }else if(!/尚在載入|張數未確認|未選取|目前清單未能唯一確認/.test(e.message))throw e;
       await pause(500);
     }
   }
   if(!current())return;if(!chosen)throw lastSelectionError||Error("未能選取原站主機");
   await pause(1000);if(epoch!==scanEpoch)return;
   report("正在確認 Sakura 鏡像…");
   for(let i=0;i<9;i++){const img=await call(tab.id,"rentalImage",order,"rental");if(img.ready||img.manual)break;await pause(850);if(epoch!==scanEpoch)return;}
   report("正在讀取原站底部費用及建立並開機按鈕…");
   let result;
   for(let i=0;i<5&&current();i++){result=await call(tab.id,"rentalQuote",order,"rental");if(!result.manual||!/按鈕尚未可用|底部配置費用/.test(result.reason||""))break;await pause(700);}
   if(!current())return;if(!result)throw Error("未取得原站報價");
   if(epoch!==scanEpoch)return;
   if(result.manual){const outcome=await call(tab.id,"rentalOutcome",null,"rental").catch(()=>null);if(!current())return;if(outcome?.full){markFull();return;}handoff();report("已選取主機及張數。"+result.reason+" 尚未付費。可按「開啟本次租用頁」完成。");return;}
   const q=result.quote;
   report("已取得最新費用，請確認承租視窗。");
   if(!confirm("承租 AutoDL "+r.region+" / "+r.machine+"\n"+r.model+" × "+rules.count+" 張\n"+(Math.abs(order.price-r.price)>0.000001?"每卡價格已由 ¥"+r.price.toFixed(2)+" 改為 ¥"+order.price.toFixed(2)+"/小時\n":"")+"每小時 ¥"+q.hourly.toFixed(2)+"；每日另收 ¥"+q.daily.toFixed(2)+"\n帳戶餘額 ¥"+q.balance.toFixed(2)+"\n鏡像："+q.image+"\n確定建立並開機？開機後將開始計費。")){report("已取消承租，未送出。");return;}
   if(epoch!==scanEpoch)return;
   // A failed/unknown response after dispatch is never retried automatically.
   report("已確認價格，正在送出承租要求（只送出一次）…");submitted=true;rentalAttempted.add(key);const sent=await call(tab.id,"submitRental",{...order,quote:q},"rental");
   if(sent.full){markFull();return;}
   if(!sent.submitted){submitted=false;rentalAttempted.delete(key);handoff();report("未送出承租："+(sent.reason||"原站狀態已改變"));return;}
   // Exact fresh full-rental notification is a confirmed rejection, never retry payment automatically.
   for(let i=0;i<20&&current();i++){
     let outcome;try{outcome=await call(tab.id,"rentalOutcome",null,"rental");}catch{break;}
     if(!current())return;
     if(outcome.full){markFull();return;}
     await pause(300);
   }
   if(!current())return;
   handoff();report("已送出一次建立並開機要求。請到「我的主機」更新確認；若原站需要確認，可按「開啟本次租用頁」。");
 }catch(e){if(epoch===scanEpoch){if(tab&&!submitted){const outcome=await call(tab.id,"rentalOutcome",null,"rental").catch(()=>null);if(epoch!==scanEpoch)return;if(outcome?.full){markFull();return;}}if(tab&&(!continuous||submitted))handoff();report((submitted?"承租結果未確認，請先檢查原站主機清單，勿重複送出：":"尚未承租：")+e.message);}}finally{if(separate&&tab&&!handedOff&&!submitted)await chrome.tabs.remove(tab.id).catch(()=>{});else if(tab&&typeof chrome.tabs.update==="function")await chrome.tabs.update(tab.id,{autoDiscardable:true}).catch(()=>{});rentalInProgress=false;if(epoch===scanEpoch){busy=false;$c("cloudStop").disabled=!timer;if(continuous&&timer)status($c("cloudStatus").textContent+"；持續搜尋將於下一輪自動繼續。");}else if(!submitted)feedback("已停止準備承租，未送出訂單。");else feedback("承租結果未確認，請先檢查主機清單，勿重複送出。");}
}
function render(data,id,cached=false,rules=null){
 if(data.kind!==mode)return;lastSource=id;if(!cached)lastReadAt=Date.now();const stamp=data.observedAt||(!cached?Date.now():0);$c("cloudFreshness").textContent=(cached?"上次資料（非即時）":"原站已讀取")+" · "+(stamp?new Date(stamp).toLocaleTimeString("zh-TW"):"時間未記錄")+" · 資料來源：AutoDL 網頁";const box=$c("cloudRows");box.replaceChildren();
 if(data.kind==="instances"){
   const running=data.rows.filter(r=>r.power?.kind==="running").length;
   $c("homeCloud").textContent=data.rows.length?running+" 台已開機 / "+data.rows.length+" 台（本頁）":data.empty?"目前沒有主機":"未讀到主機";
   $c("homeCloudTime").textContent=(stamp?new Date(stamp):new Date()).toLocaleTimeString("zh-TW")+(cached?"（上次）":"");
 }
 if(Number.isFinite(data.balance)&&!cached&&!walletTimer)showBalance(data.balance,"原站頁面");
 else if(!lastBalance)$c("cloudBalance").textContent="此頁沒有可辨識的餘額；請開啟 AutoDL 帳戶餘額頁。";
 if(data.kind==="instances"){
   const ordered=orderedHosts(data.rows);
   for(const r of ordered){
     const power=r.power||{},ready=power.available==="available",short=power.available==="insufficient",unresolved=hostPending.get(r.id);
     const {row,head}=cloudCard(r.name,r.id&&r.id!==r.name?r.id:"");
     if(power.kind==="running")row.classList.add("cloud-running");
     else if(ready&&power.kind==="stopped")row.classList.add("cloud-host-ready");
     if(unresolved)head.append(badge(pendingHostLabel(unresolved),"warn"));
     head.append(badge(power.kind==="running"?"運行中":power.kind==="stopped"?"已關機":r.state||"狀態未知",power.kind==="running"?"running":power.kind==="pending"?"warn":"neutral"));
     const facts=cell("");facts.className="cloud-facts";facts.append(fact("顯卡",r.gpu||"未顯示"),fact("地區／主機",r.region||"未顯示"));
     if(r.price!==null)facts.append(fact("價格","¥"+r.price.toFixed(2)+"/小時"));
     if(r.billing)facts.append(fact("計費方式",r.billing));if(r.health)facts.append(fact("健康狀態",r.health));if(r.disk)facts.append(fact("磁碟使用",r.disk));if(r.releaseTime)facts.append(fact("原站釋放／停機時間",r.releaseTime));
     if(power.kind==="stopped"){const av=badge(ready?"GPU 充足，可嘗試開機":short?"GPU 不足":"GPU 存量未確認",ready?"available":short?"bad":"neutral");row.append(av);if(power.required!==null&&power.free!==null)facts.append(fact("可用／需要 GPU",power.free+" / "+power.required+" 張"))}
     row.append(facts);
     const a=cell("");a.className="cloud-card-actions";
     if(power.mode){const b=button(power.mode==="on"?"AutoDL 開機":"AutoDL 關機",()=>powerHost(id,r));b.className=power.mode==="on"?"primary":"cloud-danger";b.disabled=!r.id||short&&power.mode==="on"||pendingPower.has(r.id)||!!unresolved;a.append(b)}
     if(power.kind==="stopped"){const release=button("釋放實例",()=>releaseHost(id,r));release.className="cloud-danger";release.disabled=!r.id||pendingPower.has(r.id)||!!unresolved;a.append(release);}
     if(unresolved){if(unresolved.lastReason){const detail=cell(unresolved.lastReason);detail.className="muted";row.append(detail);}a.append(button("繼續處理",()=>resumeHostOperation(r)),button("查看本次原站",()=>openHostOperation(r)),button("解除等待",()=>clearHostOperation(r)));}
     else a.append(button("到原站查看",async()=>{const tid=await hostSource(id,r);await call(tid,"locate",r);await chrome.tabs.update(tid,{active:true});}));
     if(power.kind==="stopped")a.append(button("查看 GPU 存量",async()=>{const tid=await hostSource(id,r);const d=await call(tid,"gpuDetail",r);await chrome.tabs.update(tid,{active:true});status(d.clicked?"已開啟原站主機資料，請查看 GPU 空閒情況。":"已定位主機，請點原站實例名稱查看 GPU 空閒情況。")}));
     if(power.mode&&!power.canPower){const hint=cell("按下後將重新核對原站操作是否可用。");hint.className="muted";row.append(hint)}
     row.append(a);
     const conn=cell("");conn.className="cloud-card-actions cloud-connection";
     const importButton=button("帶入本機連線",()=>importRunningHost(id,r,false));
     importButton.className="primary";importButton.disabled=power.kind!=="running";conn.append(importButton);
     conn.append(button("開啟 JupyterLab",async()=>{const tid=await hostSource(id,r);const d=await call(tid,"jupyter",r);if(d.url){await chrome.tabs.create({url:d.url});status("已開啟這台主機的 JupyterLab。")}else{await chrome.tabs.update(tid,{active:true});status(d.manual?"已定位主機，請在原站點 JupyterLab。":"已按原站 JupyterLab，請查看是否開啟新分頁。")}}));row.append(conn,managementSection(r,id));box.append(row);
   }
   for(const op of hostPending.values())if(!data.rows.some(r=>r.id===op.id)){const {row,head}=cloudCard(op.name,op.id);head.append(badge(pendingHostLabel(op),"warn"));row.append(cell("這台主機已不在目前清單，請確認原站結果。"),button("繼續處理",()=>resumeHostOperation(op)),button("查看本次原站",()=>openHostOperation(op)),button("解除等待",()=>clearHostOperation(op)));box.append(row);}
 }else{
   lastRental=data;renderChoices(data);
   if(!rules){box.append(cell("請先選擇搜尋條件。"));return;}
   const list=availableCandidates(data.rows,rules),stocks=filterStock(data.stocks||[],rules);
   if(data.coverage?.length){const overview=cell("");overview.className="cloud-stock-grid";
     for(const c of data.coverage.filter(x=>!rules.regions.length||rules.regions.includes(canonicalRegion(x.region)))){const d=document.createElement("details"),sm=document.createElement("summary");d.className="cloud-card";const st=stocks.filter(x=>x.region===c.region);sm.textContent=c.region+" · "+(c.state==="read"?"符合條件 "+list.filter(x=>x.region===c.region).length+" 台":c.state==="partial"?"僅存量":c.state==="failed"?"讀取失敗":"尚未搜尋")+(c.at?" · "+c.at:"");d.append(sm);
       if(c.reason)d.append(cell(c.reason));
       for(const x of st)d.append(fact(x.model,x.free+" / "+x.total+" 張"));
       if(!st.length&&c.state==="read")d.append(cell("沒有讀到已選型號的總存量。"));overview.append(d);
     }box.append(overview);}
   else if(stocks.length){const stockGroup=cell("");stockGroup.className="cloud-stock-grid";for(const st of stocks){const e=fact(st.model,st.free+" / "+st.total+" 張");e.classList.add("cloud-stock");stockGroup.append(e)}box.append(stockGroup)}
   if(!list.length)box.append(cell("已讀取的主機內沒有符合目前條件的可租候選；失敗地區不計入。"));
   for(const r of list.slice(0,100)){const enough=r.free>=rules.count,{row,head}=cloudCard(r.model,[r.region,r.machine].filter(Boolean).join(" / "));if(enough)row.classList.add("cloud-ready");head.append(badge(cached?"上次庫存，需重查":enough?"原站顯示有空卡":"GPU 不足",cached?"warn":enough?"good":"bad"));const f=cell("");f.className="cloud-facts";f.append(fact("空閒 GPU",r.free+" 張"),fact("每卡／小時","¥"+r.price.toFixed(2)),fact("選定張數每小時","¥"+(r.price*rules.count).toFixed(2)),fact("顯卡記憶體",r.vram?r.vram+" GB":"未顯示"));row.append(f);if(r.specs){const details=document.createElement("details"),summary=document.createElement("summary");summary.textContent="其他硬體規格";details.append(summary);for(const spec of r.specs.split(" · "))details.append(cell(spec));row.append(details)}if(r.region&&r.machine){
       const message=cell("");message.className="status";message.hidden=true;message.setAttribute("role","status");
       const open=button("開啟本次租用頁",()=>$c("cloudRentalPage").onclick());open.hidden=true;
       const rent=button("租用這台主機",()=>focusRental(r,rules,text=>{message.hidden=false;message.textContent=text;},()=>{open.hidden=false;}));rent.className="primary";
       row.append(rent,message,open);
     }box.append(row);}
   if(list.length>100)box.append(cell("符合條件 "+list.length+" 筆，目前顯示前 100 筆；請縮小條件。"));

   $c("cloudBudget").textContent="符合條件 "+list.length+" 筆 · "+funds(data.balance,rules).message;
 }
 if(!box.children.length)box.append(cell(data.empty?"原站已確認此頁沒有主機。":data.rows.length?"沒有符合目前搜尋條件的項目。":"未辨識到符合格式的清單。請確認已登入、原站已載入，或自行切換原站頁碼／地區。"));
 $c("cloudHeaders").textContent="來源："+kindLabel(data.kind)+" "+paths[data.kind]+"\n表格／欄位數："+JSON.stringify(data.layout||{})+"\n"+(data.headers.map(h=>h.join("｜")).join("\n")||"目前沒有辨識到表格欄位。");
}
let lastRental=null,lastBalance=null,balanceBusy=false,lastSearch=null;
function rulesSafe(){try{return readRules()}catch{return null}}
function rulesIdentity(r){return JSON.stringify({...r,models:[...r.models].sort(),regions:[...r.regions].sort()});}
function restoreSearch(){
 if(!lastSearch)return false;
 try{
   const rules=readRules();
   if(rulesIdentity(rules)!==rulesIdentity(lastSearch.rules))return false;
   render(lastSearch.data,null,true,rules);
   status("上次搜尋結果 · "+new Date(lastSearch.at).toLocaleString("zh-TW")+"；承租時會重新核對庫存及價格。");
   return true;
 }catch{return false;}
}
function searchFields(){return Object.fromEntries(ids.map(k=>[k,$c("cloud_"+k).value]));}
let filterEdited=false;
function rememberFilters(){filterEdited=true;chrome.storage.local.set({autodlCurrentRules:searchFields()}).catch(()=>{});}
function saveSearch(data,rules){
 lastSearch={data,rules,at:Date.now(),fields:searchFields()};
 chrome.storage.local.set({autodlLastSearch:lastSearch,autodlCurrentRules:searchFields()}).catch(()=>{});
}
function chosenValues(field){return $c("cloud_"+field).value.split(/[,，\n]+/).map(x=>x.trim()).filter(Boolean);}
function choiceKey(field,v){return field==="regions"?canonicalRegion(v):modelKey(v);}
function choiceValues(field,data){
 const regions=regionTargets($c("cloud_regions").value);
 const values=field==="regions"?allRegions:modelOptions($c("cloud_regions").value,(data.stocks||[]).filter(x=>!x.region||regions.includes(x.region)),(data.rows||[]).filter(x=>!x.region||regions.includes(x.region)));
 return [...new Map([...values,...chosenValues(field)].map(v=>[choiceKey(field,v),field==="regions"?regionName(v):v])).values()];
}
function filtersChanged(){
 rememberFilters();
 if(mode!=="rental")return;
 if(timer||busy||watchMode)stopWatch();else scanEpoch++;
 if(lastSearch){try{if(rulesIdentity(readRules())===rulesIdentity(lastSearch.rules)){restoreSearch();return;}}catch{}}
 lastSearch=null;chrome.storage.local.remove("autodlLastSearch").catch(()=>{});
 $c("cloudRows").replaceChildren();$c("cloudBudget").textContent="";
 status("搜尋條件已變更，請按「開始搜尋」。");
}
function selectAll(field){
 $c("cloud_"+field).value=choiceValues(field,lastRental||{rows:[],stocks:[]}).join(", ");
 filtersChanged();renderChoices(lastRental||{rows:[],stocks:[]});
}
function renderChoices(data){
 for(const [id,field] of [["cloudModelChoices","models"],["cloudRegionChoices","regions"]]){
   const box=$c(id),input=$c("cloud_"+field),selected=new Set(chosenValues(field).map(v=>choiceKey(field,v)));
   const all=choiceValues(field,data);box.replaceChildren();
   for(const v of all){const label=document.createElement("label"),cb=document.createElement("input");label.className="check";cb.type="checkbox";cb.checked=selected.has(choiceKey(field,v));cb.onchange=()=>{const current=chosenValues(field).filter(x=>choiceKey(field,x)!==choiceKey(field,v));if(cb.checked)current.push(v);input.value=current.join(", ");filtersChanged();renderChoices(lastRental||{rows:[],stocks:[]});};label.append(cb,document.createTextNode(v));box.append(label);}
 }
}
function showBalance(amount,source){
 if(!Number.isFinite(amount))return;
 lastBalance={amount,source,at:new Date()};
 $c("homeBalance").textContent="¥"+amount.toFixed(2);
 $c("homeBalanceTime").textContent=source+" · "+lastBalance.at.toLocaleTimeString("zh-TW");
 $c("cloudBalance").textContent="餘額 ¥"+amount.toFixed(2)+" · "+source+" · "+lastBalance.at.toLocaleTimeString("zh-TW");
 const threshold=Number($c("cloud_reserve").value);
 if(Number.isFinite(threshold)&&threshold>=0){if(amount<threshold&&!lowAlert){notify("AutoDL 餘額過低","餘額 ¥"+amount.toFixed(2)+"，低於保留金額 ¥"+threshold.toFixed(2));lowAlert=true;}else if(amount>=threshold)lowAlert=false;}
}
function balanceUnavailable(message){
 const prefix=lastBalance?"上次讀取 "+lastBalance.at.toLocaleTimeString("zh-TW")+" · ":"";
 if(!lastBalance)$c("homeBalance").textContent="尚未讀到餘額";
 $c("homeBalanceTime").textContent=prefix+message;
 $c("cloudBalance").textContent=(lastBalance?"上次餘額 ¥"+lastBalance.amount.toFixed(2)+" · ":"")+prefix+message;
}
async function readBalance(open=false){
 if(balanceBusy)return;balanceBusy=true;
 try{
   if($c("cloudWalletToken").value.trim()&&walletTimer){await checkWallet();return;}
   if(open&&!busy&&!rentalInProgress&&!pendingPower.size){
     try{const epoch=scanEpoch,t=await marketTab(),current=()=>epoch===scanEpoch&&!busy&&!rentalInProgress&&!pendingPower.size;
       const d=await readWithRecovery(t,"rental",current,async tab=>{const after=await refreshReadTab(tab,"rental",current);return current()?await readSource(tab,"rental",epoch,after):null;},()=>{},true,()=>marketTab(true));
       if(current()&&Number.isFinite(d.data?.balance)){showBalance(d.data.balance,"AutoDL 最新租用頁");return;}
       balanceUnavailable("最新租用頁未讀到餘額，請確認原站或使用官方 Token");return;
     }catch(e){balanceUnavailable("餘額未更新："+e.message);return;}
   }
   let tabs=(await autodlTabs()).filter(t=>{try{return /^\/(?:console|create|recharge|finance|wallet)(?:\/|$)/.test(new URL(t.url).pathname)}catch{return false}});
   if(!tabs.length&&!open){balanceUnavailable("原站分頁已關閉；按「更新餘額」可在背景重新開啟");return;}
   const have=[];
   for(const t of tabs){try{const [r]=await within(chrome.scripting.executeScript({target:{tabId:t.id},func:cloudPage,args:["balance",null]}),4000,"餘額讀取逾時","SOURCE_TIMEOUT");if(Number.isFinite(r?.result?.balance))have.push(r.result.balance)}catch{}}
   if(!have.length&&open){
     const t=await sourceTab("rental",true,false);
     try{const data=await readSource(t,"rental",scanEpoch);if(Number.isFinite(data?.balance))have.push(data.balance);}catch(e){balanceUnavailable("餘額未更新："+e.message);return;}
   }
   const unique=[...new Set(have)];
   if(unique.length===1){if(!lastBalance)showBalance(unique[0],"AutoDL 已開啟頁面（可能非即時）");}
   else balanceUnavailable(unique.length>1?"不同分頁顯示不同餘額，請保留最新餘額頁":"原站未顯示餘額，可按「更新餘額」重讀或使用官方 Token");
 }catch{balanceUnavailable("讀取失敗，請確認 AutoDL 已登入")}
 finally{balanceBusy=false;}
}
function stopWatch(message){watchSerial++;scanEpoch++;busy=false;clearInterval(timer);timer=null;watchRules=null;watchMode="";sourceId=null;$c("cloudWatch").disabled=false;$c("cloudContinuous").disabled=false;$c("cloudStop").disabled=true;if(message)status(message)}
async function scan(watch=false,reload=false,open=true,automatic=false){
 if(watch&&!timer)return;
 if(busy||rentalInProgress||pendingPower.size||(typeof pendingCheckBusy!=="undefined"&&pendingCheckBusy)||(!watch&&watchMode)){if(!watch&&!automatic)status("搜尋或讀取進行中，請等候完成或先停止。");return;}
 const epoch=++scanEpoch,kind=watch?"rental":mode,serial=watchSerial,continuous=watch&&watchMode==="continuous";if(!automatic)loginBlocked.delete(kind);busy=true;
 try{
   const rules=kind==="rental"?(watch?watchRules:readRules()):null;
   if(kind==="rental"&&!watch&&!automatic&&!rentalInProgress){rentalAttempted.clear();rentalAutoPaused=false;$c("cloudRentalPage").hidden=true;}
   let tab=kind==="rental"?await marketTab():open?await instanceTab():await sourceTab(kind,false);
   if(epoch!==scanEpoch)return;
   if(!tab){status("尚未開啟 AutoDL "+kindLabel(kind)+"頁。按更新即可自動開啟。");return;}
   status("正在向 AutoDL 重新讀取"+kindLabel(kind)+"…");
   if(kind==="rental")$c("cloudStop").disabled=false;
   const targets=rules?regionTargets(rules.regions):[];
   const current=()=>epoch===scanEpoch&&mode===kind&&(!watch||serial===watchSerial);
   const result=await readWithRecovery(tab,kind,current,async t=>{
     // Every explicit or scheduled full scan obtains a new document, bypassing browser cache.
     const after=await refreshReadTab(t,kind,current);if(!current())return null;
     const initial=await readSource(t,kind,epoch,after);if(!initial||!current())return null;
     if(kind!=="rental")return initial;
     const data=await scanRegions(t,targets,current,(r,i,n)=>status((continuous?"持續搜尋 · 第 "+(watchRound+1)+" 輪 · ":"")+"搜尋 "+r+"（"+(i+1)+"/"+n+"）…"),(partial,done,total)=>{
       if(!current()||!partial.coverage.some(c=>c.state==="read"||c.state==="partial"))return;
       render(partial,t.id,false,rules);
       status("已搜尋 "+done+"/"+total+" 區 · 目前 "+availableCandidates(partial.rows,rules).length+" 台符合條件，可直接承租；其他地區繼續讀取。");
     },initial);
     if(data?.coverage?.length&&data.coverage.every(c=>c.state==="failed"||c.state==="not-scanned"))throw sourceError("所有地區都未確認資料，將重新開啟讀取頁");
     return data;
   },()=>status("AutoDL 讀取頁卡住，正在背景自動恢復（最多一次）…"),open,async(t,k)=>k==="rental"?await marketTab(true):await instanceTab(true));
   const d=result.data,id=result.tab.id;if(watch&&current())sourceId=id;
   if(!d||epoch!==scanEpoch||(watch&&serial!==watchSerial)||mode!==kind)return;
   if(kind==="rental"&&d.coverage?.length&&d.coverage.every(c=>c.state==="failed"||c.state==="not-scanned")){
     throw Error("這次未讀到任何地區；保留上次搜尋結果。"+(d.warnings?.length?" "+d.warnings[0]:""));
   }
   const reconciled=kind==="instances"?await reconcileHostPending(d,id,current):[];if(!current())return;
   render(d,id,false,rules);
   if(kind==="rental")saveSearch(d,rules);else{lastHostData=d;localHostPicker(d,id);}
   if(kind==="rental"&&!watch){status("搜尋完成：符合條件 "+availableCandidates(d.rows,rules).length+" 台；"+(d.coverage?d.coverage.filter(c=>c.state==="read").length+"/"+d.coverage.length+" 區讀到主機。":"")+(d.warnings?.length?" "+d.warnings.join("；"):""));return;}
   if(!watch){status((reconciled.length?reconciled.join("；")+"。":"")+(d.coverage?"跨區搜尋完成："+d.coverage.filter(c=>c.state==="read").length+"/"+d.coverage.length+" 區讀到主機；":"已讀取"+kindLabel(kind)+"：")+d.rows.length+" 筆"+(d.stocks?.length?"、"+d.stocks.length+" 種顯卡存量":"")+(d.warnings?.length?"；"+d.warnings.join("；"):"。"));return;}
   const f=funds(d.balance,watchRules), found=availableCandidates(d.rows,watchRules);$c("cloudBudget").textContent=f.message;
   if(f.level==="low"&&lastAlert!=="low"){notify("AutoDL 餘額提醒",f.message);lastAlert="low";}
   if(continuous){
     watchRound++;
     const keys=new Set(found.map(x=>JSON.stringify([x.region,x.machine,x.model])));
     const fresh=found.filter(x=>!watchSeen.has(JSON.stringify([x.region,x.machine,x.model])));
     watchSeen=keys;
     if(fresh.length)notify("AutoDL 有新的可租候選",fresh.length+" 台；原站仍可能已被租走，請以承租時重新核對為準。");
     status("持續搜尋中 · 第 "+watchRound+" 輪 · "+new Date().toLocaleTimeString("zh-TW")+" · 原站顯示 "+found.length+" 台符合條件；下一輪繼續，直到按停止搜尋。"+(d.warnings?.length?" 部分地區讀取不完整。":""));
     return;
   }
   if(found.length){rentalAutoPaused=true;status("找到 "+found.length+" 台符合條件的主機，請按「租用這台主機」。");notify("AutoDL 找到可租顯卡",found[0].region+" "+found[0].model+" ¥"+found[0].price+"/小時，請到原站確認。");stopWatch();return;}
   if(Date.now()>=deadline){rentalAutoPaused=true;stopWatch(d.rows.length?"已達等待時間，已讀取的資料內沒有符合條件的顯卡；部分地區可能未確認。":"已達等待時間，但未讀到原站顯卡明細，無法判斷庫存。");notify("AutoDL 等待結束","尚未找到符合條件的顯卡。");return;}
   status((d.rows.length?"持續查看顯卡清單":"原站顯卡明細尚未讀到")+"，剩餘 "+Math.ceil((deadline-Date.now())/60000)+" 分鐘；沒有自動送出訂單。");
 }catch(e){if(epoch===scanEpoch){if(kind==="rental"&&lastSearch)render(lastSearch.data,null,true,rulesSafe());else if(kind==="instances"&&lastHostData)render(lastHostData,lastSource,true);if(e.code==="SOURCE_LOGIN")loginBlocked.add(kind);if(e.code==="SOURCE_LOGIN"&&watch){stopWatch("AutoDL 需要登入或頁面已改變，請開啟原站確認後再搜尋。");return;}if(continuous){status("持續搜尋中 · 本輪讀取失敗："+e.message+"；保留上次結果（非即時庫存），下一輪重試。");}else if(watch)stopWatch(e.message+"；已保留上次結果。");else status(e.message+"；已保留目前畫面。");}}finally{if(epoch===scanEpoch){busy=false;if(!timer)$c("cloudStop").disabled=!(mode==="rental"&&$c("cloudAutoRefresh").checked&&!rentalAutoPaused);}}
}
$c("cloudList").onclick=()=>{setMode("instances");scan()};
$c("cloudCreate").onclick=()=>{setMode("rental");if(!restoreSearch())status("選擇地區及顯卡條件，按「開始搜尋」。")};
$c("cloudRead").onclick=()=>{if(busy){status("正在讀取原站，本輪完成後會顯示結果。");return;}return timer?scan(true,true):scan();};
$c("cloudOpen").onclick=()=>{if(mode==="rental"&&(timer||busy||watchMode))stopWatch("已停止搜尋，切回原站。");(async()=>{if(mode==="instances"){await hostPendingReady;const item=[...hostPending.values()].at(-1);if(item){await openHostOperation(item);return;}}if(mode==="instances"&&lastHostAction!==null){const t=await boundedTabGet(lastHostAction).catch(()=>null);if(t&&pageKind(t.url)==="instances"){await chrome.tabs.update(t.id,{active:true});return;}}await sourceTab(mode,true,true)})().catch(e=>status(e.message))};
async function startWatch(type){
 if(busy||timer||watchMode||rentalInProgress){status("搜尋進行中，請先停止。");return;}
 let started=scanEpoch;try{
   const r=readRules();setMode("rental");started=scanEpoch;
   watchMode=type;$c("cloudWatch").disabled=true;$c("cloudContinuous").disabled=true;$c("cloudStop").disabled=false;
   status(type==="continuous"?"正在啟動持續搜尋（直到手動停止）…":"正在啟動限時搜尋…");
   watchSerial++;watchRules=r;sourceId=null;deadline=type==="continuous"?Infinity:Date.now()+r.minutes*60000;lastAlert="";watchRound=0;watchSeen=new Set();
   scanEpoch++;busy=false;timer=setInterval(()=>scan(true,true),10000);await scan(true,type==="continuous");
 }catch(e){if(started===scanEpoch)stopWatch(e.message)}
}
$c("cloudWatch").onclick=()=>startWatch("until-found");
$c("cloudContinuous").onclick=()=>startWatch("continuous");
$c("cloudStop").onclick=()=>{rentalAutoPaused=true;stopWatch(rentalInProgress?"已停止準備；若已送出訂單請先核對主機清單。":"已停止搜尋與自動更新。")};
$c("cloudSave").onclick=async()=>{try{readRules();await chrome.storage.local.set({autodlRules:searchFields()});status("已儲存常用條件，下次可按「套用常用條件」。")}catch(e){status(e.message)}};
$c("cloudLoadSaved").onclick=async()=>{try{const {autodlRules:r}=await chrome.storage.local.get("autodlRules");if(!r){status("尚未儲存常用條件。");return;}for(const k of ids)if(r[k]!=null)$c("cloud_"+k).value=r[k];filtersChanged();renderChoices(lastRental||{rows:[],stocks:[]});status("已套用常用條件。");}catch(e){status(e.message)}};
chrome.storage.local.get(["autodlCurrentRules","autodlRules","autodlLastSearch"]).then(v=>{
 if(filterEdited)return;
 if(v.autodlLastSearch?.data?.kind==="rental"&&v.autodlLastSearch?.rules&&v.autodlLastSearch?.fields){lastSearch=v.autodlLastSearch;lastRental=lastSearch.data;}
 const fields=v.autodlCurrentRules??lastSearch?.fields??v.autodlRules;
 if(fields){for(const k of ids)if(fields[k]!=null)$c("cloud_"+k).value=fields[k];}
 else{$c("cloud_regions").value=allRegions.join(", ");$c("cloud_models").value=choiceValues("models",{rows:[],stocks:[]}).join(", ");}
 renderChoices(lastRental||{rows:[],stocks:[]});if(mode==="rental")restoreSearch();
}).catch(()=>{});
let walletTimer=null,walletBusy=false,walletEpoch=0;
async function checkWallet(){
 if(walletBusy)return;const token=$c("cloudWalletToken").value.trim(),epoch=walletEpoch;
 if(!token){$c("cloudWalletStatus").textContent="請填入 AutoDL 開發者 Token 才能讀取帳戶餘額。";return}
 walletBusy=true;
 try{
   const res=await fetch("https://api.autodl.com/api/v1/dev/wallet/balance",{method:"POST",headers:{Authorization:token,"Content-Type":"application/json"},body:"{}",cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10000)});
   if(!res.ok)throw Error("AutoDL 回覆 HTTP "+res.status);
   const d=await res.json(),raw=d?.data?.assets;
   if(d?.code!=="Success"||!Number.isSafeInteger(raw))throw Error("未取得 AutoDL 現金餘額");
   if(epoch!==walletEpoch)return;
   const amount=raw/1000;
   showBalance(amount,"官方餘額查詢");$c("cloudWalletStatus").textContent="帳戶現金餘額 ¥"+amount.toFixed(2)+" · "+new Date().toLocaleTimeString("zh-TW");
   
 }catch(e){if(epoch===walletEpoch){$c("cloudWalletStatus").textContent="餘額查詢未成功："+e.message;balanceUnavailable("官方查詢失敗")}}finally{walletBusy=false}
}
$c("cloudWalletCheck").onclick=checkWallet;
$c("cloudWalletWatch").onclick=()=>{if(!$c("cloudWalletToken").value.trim()){checkWallet();return;}if(walletTimer)return;walletTimer=setInterval(checkWallet,60000);$c("cloudWalletWatch").disabled=true;checkWallet()};
$c("cloudWalletStop").onclick=()=>{walletEpoch++;clearInterval(walletTimer);walletTimer=null;$c("cloudWalletToken").value="";$c("cloudWalletWatch").disabled=false;$c("cloudWalletStatus").textContent="已停止查詢，並清除本次 Token。"};
async function readOnOpen(){try{if(!timer&&!busy&&mode==="instances")await scan(false,false,true);await readBalance()}catch(e){status(e.message)}}
document.addEventListener("ntm-view",e=>{if(e.detail==="autodlCloud")readOnOpen();else if(e.detail==="autodlLocal"&&lastHostData&&!localHostRows.length)localHostPicker(lastHostData,hostTabId);});
$c("localReadHosts").onclick=refreshLocalHosts;
$c("localRunningHosts").onchange=()=>$c("localBringHost").disabled=!$c("localRunningHosts").value;
$c("localBringHost").onclick=async()=>{const r=localHostRows.find(x=>x.id===$c("localRunningHosts").value);if(!r)return;const b=$c("localBringHost");b.disabled=true;try{await importRunningHost(localHostSource,r,true);}finally{b.disabled=!$c("localRunningHosts").value;}};
let cloudWakeAt=0;
function cloudWake(){
 if(document.visibilityState!=="visible"||Date.now()-cloudWakeAt<2000)return;cloudWakeAt=Date.now();
 // A read already in progress has bounded browser calls; never clear a lock
 // or repeat a paid/mutating action just because the tab resumed.
 if(!busy&&!rentalInProgress&&!pendingPower.size&&Date.now()-lastReadAt>=10000){if(timer)scan(true,true);else if(autoRefreshAllowed())scan(false,false,true,true);}
 if(!walletTimer)readBalance();
}
document.addEventListener("visibilitychange",cloudWake);
for(const event of ["focus","pageshow","online"])globalThis.addEventListener?.(event,cloudWake);
if(!document.querySelector('[data-panel="autodlCloud"]').hidden)readOnOpen();
$c("homeBalanceRefresh").onclick=()=>{if($c("cloudWalletToken").value.trim())checkWallet();else readBalance(true)};
$c("cloudBalanceRefresh").onclick=$c("homeBalanceRefresh").onclick;
$c("cloudApply").onclick=()=>{try{readRules();setMode("rental");scan()}catch(e){status(e.message)}};
for(const k of ids)$c("cloud_"+k).addEventListener("input",()=>{filtersChanged();if(k==="models"||k==="regions")renderChoices(lastRental||{rows:[],stocks:[]})});
$c("cloudAllRegions").onclick=()=>selectAll("regions");
$c("cloudAllModels").onclick=()=>selectAll("models");
for(const [id,field] of [["cloudNoRegions","regions"],["cloudNoModels","models"]])$c(id).onclick=()=>{$c("cloud_"+field).value="";filtersChanged();renderChoices(lastRental||{rows:[],stocks:[]});};
$c("cloudBalancePage").onclick=()=>sourceTab("rental",true,true).catch(e=>status(e.message));
$c("cloudRentalPage").onclick=async()=>{try{const id=rentalHandoffId??marketTabId;const t=id===null?null:await boundedTabGet(id).catch(()=>null);if(!t||pageKind(t.url)!=="rental")throw Error("上次租用頁已關閉；請重新搜尋。");await chrome.tabs.update(t.id,{active:true});}catch(e){status(e.message)}};
globalThis.ntmCloudUpdateBlockers=()=>{
 const reasons=[];
 if(busy||rentalInProgress||pendingPower.size>0)reasons.push("AutoDL 主機操作尚未完成");
 if(timer||watchMode)reasons.push("AutoDL 正在持續尋找顯卡，請先停止搜尋");
 if(walletBusy)reasons.push("正在查詢 AutoDL 餘額");
 if(walletTimer||$c("cloudWalletToken").value)reasons.push("AutoDL 餘額監測或 Token 尚在使用，請在主機管理按「停止並清除 Token」（下次需重新輸入）");
 return reasons;
};
globalThis.ntmCloudBusy=()=>globalThis.ntmCloudUpdateBlockers().length>0;
let autoRefreshEdited=false;
$c("cloudAutoRefresh").onchange=()=>{
 autoRefreshEdited=true;chrome.storage.local.set({autodlAutoRefresh:$c("cloudAutoRefresh").checked}).catch(()=>{});
 if(mode==="rental"&&!timer){rentalAutoPaused=!$c("cloudAutoRefresh").checked;$c("cloudStop").disabled=rentalAutoPaused||!lastSearch;}
};
chrome.storage.local.get("autodlAutoRefresh").then(d=>{if(!autoRefreshEdited)$c("cloudAutoRefresh").checked=d.autodlAutoRefresh!==false;}).catch(()=>{});
function autoRefreshAllowed(){
 return !loginBlocked.has(mode)&&$c("cloudAutoRefresh").checked&&!document.querySelector('[data-panel="autodlCloud"]').hidden&&!busy&&!timer&&!rentalInProgress&&!pendingPower.size&&(mode==="instances"||!rentalAutoPaused&&!!lastSearch&&$c("cloudRentalPage").hidden);
}
setInterval(()=>{if(autoRefreshAllowed())scan(false,false,true,true);},30000);
let recoveringPending=false;
async function recoverPendingTick(){
 if(recoveringPending||busy||rentalInProgress||pendingPower.size||!hostPending.size)return;
 recoveringPending=true;
 try{const msgs=await reconcileHostPending(lastHostData,lastSource,()=>!busy&&!pendingPower.size);if(msgs.length&&mode==="instances"){
   status(msgs.join("；"));if(!busy)scan(false,false,true,true);
 }}finally{recoveringPending=false;}
}
setInterval(()=>recoverPendingTick().catch(()=>{}),5000);
document.addEventListener("visibilitychange",()=>{if(!document.hidden)recoverPendingTick().catch(()=>{});});
updateMode();renderChoices({rows:[],stocks:[]});readBalance();setInterval(()=>{if(!walletTimer)readBalance()},30000);
$c("cloudCopyDiagnostic").onclick=async()=>{try{const tabs=await autodlTabs();const routes=tabs.map(t=>{try{return new URL(t.url).pathname}catch{return "未知"}}).map(p=>p===paths.instances||p===paths.rental?p:"其他 AutoDL 頁面");await navigator.clipboard.writeText("NTM "+chrome.runtime.getManifest().version+"\n目前功能："+kindLabel(mode)+"\n原站分頁："+(routes.join("、")||"無")+"\n"+$c("cloudStatus").textContent+"\n欄位："+$c("cloudHeaders").textContent);status("已複製診斷欄位，可貼給我協助修正（不含密碼）。")}catch{status("無法複製，請展開下方欄位並手動複製。")}};

})();

