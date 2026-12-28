/* AutoDL ordinary-console bridge. No hidden APIs or paid DOM actions. */
(function(){
"use strict";
const ROOT="https://www.autodl.com", allowed=/^https:\/\/(?:www\.)?autodl\.com\/(?:console\/instance\/list|create)(?:[/?#]|$)/;
function validRules(r){
 const models=String(r.models||"").split(/[,，\n]+/).map(x=>x.trim().toUpperCase()).filter(Boolean);
 const regions=String(r.regions||"").split(/[,，\n]+/).map(x=>x.trim().toUpperCase()).filter(Boolean),vram=Number(r.vram||0);
 const max=Number(r.max),count=Number(r.count),minutes=Number(r.minutes),hours=Number(r.hours),reserve=Number(r.reserve);
 if(!Number.isFinite(vram)||vram<0||vram>1024||!String(r.max).trim()||!(max>0&&max<=10000)||!Number.isInteger(count)||count<1||count>20||!Number.isInteger(minutes)||minutes<1||minutes>180||!(hours>0&&hours<=168)||!Number.isFinite(reserve)||reserve<0)throw Error("請確認最高每卡時價、張數、顯卡記憶體、預計使用與等待時間。");
 return {models,regions,vram,max,count,minutes,hours,reserve,specs:String(r.specs||"").split(/[,，]+/).map(x=>x.trim().toUpperCase()).filter(Boolean),sort:r.sort==="stock"?"stock":"price"};
}
function candidates(rows,r){
 return rows.filter(x=>(!r.models.length||r.models.includes(x.model.toUpperCase()))&&(!(r.regions||[]).length||r.regions.includes(String(x.region||"").toUpperCase()))&&(!r.vram||(Number.isFinite(x.vram)&&x.vram>=r.vram))&&(!(r.specs||[]).length||r.specs.every(k=>String(x.specs||"").toUpperCase().includes(k)))&&Number.isFinite(x.price)&&x.price>0&&x.price<=r.max&&Number.isInteger(x.free)&&x.free>=r.count).sort((a,b)=>r.sort==="stock"?b.free-a.free||a.price-b.price:a.price-b.price||b.free-a.free);
}
function funds(balance,r,rate=0){
 if(!Number.isFinite(balance))return {level:"unknown",message:"尚未讀到餘額，請到 AutoDL 確認。"};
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
 const lines=e=>String(e?.innerText||e?.textContent||"").split(/\n+/).map(clean).filter(Boolean);
 const header=s=>clean(s).replace(/\s+/g,"").replace(/[（]/g,"(").replace(/[）]/g,")").replace(/[▲▼↑↓]/g,"");
 const columns=(cells,rx)=>cells.findIndex(x=>rx.test(header(x)));
 const value=(cells,i)=>i<0?"":text(cells[i]);
 const stock=s=>{const m=s.match(/^(\d+)\s*(?:\/\s*(\d+))?$/);return m&&(!m[2]||+m[1]<=+m[2])?Number(m[1]):null};
 const cost=s=>{const m=s.match(/^(?:[¥￥]\s*)?(\d+(?:\.\d+)?)\s*(?:元)?\s*\/(?:小时|小時|时|時|h)(?:\/卡)?$/i);return m?Number(m[1]):null};
 const currentPrice=e=>{if(!e)return null;const parts=lines(e);if(parts.length===1)return cost(parts[0]);const first=cost(parts[0]);if(first!==null&&parts.slice(1).every(x=>cost(x)!==null))return first;return null};
 const ssh=/\bssh\s+(?:-p\s+\d+\s+[\w.-]+@[\w.-]+|[\w.-]+@[\w.-]+\s+-p\s+\d+)\b/i;
 const out={kind:list?"instances":"rental",rows:[],stocks:[],balance:null,headers:[],warnings:[]};
 // Read the visible cash-balance label and amount, including split label/value layouts.
 const balanceLabel="(?:(?:我的|可用|当前|當前|账户|帐户|帳戶|帳戶現金|账户现金|可用现金|可用現金|现金|現金)[余餘][额額]|[余餘][额額])";
 const money="(?:[¥￥]\\s*)?(-?(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d{1,3})?)\\s*(?:元|CNY|RMB)?";
 const full=new RegExp("^"+balanceLabel+"\\s*(?:[（(]\\s*(?:元|人民币|人民幣)[）)])?\\s*[:：]?\\s*"+money+"(?:\\s*(?:充值|儲值|查看明细|查看明細))?$","i");
 const labelOnly=new RegExp("^"+balanceLabel+"\\s*(?:[（(]\\s*元[）)])?\\s*[:：]?$","i");
 const moneyOnly=new RegExp("^"+money+"$","i");
 const amounts=new Set();
 const explicit=t=>{const m=t.match(full);if(m){const n=Number(m[1].replace(/,/g,""));if(Number.isFinite(n))amounts.add(n)}};
 for(const e of document.querySelectorAll("span,div,label,p,strong,b,dt,dd,a,button,li,td,th,h1,h2,h3")){
   if(!visible(e))continue;
   const t=text(e);if(t.length>120)continue;explicit(t);
   if(!labelOnly.test(t))continue;
   const next=e.nextElementSibling;
   if(next&&visible(next)){const v=text(next),m=v.match(moneyOnly);if(m&&(/[¥￥元]|CNY|RMB/i.test(v)||!/^余额|^餘額/.test(t))){const n=Number(m[1].replace(/,/g,""));if(Number.isFinite(n))amounts.add(n)}}
   if(e.parentElement&&visible(e.parentElement))explicit(text(e.parentElement));
 }
 // Conflicting labels are not guessed, and missing balance is never converted to zero.
 if(amounts.size===1)out.balance=[...amounts][0];
 out.balanceReason=amounts.size>1?"找到不同餘額，請只保留目前帳戶的餘額頁":"原站此頁沒有可辨識的餘額";
 if(action==="balance")return {balance:out.balance,reason:out.balanceReason};
 const matched=[],seen=new Set();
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
 function matchHeaders(t,cells){
   const own=getHeaders(t);if(recognized(own))return own;
   const nearby=headerTables.filter(x=>x.h.length===cells.length&&x.t!==t&&
     ([t.closest?.(".el-table,.ant-table,.arco-table,.n-data-table"),x.t.closest?.(".el-table,.ant-table,.arco-table,.n-data-table")].every(Boolean)&&t.closest(".el-table,.ant-table,.arco-table,.n-data-table")===x.t.closest(".el-table,.ant-table,.arco-table,.n-data-table")
      ||(t.parentElement&&x.t.parentElement&&t.parentElement.parentElement===x.t.parentElement.parentElement)));
   if(nearby.length===1)return nearby[0].h;
   const compatible=headerTables.filter(x=>x.h.length===cells.length);return compatible.length===1?compatible[0].h:[];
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
     const r={name:n.find(x=>x!==siteRegion&&!x.includes(instanceId||"\u0000"))||instanceId||raw,state:stateText,gpu:lines(cells[gpu])[0]||"",region:siteRegion,price:currentPrice(cells[price]),id};
     const dedup=id||raw+"|"+stateText;if(seen.has(dedup))return;seen.add(dedup);matched.push({row:r,tr});out.rows.push(r);
   }else{
     const model=lines(cells[gpu])[0],p=currentPrice(cells[price]),f=stock(value(cells,free)),machine=columns(h,/^主机ID$|^主機ID$/i);
     const mem=lines(cells[gpu]).slice(1).join(" ").match(/\b(\d+(?:\.\d+)?)\s*(?:GB|GiB)\b/i)||model?.match(/[- ](\d+(?:\.\d+)?)\s*(?:GB|GiB)\b/i);
     const vram=mem?Number(mem[1]):null;
     if(!model||p===null||f===null)return;const machineName=value(cells,machine),k=machineName+"|"+model+"|"+p+"|"+f;if(machineName&&seen.has(k))return;seen.add(k);const specs=h.map((label,i)=>/CPU|内存|內存|记忆体|記憶體|RAM|硬盘|硬碟|驱动|驅動|CUDA|每GPU分配/i.test(label)?label+" "+value(cells,i):"").filter(Boolean).join(" · ");out.rows.push({model,price:p,free:f,region:value(cells,region),machine:machineName,vram,specs});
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
     if(!instanceId||!state||seen.has(instanceId))continue;
     const gpu=t.match(/(?:vGPU[-\w]+|RTX(?: PRO)? [\w-]+(?: Ti)?|GTX [\w-]+(?: Ti)?|A[0-9]+|H[0-9]+|V[0-9]+|CPU)\s*[*×]\s*\d+\s*卡/i)?.[0]||"";
     const region=t.match(/[\u4e00-\u9fffA-Z0-9]+[区區]\s*\/\s*[A-Z0-9]+[机機]/)?.[0]||"";
     const r={name:instanceId,id:instanceId,state:state[0],gpu,region,price:null};seen.add(instanceId);matched.push({row:r,tr});out.rows.push(r);
   }
 }
 out.layout={tables:tables.length,headerGroups:headerTables.length,ariaTables:document.querySelectorAll('[role="table"],[role="grid"]').length,visibleRows:document.querySelectorAll('tr,[role="row"],.el-table__row,.arco-table-tr,.ant-table-row,.n-data-table-tr').length};
 if(create){
   const unique=new Map();
   for(const label of document.querySelectorAll('label,[role="checkbox"],.el-checkbox__label,.ant-checkbox-wrapper')){
     if(!visible(label))continue;const m=text(label).match(/^([a-z][a-z0-9 ._-]{1,48})\s*[（(]\s*(\d+)\s*\/\s*(\d+)\s*[）)]$/i);
     if(m&&+m[2]<=+m[3])unique.set(m[1].trim(),{model:m[1].trim(),free:+m[2],total:+m[3]});
   }
   out.stocks=[...unique.values()];
 }
 if(!out.rows.length&&!out.stocks.length)out.warnings.push("尚未辨識到原站主機或顯卡清單，請確認已登入且頁面載入完成。");
 if(action==="locate"||action==="ssh"||action==="jupyter"){
   if(!list||!arg)return {error:"主機清單未開啟。"};
   const rows=matched.filter(x=>x.row.name===arg.name&&x.row.id===arg.id);
   if(rows.length!==1)return {error:"無法唯一確認是同一台主機，請重新讀取或直接在原站操作。"};
   const {tr}=rows[0];
   if(action==="locate"){tr.scrollIntoView?.({block:"center"});return {ok:true};}
   if(action==="jupyter"){
     const links=[...tr.querySelectorAll("a,button,[role=button]")].filter(x=>visible(x)&&/^JupyterLab$/i.test(text(x)));
     if(links.length!==1){tr.scrollIntoView?.({block:"center"});return {manual:true};}
     const href=links[0].getAttribute("href");
     if(href&&href!=="#"){try{const u=new URL(href,location.origin);if(u.protocol==="https:"&&!u.username&&!u.password)return {url:u.href}}catch{}}
     // For site-controlled JS actions, use the exact row link, not a guessed URL.
     links[0].click();return {clicked:true};
   }
   const commands=[...new Set((tr.innerText||"").split(/\n/).map(s=>s.trim().match(ssh)?.[0]).filter(Boolean))];
   // Never scrape hidden attributes, clipboard, or arbitrary password-like text.
   if(commands.length!==1)return {error:"AutoDL 已遮蔽登入指令。請點「到原站查看」，再按該主機的複製圖示；工具不會擅自讀取密碼。"};
   return {command:commands[0]};
 }
 return out;
}
if(typeof module!=="undefined"){module.exports={validRules,candidates,funds,cloudPage};return;}
const $c=id=>document.getElementById(id), status=s=>$c("cloudStatus").textContent=s;
let timer=null,deadline=0,watchRules=null,busy=false,sourceId=null,lastAlert="",lowAlert=false,watchSerial=0,watchReload=false;
const ids=["models","regions","vram","specs","sort","max","count","minutes","hours","reserve"];
const readRules=()=>validRules(Object.fromEntries(ids.map(k=>[k,$c("cloud_"+k).value])));
function notify(title,message){try{chrome.notifications.create({type:"basic",iconUrl:chrome.runtime.getURL("icons/ntm-128.png"),title,message});}catch{}}
async function tabList(){
 const ts=(await chrome.tabs.query({url:["https://www.autodl.com/*","https://autodl.com/*"]})).filter(t=>allowed.test(t.url||""));
 const sel=$c("cloudTabs"),old=sel.value;sel.replaceChildren(new Option("選擇 AutoDL 原站分頁",""));
 for(const t of ts)sel.append(new Option((new URL(t.url).pathname==="/create"?"租用新實例":"主機清單")+" · "+t.id,t.id));
 if(ts.some(t=>String(t.id)===old))sel.value=old;else if(ts.length)sel.value=String([...ts].sort((a,b)=>(b.lastAccessed||0)-(a.lastAccessed||0))[0].id);
}
async function call(id,action,arg){
 const t=await chrome.tabs.get(id);if(!allowed.test(t.url||""))throw Error("AutoDL 原站分頁已變更，請重新選擇。");
 const [r]=await chrome.scripting.executeScript({target:{tabId:id},func:cloudPage,args:[action,arg||null]});
 if(!r?.result||r.result.error)throw Error(r?.result?.error||"未能讀取 AutoDL 畫面");
 return r.result;
}
function button(label,fn){const b=document.createElement("button");b.textContent=label;b.onclick=async()=>{b.disabled=true;try{await fn()}catch(e){status(e.message)}finally{b.disabled=false}};return b;}
function cell(x){const e=document.createElement("div");e.textContent=x;return e}
function render(data,id,cached=false){
 const box=$c("cloudRows");box.replaceChildren();
 if(data.kind==="instances"){
   const running=data.rows.filter(r=>/^(运行中|運行中|运行|運行|已开机|已開機)$/.test(r.state.trim())).length;
   $c("homeCloud").textContent=data.rows.length?running+" 台已開機 / "+data.rows.length+" 台（本頁）":"未讀到主機";
   $c("homeCloudTime").textContent=new Date().toLocaleTimeString("zh-TW");
 }
 if(data.balance!==null&&!cached&&!walletTimer)showBalance(data.balance,"原站頁面");
 else if(!lastBalance)$c("cloudBalance").textContent="此頁沒有可辨識的餘額；請開啟 AutoDL 帳戶餘額頁。";
 if(data.kind==="instances"){
   for(const r of data.rows){const row=document.createElement("div");row.className="listrow";const info=cell(r.name+" · "+r.state+" · "+(r.gpu||"顯卡未顯示")+(r.region?" · "+r.region:""));const a=document.createElement("div");a.className="actions";
   a.append(button("到原站查看／開關機",async()=>{await call(id,"locate",r);await chrome.tabs.update(id,{active:true});}),button("帶入 SSH 到本機連線",async()=>{let d;try{d=await call(id,"ssh",r)}catch(e){if(!e.message.includes("遮蔽"))throw e;await call(id,"locate",r);await chrome.tabs.update(id,{active:true});status("原站遮蔽 SSH，已定位主機；請在原站複製指令與密碼。");return}view("autodlLocal");$("newSlot").click();$("name").value=r.name;$("command").value=d.command;if(r.price!==null)$("rate").value=r.price;preview();updatePasswordStatus();$("password").focus();setAction("已帶入主機指令，請確認連接埠並輸入本次密碼。","success")}));
   a.append(button("開啟 AutoDL JupyterLab",async()=>{const d=await call(id,"jupyter",r);if(d.url){await chrome.tabs.create({url:d.url});status("已開啟這台主機的 JupyterLab。")}else{await chrome.tabs.update(id,{active:true});status(d.manual?"已定位主機，請在原站點 JupyterLab。":"已按原站 JupyterLab，請查看是否開啟新分頁。")}}));
   row.append(info,a);box.append(row);}
 }else{
   lastRental=data;renderChoices(data);
   let rules;try{rules=readRules()}catch{}
   const list=rules?candidates(data.rows,rules):data.rows;
   for(const st of data.stocks||[]){const row=cell(st.model+" · 地區總存量 "+st.free+" / "+st.total+" 張（不是單台主機價格）");row.className="listrow";box.append(row);}
   for(const r of list){const row=cell(r.model+(r.vram?" · "+r.vram+" GB":"")+" · "+(r.machine||r.region||"目前選擇地區")+" · ¥"+r.price+"/小時/卡 · 可用 "+r.free+" 張"+(r.specs?" · "+r.specs:""));row.className="listrow";box.append(row);}
   if(rules)$c("cloudBudget").textContent="符合條件 "+list.length+" 筆 · "+funds(data.balance,rules).message;
 }
 if(!box.children.length)box.append(cell(data.rows.length?"沒有符合目前搜尋條件的項目。":"未辨識到符合格式的清單。請確認已登入、原站已載入，或自行切換原站頁碼／地區。"));
 $c("cloudHeaders").textContent="表格／欄位數："+JSON.stringify(data.layout||{})+"\n"+(data.headers.map(h=>h.join("｜")).join("\n")||"目前沒有辨識到表格欄位。");
}
let lastRental=null,lastBalance=null,balanceBusy=false;
function renderChoices(data){
 for(const [id,field,values] of [["cloudModelChoices","models",[...(data.stocks||[]).map(x=>x.model),...data.rows.map(x=>x.model)]],["cloudRegionChoices","regions",data.rows.map(x=>x.region).filter(Boolean)]]){
   const box=$c(id),input=$c("cloud_"+field),selected=new Set(input.value.split(/[,，\n]+/).map(x=>x.trim()).filter(Boolean));
   const all=[...new Set([...values,...selected])].sort();box.replaceChildren();
   for(const v of all){const label=document.createElement("label"),cb=document.createElement("input");label.className="check";cb.type="checkbox";cb.checked=[...selected].some(x=>x.toUpperCase()===v.toUpperCase());cb.onchange=()=>{const current=input.value.split(/[,，\n]+/).map(x=>x.trim()).filter(Boolean).filter(x=>x.toUpperCase()!==v.toUpperCase());if(cb.checked)current.push(v);input.value=current.join(", ");};label.append(cb,document.createTextNode(v));box.append(label);}
   if(!all.length)box.textContent=field==="regions"?"原站未在清單列出地區；請在租用頁切換地區，或留空。":"先開啟租用頁並按讀取，即可載入型號。";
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
async function readBalance(){
 if(balanceBusy)return;balanceBusy=true;
 try{
   if($c("cloudWalletToken").value.trim()&&walletTimer){await checkWallet();return;}
   const tabs=(await chrome.tabs.query({url:["https://www.autodl.com/*","https://autodl.com/*"]})).filter(t=>{try{return /^\/(?:console|create|recharge|finance|wallet)(?:\/|$)/.test(new URL(t.url).pathname)}catch{return false}});
   if(!tabs.length){balanceUnavailable("請先開啟 AutoDL 並登入");return;}
   const have=[];
   for(const t of tabs){try{const [r]=await chrome.scripting.executeScript({target:{tabId:t.id},func:cloudPage,args:["balance",null]});if(Number.isFinite(r?.result?.balance))have.push(r.result.balance)}catch{}}
   const unique=[...new Set(have)];
   if(unique.length===1)showBalance(unique[0],"AutoDL 頁面讀取");
   else balanceUnavailable(unique.length>1?"不同分頁顯示不同餘額，請保留最新餘額頁":"請開啟 AutoDL 的帳戶餘額／充值頁，或使用官方 Token");
 }catch{balanceUnavailable("讀取失敗，請確認 AutoDL 已登入")}
 finally{balanceBusy=false;}
}
function stopWatch(message){watchSerial++;clearInterval(timer);timer=null;watchRules=null;sourceId=null;$c("cloudWatch").disabled=false;$c("cloudStop").disabled=true;if(message)status(message)}
async function scan(watch=false,reload=false){
 if(busy)return;busy=true;const serial=watchSerial;
 try{if(!watch&&!$c("cloudTabs").value)await tabList();const id=watch?sourceId:Number($c("cloudTabs").value);if(!id)throw Error("請先開啟 AutoDL 官網的主機清單或租用頁，登入後再讀取。");
 if(watch&&reload&&watchReload){
   const t=await chrome.tabs.get(id);
   if(!allowed.test(t.url||"")||new URL(t.url).pathname.replace(/\/$/,"")!=="/create")throw Error("租用頁已變更，已停止搜尋。");
   await chrome.tabs.reload(id);
   for(let i=0;i<20;i++){await new Promise(r=>setTimeout(r,500));if(serial!==watchSerial)return;if((await chrome.tabs.get(id)).status==="complete")break;}
   await new Promise(r=>setTimeout(r,1000));if(serial!==watchSerial)return;
 }
 const d=await call(id,"read");if(watch&&serial!==watchSerial)return;render(d,id);
 if(!watch){status("已讀取 "+d.rows.length+" 筆主機資料"+(d.stocks?.length?"、"+d.stocks.length+" 種顯卡存量":"")+(d.warnings?.length?"；"+d.warnings.join("；"):"。"));return;}
 if(d.kind!=="rental")throw Error("等待搜尋僅能在租用新實例頁進行。");
 const f=funds(d.balance,watchRules), found=candidates(d.rows,watchRules);$c("cloudBudget").textContent=f.message;
 if(f.level==="low"&&lastAlert!=="low"){notify("AutoDL 餘額提醒",f.message);lastAlert="low";}
 if(found.length){status("找到 "+found.length+" 個符合條件的候選，請到原站核對價格、餘額及鏡像後租用。");notify("AutoDL 找到可租顯卡",found[0].model+" ¥"+found[0].price+"/小時，請到原站確認。");stopWatch();return}
 if(Date.now()>=deadline){stopWatch("已達等待時間，沒有找到符合條件的顯卡；未租用任何主機。");notify("AutoDL 等待結束","尚未找到符合條件的顯卡。");return}
 status("持續查看目前原站畫面，剩餘 "+Math.ceil((deadline-Date.now())/60000)+" 分鐘；未自動刷新或送出訂單。");
 }catch(e){if(watch)stopWatch(e.message);else status(e.message)}finally{busy=false}
}
$c("cloudList").onclick=()=>chrome.tabs.create({url:ROOT+"/console/instance/list"});
$c("cloudCreate").onclick=()=>chrome.tabs.create({url:ROOT+"/create"});
$c("cloudRefreshTabs").onclick=()=>tabList().catch(e=>status(e.message));
$c("cloudRead").onclick=()=>scan();
$c("cloudTabs").onchange=()=>scan();
$c("cloudOpen").onclick=async()=>{const id=Number($c("cloudTabs").value);if(id)await chrome.tabs.update(id,{active:true});else status("請先選擇原站分頁。")};
$c("cloudWatch").onclick=async()=>{try{const r=readRules(),id=Number($c("cloudTabs").value);if(!id)throw Error("請先選擇租用新實例頁。");const t=await chrome.tabs.get(id);if(!allowed.test(t.url)||new URL(t.url).pathname.replace(/\/$/,"")!=="/create")throw Error("請選擇租用新實例頁。");watchSerial++;watchRules=r;sourceId=id;deadline=Date.now()+r.minutes*60000;lastAlert="";$c("cloudWatch").disabled=true;$c("cloudStop").disabled=false;watchReload=$c("cloudAutoReload").checked;timer=setInterval(()=>scan(true,true),30000);await scan(true)}catch(e){stopWatch(e.message)}};
$c("cloudStop").onclick=()=>stopWatch("已停止等待，未租用任何主機。");
$c("cloudSave").onclick=async()=>{try{readRules();await chrome.storage.local.set({autodlRules:Object.fromEntries(ids.map(k=>[k,$c("cloud_"+k).value]))});status("已儲存搜尋條件。")}catch(e){status(e.message)}};
chrome.storage.local.get("autodlRules").then(v=>{for(const k of ids)if(v.autodlRules?.[k]!=null)$c("cloud_"+k).value=v.autodlRules[k]}).catch(()=>{});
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
async function readOnOpen(){try{await tabList();if(!timer&&$c("cloudTabs").value)await scan();await readBalance()}catch(e){status(e.message)}}
document.addEventListener("ntm-view",e=>{if(e.detail==="autodlCloud")readOnOpen()});
if(!document.querySelector('[data-panel="autodlCloud"]').hidden)readOnOpen();
$c("homeBalanceRefresh").onclick=()=>{if($c("cloudWalletToken").value.trim())checkWallet();else readBalance()};
$c("cloudBalanceRefresh").onclick=$c("homeBalanceRefresh").onclick;
$c("cloudApply").onclick=()=>{try{readRules();scan()}catch(e){status(e.message)}};
for(const k of ["models","regions"])$c("cloud_"+k).addEventListener("change",()=>{if(lastRental)renderChoices(lastRental)});
$c("cloudAllModels").onclick=()=>{$c("cloud_models").value="";if(lastRental)renderChoices(lastRental)};
$c("cloudBalancePage").onclick=()=>chrome.tabs.create({url:ROOT+"/console/instance/list"});
readBalance();setInterval(()=>{if(!walletTimer)readBalance()},30000);
$c("cloudCopyDiagnostic").onclick=async()=>{try{await navigator.clipboard.writeText("NTM "+chrome.runtime.getManifest().version+"\n"+$c("cloudStatus").textContent+"\n欄位："+$c("cloudHeaders").textContent);status("已複製診斷欄位，可貼給我協助修正（不含密碼）。")}catch{status("無法複製，請展開下方欄位並手動複製。")}};

})();
