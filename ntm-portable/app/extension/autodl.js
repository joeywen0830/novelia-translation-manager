/* AutoDL ordinary-console bridge. No hidden APIs or paid DOM actions. */
(function(){
"use strict";
const ROOT="https://www.autodl.com", allowed=/^https:\/\/(?:www\.)?autodl\.com\/(?:console\/instance\/list|create)(?:[/?#]|$)/;
function validRules(r){
 const models=String(r.models||"").split(/[,，\n]+/).map(x=>x.trim().toUpperCase()).filter(Boolean);
 const max=Number(r.max),count=Number(r.count),minutes=Number(r.minutes),hours=Number(r.hours),reserve=Number(r.reserve);
 if(!models.length||!String(r.max).trim()||!(max>0&&max<=10000)||!Number.isInteger(count)||count<1||count>20||!Number.isInteger(minutes)||minutes<1||minutes>180||!(hours>0&&hours<=168)||!Number.isFinite(reserve)||reserve<0)throw Error("請填寫顯卡型號、最高每卡時價、張數、預計使用時間及等待時間。");
 return {models,max,count,minutes,hours,reserve};
}
function candidates(rows,r){
 return rows.filter(x=>r.models.includes(x.model.toUpperCase())&&Number.isFinite(x.price)&&x.price>0&&x.price<=r.max&&Number.isInteger(x.free)&&x.free>=r.count).sort((a,b)=>a.price-b.price);
}
function funds(balance,r,rate=0){
 if(!Number.isFinite(balance))return {level:"unknown",message:"尚未讀到餘額，請到 AutoDL 確認。"};
 const hourly=rate+r.max*r.count,need=r.reserve+hourly*r.hours;
 return {level:balance<need?"low":"ok",message:"可用餘額 ¥"+balance.toFixed(2)+"；依預算估計每小時最多 ¥"+hourly.toFixed(2)+"，預計使用需 ¥"+(need-r.reserve).toFixed(2)+"，保留 ¥"+r.reserve.toFixed(2)+(balance<need?"。餘額可能不足！":"。")};
}
// Runs in the signed-in tab, isolated world. Reads only visible, recognized table cells.
function cloudPage(action,arg){
 const p=location.pathname.replace(/\/$/,""), list=p==="/console/instance/list", create=p==="/create";
 if(!["https://autodl.com","https://www.autodl.com"].includes(location.origin)||(!list&&!create))return {error:"請開啟 AutoDL 主機清單或租用新實例頁。"};
 const visible=e=>e.getClientRects().length>0&&getComputedStyle(e).visibility!=="hidden";
 const clean=s=>String(s||"").replace(/\s+/g," ").trim();
 const text=e=>clean(e?.innerText);
 const columns=(cells,rx)=>cells.findIndex(x=>rx.test(x));
 const value=(cells,i)=>i<0?"":text(cells[i]);
 const number=s=>/^\d+(?:\.\d+)?$/.test(s)?Number(s):null;
 const cost=s=>{const m=s.match(/^(?:[¥￥]\s*)?(\d+(?:\.\d+)?)\s*(?:元)?\s*\/(?:小时|小時|h)(?:\/卡)?$/i);return m?Number(m[1]):null};
 const ssh=/\bssh\s+(?:-p\s+\d+\s+[\w.-]+@[\w.-]+|[\w.-]+@[\w.-]+\s+-p\s+\d+)\b/i;
 const out={kind:list?"instances":"rental",rows:[],balance:null,headers:[]};
 const balances=[...document.querySelectorAll("span,div,label")].filter(e=>visible(e)&&e.children.length===0).map(text).filter(t=>/^(?:可用余额|可用餘額|账户余额|帳戶餘額)[:：]?\s*[¥￥]?\s*\d+(?:\.\d+)?\s*(?:元)?$/.test(t));
 const amounts=[...new Set(balances.map(t=>Number(t.match(/\d+(?:\.\d+)?/)[0])))];if(amounts.length===1)out.balance=amounts[0];
 const matched=[];
 for(const table of document.querySelectorAll("table")){
   if(!visible(table))continue;
   const headers=[...table.querySelectorAll("thead th")].map(text);
   if(!headers.length)continue;out.headers.push(headers.map(x=>x.slice(0,40)).slice(0,25));
   const name=columns(headers,/^(?:实例名称|实例名|实例|實例名稱|名称|名稱)$/),state=columns(headers,/^(?:状态|狀態|运行状态|運行狀態)$/),gpu=columns(headers,/^(?:GPU|显卡|顯卡|GPU型号|GPU 型号|显卡型号|顯卡型號)$/i),price=columns(headers,/^(?:价格|单价|计费|费用|價格|單價|租用价格|每小时价格)(?:[（(].*)?$/),stock=columns(headers,/^(?:空闲|剩余|可用|空閒|剩餘|可用数量|剩余数量|可租数量|可用GPU|空闲GPU|空闲显卡|空闲卡数|可用卡数)(?:[（(].*)?$/),region=columns(headers,/^(?:地区|区域|地區|區域|机房|機房)$/);
   for(const tr of table.querySelectorAll("tbody tr")){
     if(!visible(tr))continue;const cells=[...tr.querySelectorAll(":scope > td")];if(cells.length!==headers.length)continue;
     if(list&&name>=0&&state>=0){
       const n=value(cells,name),s=value(cells,state);if(!n||!s||n.length>150)continue;
       const row={name:n,state:s,gpu:value(cells,gpu),region:value(cells,region),price:cost(value(cells,price)),id:tr.getAttribute("data-row-key")||""};
       matched.push({row,tr});out.rows.push(row);
     }else if(create&&gpu>=0&&price>=0&&stock>=0){
       const model=value(cells,gpu),p=cost(value(cells,price)),free=number(value(cells,stock));
       if(model&&p!==null&&free!==null)out.rows.push({model,price:p,free,region:value(cells,region)});
     }
   }
 }
 if(action==="locate"||action==="ssh"){
   if(!list||!arg)return {error:"主機清單未開啟。"};
   const rows=matched.filter(x=>x.row.name===arg.name&&x.row.id===arg.id);
   if(rows.length!==1)return {error:"無法唯一確認是同一台主機，請重新讀取或直接在原站操作。"};
   const {tr}=rows[0];
   if(action==="locate"){tr.scrollIntoView({block:"center"});return {ok:true};}
   const commands=[...new Set((tr.innerText||"").split(/\n/).map(s=>s.trim().match(ssh)?.[0]).filter(Boolean))];
   // Never scrape hidden attributes, clipboard, or arbitrary password-like text.
   if(commands.length!==1)return {error:"此主機未顯示唯一 SSH 登入指令，請在官網複製登入指令和密碼。"};
   return {command:commands[0]};
 }
 return out;
}
if(typeof module!=="undefined"){module.exports={validRules,candidates,funds,cloudPage};return;}
const $c=id=>document.getElementById(id), status=s=>$c("cloudStatus").textContent=s;
let timer=null,deadline=0,watchRules=null,busy=false,sourceId=null,lastAlert="",lowAlert=false,watchSerial=0;
const ids=["models","max","count","minutes","hours","reserve"];
const readRules=()=>validRules(Object.fromEntries(ids.map(k=>[k,$c("cloud_"+k).value])));
function notify(title,message){try{chrome.notifications.create({type:"basic",iconUrl:chrome.runtime.getURL("icons/ntm-128.png"),title,message});}catch{}}
async function tabList(){
 const ts=(await chrome.tabs.query({url:["https://www.autodl.com/*","https://autodl.com/*"]})).filter(t=>allowed.test(t.url||""));
 const sel=$c("cloudTabs"),old=sel.value;sel.replaceChildren(new Option("選擇 AutoDL 原站分頁",""));
 for(const t of ts)sel.append(new Option((new URL(t.url).pathname==="/create"?"租用新實例":"主機清單")+" · "+t.id,t.id));
 if(ts.some(t=>String(t.id)===old))sel.value=old;else if(ts.length===1)sel.value=ts[0].id;
}
async function call(id,action,arg){
 const t=await chrome.tabs.get(id);if(!allowed.test(t.url||""))throw Error("AutoDL 原站分頁已變更，請重新選擇。");
 const [r]=await chrome.scripting.executeScript({target:{tabId:id},func:cloudPage,args:[action,arg||null]});
 if(!r?.result||r.result.error)throw Error(r?.result?.error||"未能讀取 AutoDL 畫面");
 return r.result;
}
function button(label,fn){const b=document.createElement("button");b.textContent=label;b.onclick=async()=>{b.disabled=true;try{await fn()}catch(e){status(e.message)}finally{b.disabled=false}};return b;}
function cell(x){const e=document.createElement("div");e.textContent=x;return e}
function render(data,id){
 const box=$c("cloudRows");box.replaceChildren();
 if(data.balance!==null){$c("cloudBalance").textContent="原站顯示餘額 ¥"+data.balance.toFixed(2)+"（本次讀取）"}
 else $c("cloudBalance").textContent="此頁沒有可辨識的餘額；請在 AutoDL 帳戶確認。";
 if(data.kind==="instances"){
   for(const r of data.rows){const row=document.createElement("div");row.className="listrow";const info=cell(r.name+" · "+r.state+" · "+(r.gpu||"顯卡未顯示")+(r.region?" · "+r.region:""));const a=document.createElement("div");a.className="actions";
   a.append(button("到原站查看／開關機",async()=>{await call(id,"locate",r);await chrome.tabs.update(id,{active:true});}),button("帶入 SSH 到本機連線",async()=>{const d=await call(id,"ssh",r);view("sakura");$("newSlot").click();$("name").value=r.name;$("command").value=d.command;if(r.price!==null)$("rate").value=r.price;preview();updatePasswordStatus();$("password").focus();setAction("已帶入主機指令，請確認連接埠並輸入本次密碼。","success")}));
   row.append(info,a);box.append(row);}
 }else{
   let rules;try{rules=readRules()}catch{}
   const list=rules?candidates(data.rows,rules):[];
   for(const r of list){const row=cell(r.model+" · "+(r.region||"地區未顯示")+" · ¥"+r.price+"/小時/卡 · 可用 "+r.free+" 張");row.className="listrow";box.append(row);}
   if(rules)$c("cloudBudget").textContent=funds(data.balance,rules).message;
 }
 if(!box.children.length)box.append(cell(data.rows.length?"沒有符合目前搜尋條件的項目。":"未辨識到符合格式的清單。請確認已登入、原站已載入，或自行切換原站頁碼／地區。"));
 $c("cloudHeaders").textContent=data.headers.map(h=>h.join("｜")).join("\n")||"目前沒有辨識到表格欄位。";
}
function stopWatch(message){watchSerial++;clearInterval(timer);timer=null;watchRules=null;sourceId=null;$c("cloudWatch").disabled=false;$c("cloudStop").disabled=true;if(message)status(message)}
async function scan(watch=false){
 if(busy)return;busy=true;const serial=watchSerial;
 try{const id=watch?sourceId:Number($c("cloudTabs").value);if(!id)throw Error("請先選擇 AutoDL 原站分頁。");
 const d=await call(id,"read");if(watch&&serial!==watchSerial)return;render(d,id);
 const threshold=Number($c("cloud_reserve").value);
 if(d.balance!==null&&Number.isFinite(threshold)&&threshold>=0){
   if(d.balance<threshold&&!lowAlert){notify("AutoDL 餘額過低","目前頁面餘額 ¥"+d.balance.toFixed(2)+"，低於保留金額 ¥"+threshold.toFixed(2));lowAlert=true;}
   if(d.balance>=threshold)lowAlert=false;
 }

 if(!watch){status("已讀取目前原站頁面，共 "+d.rows.length+" 筆可辨識資料。");return;}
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
$c("cloudOpen").onclick=async()=>{const id=Number($c("cloudTabs").value);if(id)await chrome.tabs.update(id,{active:true});else status("請先選擇原站分頁。")};
$c("cloudWatch").onclick=async()=>{try{const r=readRules(),id=Number($c("cloudTabs").value);if(!id)throw Error("請先選擇租用新實例頁。");const t=await chrome.tabs.get(id);if(!allowed.test(t.url)||new URL(t.url).pathname.replace(/\/$/,"")!=="/create")throw Error("請選擇租用新實例頁。");watchSerial++;watchRules=r;sourceId=id;deadline=Date.now()+r.minutes*60000;lastAlert="";$c("cloudWatch").disabled=true;$c("cloudStop").disabled=false;timer=setInterval(()=>scan(true),30000);await scan(true)}catch(e){stopWatch(e.message)}};
$c("cloudStop").onclick=()=>stopWatch("已停止等待，未租用任何主機。");
$c("cloudSave").onclick=async()=>{try{readRules();await chrome.storage.local.set({autodlRules:Object.fromEntries(ids.map(k=>[k,$c("cloud_"+k).value]))});status("已儲存搜尋條件。")}catch(e){status(e.message)}};
chrome.storage.local.get("autodlRules").then(v=>{for(const k of ids)if(v.autodlRules?.[k]!=null)$c("cloud_"+k).value=v.autodlRules[k]}).catch(()=>{});
let walletTimer=null,walletBusy=false,walletLow=false,walletEpoch=0;
async function checkWallet(){
 if(walletBusy)return;const token=$c("cloudWalletToken").value.trim(),epoch=walletEpoch;
 if(!token){$c("cloudWalletStatus").textContent="請填入 AutoDL 開發者 Token 才能讀取帳戶餘額。";return}
 walletBusy=true;
 try{
   const res=await fetch("https://api.autodl.com/api/v1/dev/wallet/balance",{method:"POST",headers:{Authorization:token,"Content-Type":"application/json"},body:"{}",cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10000)});
   if(!res.ok)throw Error("AutoDL 回覆 HTTP "+res.status);
   const d=await res.json(),raw=d?.data?.assets;
   if(!Number.isSafeInteger(raw))throw Error("未取得 AutoDL 現金餘額");
   if(epoch!==walletEpoch)return;
   const amount=raw/1000, threshold=Number($c("cloud_reserve").value);
   $c("cloudWalletStatus").textContent="帳戶現金餘額 ¥"+amount.toFixed(2)+" · "+new Date().toLocaleTimeString("zh-TW");
   if(Number.isFinite(threshold)&&threshold>=0&&amount<threshold){if(!walletLow)notify("AutoDL 餘額過低","現金餘額 ¥"+amount.toFixed(2)+"，低於保留金額 ¥"+threshold.toFixed(2));walletLow=true}else walletLow=false;
 }catch(e){if(epoch===walletEpoch)$c("cloudWalletStatus").textContent="餘額查詢未成功："+e.message}finally{walletBusy=false}
}
$c("cloudWalletCheck").onclick=checkWallet;
$c("cloudWalletWatch").onclick=()=>{if(!$c("cloudWalletToken").value.trim()){checkWallet();return;}if(walletTimer)return;walletTimer=setInterval(checkWallet,60000);$c("cloudWalletWatch").disabled=true;checkWallet()};
$c("cloudWalletStop").onclick=()=>{walletEpoch++;clearInterval(walletTimer);walletTimer=null;walletLow=false;$c("cloudWalletToken").value="";$c("cloudWalletWatch").disabled=false;$c("cloudWalletStatus").textContent="已停止查詢，並清除本次 Token。"};
document.querySelector('[data-view="autodlCloud"]').addEventListener("click",()=>tabList().catch(e=>status(e.message)));
})();
