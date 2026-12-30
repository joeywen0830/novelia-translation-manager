const assert=require("node:assert/strict");
const {validRules,candidates,funds,cloudPage}=require("./extension/autodl.js");
const r=validRules({models:"RTX 4090，RTX 3090",max:"2",count:2,minutes:15,hours:3,reserve:10});
assert.equal(candidates([{model:"RTX 4090",price:1.9,free:2},{model:"RTX 4090D",price:1,free:5},{model:"RTX 3090",price:1,free:1},{model:"RTX 3090",price:3,free:5}],r).length,1);
assert.equal(funds(21,r).level,"low");assert.equal(funds(22,r).level,"ok");assert.equal(funds(null,r).level,"unknown");
assert.throws(()=>validRules({...r,models:"",max:""}));
assert.throws(()=>validRules({...r,models:"RTX 4090",count:0}));
global.location={origin:"https://evil.example",pathname:"/create"};assert.ok(cloudPage("read").error);
const node=(innerText)=>({innerText,getClientRects:()=>[{}],getAttribute:()=>null});
global.getComputedStyle=()=>({visibility:"visible"});
const headers=["GPU","价格","空闲"], data=[["RTX 4090","¥1.80/小时", "3"],["RTX 4090D","¥1.00/小时","4"],["RTX 3090","¥1.50/小时","0"]];
const table={...node(""),querySelectorAll:s=>s==="thead th"?headers.map(node):data.map(a=>({...node(""),querySelectorAll:()=>a.map(node)}))};
global.document={querySelectorAll:s=>s==="table"?[table]:[]};
global.location={origin:"https://www.autodl.com",pathname:"/create"};
const found=cloudPage("read");assert.equal(found.rows.length,3);assert.equal(candidates(found.rows,r).length,1);
console.log("AutoDL rule, budget, conservative table read and origin tests passed");

// Screenshot-derived current AutoDL headers, split scroll body, masked SSH and price/stock formats.
const node2=(innerText)=>({...node(innerText),children:[],querySelectorAll:()=>[]});
const wrapper={};
function splitTable(headers,rows){
 const parentElement={parentElement:wrapper};
 const h={...node2(""),parentElement,querySelectorAll:s=>s==="thead th"?headers.map(node2):[]};
 const body={...node2(""),parentElement,querySelectorAll:s=>s==="tbody tr"?rows.map(a=>({...node2(a.join("\n")),querySelectorAll:()=>a.map(node2)})):[]};
 return [h,body];
}
let tableSet=splitTable(["实例ID /名称","状态","规格详情","本地磁盘","健康状态","付费方式","释放时间/停机时间","SSH登录","快捷工具","操作"],[["西北B区 / G41机\np90mp6csd9-725dd426\n设置名称","运行中","vGPU-32GB * 1卡","系统盘 27%","正常","按量计费","关机15天后释放","ssh******\n********","JupyterLab","关机"]]);
global.document={querySelectorAll:s=>s==="table"?tableSet:[]};
global.location={origin:"https://autodl.com",pathname:"/console/instance/list"};
let read=cloudPage("read");assert.equal(read.rows.length,1);assert.equal(read.rows[0].id,"p90mp6csd9-725dd426");assert.equal(read.rows[0].gpu,"vGPU-32GB * 1卡");assert.equal(read.rows[0].state,"运行中");assert.match(cloudPage("ssh",read.rows[0]).error,/遮蔽/);
tableSet=splitTable(["主机ID","算力型号/显存","空闲GPU","每GPU分配","CPU型号","硬盘","驱动/CUDA","价格(单卡)"],[["E84机","vGPU-32GB\n32GB","4 / 8","CPU 16核","Xeon","50GB","CUDA 13.2","￥ 1.58/时\n￥1.66/时"]]);
global.document={querySelectorAll:s=>s==="table"?tableSet:s.includes("label,[role")?[node2("vGPU-32GB (4/2861)")]:s.startsWith("span,div,label,")?[node2("账户余额: ￥12.39")]:[]};
global.location={origin:"https://autodl.com",pathname:"/create"};
read=cloudPage("read");assert.equal(read.balance,12.39);assert.equal(read.stocks[0].free,4);assert.equal(read.rows[0].price,1.58);assert.equal(read.rows[0].free,4);assert.equal(read.rows[0].model,"vGPU-32GB");
console.log("AutoDL screenshot-derived split tables, GPU stock, hourly price, masked credentials and balance passed");

// Cash-balance read-only route: explicit zero, split labels, thousands, negative, conflicting rows, vouchers and unknown origin.
global.location={origin:"https://www.autodl.com",pathname:"/console/finance"};
const bal=(nodes)=>{global.document={querySelectorAll:()=>nodes};return cloudPage("balance")};
assert.equal(bal([node2("我的余额 ￥1,234.56")]).balance,1234.56);
assert.equal(bal([node2("账户余额：0.00 元")]).balance,0);
assert.equal(bal([node2("现金余额：-2.50 元")]).balance,-2.5);
assert.equal(bal([{...node2("账户余额"),nextElementSibling:node2("￥12.30")}]).balance,12.3);
assert.equal(bal([node2("代金券余额 ￥100"),node2("累计消费 ￥200")]).balance,null);
assert.equal(bal([node2("账户余额 ￥10"),node2("当前余额 ￥20")]).balance,null);
const filters=validRules({models:"",regions:"西北B区",vram:24,max:2,count:2,minutes:15,hours:2,reserve:10});
assert.equal(candidates([{model:"A",region:"西北B区",vram:24,price:2,free:2},{model:"B",region:"西北B区",vram:null,price:2,free:2},{model:"C",region:"其他",vram:48,price:2,free:3}],filters).length,1);
console.log("Cash parsing, zero, negative, conflicting balances, region and VRAM filters passed.");

assert.equal(bal([node2("我的余额 ￥12.30 充值")]).balance,12.3);
const bySpecs=validRules({models:"",specs:"CUDA 12.8",sort:"stock",max:2,count:1,minutes:15,hours:2,reserve:10});
assert.deepEqual(candidates([{model:"A",specs:"CUDA 12.8",price:1,free:2},{model:"B",specs:"CUDA 12.8",price:2,free:5},{model:"C",specs:"CUDA 12.7",price:1,free:9}],bySpecs).map(x=>x.model),["B","A"]);
const vm=require("vm"),fs=require("fs"),listeners={},events={},timers=new Map(),classes=new Set();
let tid=0,at=0;
const b={classList:{add:x=>classes.add(x),remove:x=>classes.delete(x)},setAttribute(){},addEventListener:(k,f)=>listeners[k]=f,blur(){}};
const w={scrollY:0,addEventListener:(k,f)=>events[k]=f,scrollTo(o){at=o.top;this.scrollY=o.top;events.scroll()}};
const ctx={document:{getElementById:()=>b,activeElement:null,addEventListener(){}},window:w,matchMedia:()=>({matches:false}),setTimeout:f=>{timers.set(++tid,f);return tid},clearTimeout:id=>timers.delete(id)};
vm.runInNewContext(fs.readFileSync("extension/navigation.js","utf8"),ctx);
w.scrollY=900;events.scroll();assert(classes.has("is-visible"));for(const f of [...timers.values()])f();assert(!classes.has("is-visible"));
w.scrollY=1200;events.scroll();assert(classes.has("is-visible"));listeners.click();assert.equal(at,0);assert(!classes.has("is-visible"));
console.log("Floating back-to-top event simulation: scroll, idle, and click passed.");

// Explicit cloud power operation: stable row identity, actual state, exact visible control, insufficient stock and no blind repeat.
global.location={origin:"https://autodl.com",pathname:"/console/instance/list"};
const controls=[], clicked=[];
const mkCtrl=(label,disabled=false)=>({...node2(label),disabled,click:()=>clicked.push(label)});
function hostTable(state,free,buttons,id="hostid123-abcde123"){
 const vals=[id,state,"vGPU-32GB * 2卡",String(free),buttons.map(b=>b.innerText).join(" ")];
 const tr={...node2(vals.join(" ")),querySelectorAll:s=>s===":scope > td"?vals.map(node2):s==='button,a,[role="button"]'?buttons:[]};
 return {...node2(""),querySelectorAll:s=>s==="thead th"?["实例ID /名称","状态","规格详情","空闲GPU","操作"].map(node2):s==="tbody tr"?[tr]:[]};
}
let tt=[hostTable("已关机",3,[mkCtrl("开机")])],dialog=false;
global.document={querySelectorAll:s=>s==="table"?tt:s.includes('[role="dialog"]')&&dialog?[node2("dialog")]:[]};
let host=cloudPage("read").rows[0];assert.equal(host.power.available,"available");assert.equal(host.power.canPower,true);
assert.equal(cloudPage("power",{...host,mode:"on"}).clicked,true);assert.deepEqual(clicked,["开机"]);
tt=[hostTable("已关机",1,[mkCtrl("开机")])];assert.equal(cloudPage("read").rows[0].power.available,"insufficient");assert.ok(cloudPage("power",{...host,mode:"on"}).error);
tt=[hostTable("运行中",0,[mkCtrl("关机")])];assert.ok(cloudPage("power",{...host,mode:"on"}).error);
host=cloudPage("read").rows[0];assert.equal(host.power.mode,"off");dialog=true;assert.ok(cloudPage("power",{...host,mode:"off"}).error);dialog=false;
// Shutdown confirmation is tested separately with a delayed real-page-style dialog.
assert.deepEqual(clicked,["开机"]);
tt=[hostTable("已关机",0,[mkCtrl("无卡开机"),mkCtrl("释放")])];host=cloudPage("read").rows[0];assert.equal(host.power.canPower,false);
tt=[hostTable("已关机",4,[mkCtrl("开机",true)])];assert.equal(cloudPage("read").rows[0].power.canPower,false);
tt=[hostTable("已关机",4,[mkCtrl("开机"),mkCtrl("开机")])];assert.equal(cloudPage("read").rows[0].power.canPower,false);
console.log("Power controls: exact host, availability, current state, dialog, disabled and ambiguous controls passed.");

// Regression: opening rental alongside a more recent host tab must never select the host.
const {pageKind,pickTab}=require("./extension/autodl.js");
const mixed=[
 {id:1,url:"https://www.autodl.com/console/instance/list",lastAccessed:999},
 {id:2,url:"https://www.autodl.com/create/?region=X",lastAccessed:1},
 {id:3,url:"https://www.autodl.com/console/instance/pro/list",lastAccessed:1000},
 {id:4,url:"https://evil.example/create",lastAccessed:2000}
];
assert.equal(pageKind("https://autodl.com/create#gpu"),"rental");
assert.equal(pickTab(mixed,"rental").id,2);
assert.equal(pickTab(mixed,"instances").id,1);
assert.equal(pickTab(mixed.filter(x=>x.id!==2),"rental"),null);
assert.equal(pageKind("https://autodl.com/create-other"),null);
assert.equal(pageKind("https://autodl.com/console/instance/list/"),"instances");
const pageHtml=fs.readFileSync("extension/dashboard.html","utf8");
assert.ok(pageHtml.includes('id="cloudCreate" aria-pressed="false">尋找顯卡'));
assert.ok(!pageHtml.includes('id="cloudTabs"'));
assert.ok(pageHtml.includes('id="cloudFilterBlock" hidden'));
console.log("Separate rental and host route selection: newer host, missing rental, wrong origin, Pro, and trailing-slash regression passed.");


// Nine screenshot regions, exact named models; no captured inventory is seeded.
const {regionCatalog,regionTargets,modelOptions,mergeRegionResults,confirmedRegion,staleRows}=require("./extension/autodl.js");
assert.equal(Object.keys(regionCatalog).length,9);
assert.deepEqual(regionTargets(""),Object.keys(regionCatalog));
assert.deepEqual(regionTargets("重慶A區，摩爾線程專區"),["重庆A区","摩尔线程专区"]);
assert.deepEqual(modelOptions("佛山区"),["A100-PCIE-40GB","Tesla T4","V100-32GB"]);
assert.ok(modelOptions("北京B区").includes("A800-80GB-NVLink"));
assert.ok(!modelOptions("北京B区").includes("RTX 3090"));
assert.deepEqual(modelOptions("A800专区"),["A800-80GB"]);
let activeRegion="西北B区",regionClicks=[],regionDialog=false,regionLoading=false;
const makeRegion=(name)=>({...node2(name),classList:{contains:k=>k==="is-active"&&name===activeRegion},click(){regionClicks.push(name);activeRegion=name;}});
const radioRegions=Object.keys(regionCatalog).map(makeRegion);
const forbidden={...node2("创建并开机"),click(){throw Error("Never click create")}};
global.location={origin:"https://www.autodl.com",pathname:"/create"};
tableSet=splitTable(["","主机ID","算力型号/显存","空闲GPU","每GPU分配","CPU型号","硬盘","驱动/CUDA","价格(单卡)"],[["","009机","V100-32GB\n32GB","1 / 8","CPU: 6核","Xeon","50GB","CUDA 13.0","￥1.88/时\n￥1.98/时"]]);
global.document={querySelectorAll:s=>s==='label,button,[role="radio"],[role="button"]'?[...radioRegions,forbidden]:s==="table"?tableSet:s.includes("label,[role")?[node2("V100-32GB (1/152)")]:s.startsWith("span,div,label,")?[node2("日常费用：￥0.00/日 配置费用：￥1.88/时 账户余额： ￥53.86 取消 创建并开机")]:s.includes('[role="dialog"]')&&regionDialog?[node2("dialog")]:s.includes(".el-loading-mask")&&regionLoading?[node2("loading")]:[]};
let prior=cloudPage("read");assert.equal(prior.region,"西北B区");assert.equal(prior.balance,53.86);assert.equal(prior.rows[0].region,"西北B区");
assert.equal(cloudPage("switchRegion",{region:"V100专区"}).changed,true);assert.deepEqual(regionClicks,["V100专区"]);
let next=cloudPage("read");assert.equal(next.region,"V100专区");assert.ok(confirmedRegion(next,"V100专区"));assert.ok(staleRows(prior,next)); // selected region alone does not establish fresh table rows
assert.equal(cloudPage("switchRegion",{region:"V100专区"}).changed,false);
assert.ok(cloudPage("switchRegion",{region:"创建并开机"}).error);
regionDialog=true;assert.ok(cloudPage("switchRegion",{region:"A800专区"}).error);regionDialog=false;
regionLoading=true;assert.ok(cloudPage("switchRegion",{region:"A800专区"}).error);regionLoading=false;
radioRegions.push(makeRegion("A800专区"));assert.ok(cloudPage("switchRegion",{region:"A800专区"}).error);assert.deepEqual(regionClicks,["V100专区"]);
const merged=mergeRegionResults([{region:"V100专区",state:"read",data:next},{region:"A800专区",state:"failed",reason:"timeout"}],["V100专区","A800专区","佛山区"]);
assert.equal(merged.rows[0].region,"V100专区");
assert.deepEqual(merged.coverage.map(x=>x.state),["read","failed","not-scanned"]);
assert.equal(merged.stocks[0].region,"V100专区");assert.equal(merged.balance,53.86);
const regionRules=validRules({models:"V100-32GB",regions:"V100專區",max:2,count:1,minutes:15,hours:1,reserve:10});
assert.equal(candidates(merged.rows,regionRules).length,1);
console.log("Nine-region catalog, exact region switch, no purchase click, stale row guard, footer cash balance, partial-result aggregation and region alias tests passed.");
const {consistentRows}=require("./extension/autodl.js");
assert.equal(consistentRows(next),true);
assert.equal(consistentRows({...next,stocks:[{model:"RTX 4090",free:0,total:64}]}),false);
assert.equal(cloudPage("locateRental",{region:"V100专区",machine:"009机",model:"V100-32GB"}).ok,true);
assert.ok(cloudPage("locateRental",{region:"A800专区",machine:"009机",model:"V100-32GB"}).error);
assert.ok(cloudPage("locateRental",{region:"V100专区",machine:"999机",model:"V100-32GB"}).error);
assert.deepEqual(regionClicks,["V100专区"]);
console.log("Exact rental-row location without clicking or purchasing; stale model consistency checks passed.");

// UI regression: actual checkbox state, clear and selection changes, no stale display.
const elements=new Map();
function el(){return {value:"",children:[],classList:{toggle(){},add(){}},setAttribute(){},append(...x){this.children.push(...x)},replaceChildren(){this.children=[]},addEventListener(k,f){this[k]=f}}}
const get=id=>{if(!elements.has(id))elements.set(id,el());return elements.get(id)};
Object.entries({count:"1",vram:"0",minutes:"15",hours:"2",reserve:"10",max:""}).forEach(([k,v])=>get("cloud_"+k).value=v);
const ui={document:{getElementById:get,createElement:el,createTextNode:x=>x,querySelector:()=>({hidden:true}),addEventListener(){}},chrome:{storage:{local:{get:async()=>({}),set:async()=>{},remove:async()=>{}}},tabs:{query:async()=>[]}},setInterval:()=>1,clearInterval(){},console};
vm.runInNewContext(fs.readFileSync("extension/autodl.js","utf8"),ui);
const boxes=id=>get(id).children.map(l=>l.children[0]);
get("cloudAllRegions").onclick();assert.equal(boxes("cloudRegionChoices").length,9);assert.ok(boxes("cloudRegionChoices").every(b=>b.checked));
get("cloudAllModels").onclick();assert.ok(boxes("cloudModelChoices").length>20);assert.ok(boxes("cloudModelChoices").every(b=>b.checked));
get("cloudNoRegions").onclick();assert.ok(boxes("cloudRegionChoices").every(b=>!b.checked));
get("cloudNoModels").onclick();assert.ok(boxes("cloudModelChoices").every(b=>!b.checked));
boxes("cloudRegionChoices")[0].checked=true;boxes("cloudRegionChoices")[0].onchange();
assert.equal(get("cloud_regions").value,"西北B区");assert.ok(boxes("cloudRegionChoices")[0].checked);
get("cloudAllModels").onclick();assert.equal(boxes("cloudModelChoices").length,regionCatalog["西北B区"].length);
const selectedModel=get("cloudModelChoices").children[0].children[1];boxes("cloudModelChoices")[0].checked=false;boxes("cloudModelChoices")[0].onchange();assert.ok(!get("cloud_models").value.split(", ").includes(selectedModel));
const {filterStock}=require("./extension/autodl.js");
const noMax=validRules({models:"RTX 4090",regions:"重慶A區",max:"",count:2,vram:24,minutes:15,hours:2,reserve:10},true);
const mixRows=[{model:"RTX 4090",region:"重庆A区",price:20,free:2,vram:24},{model:"RTX 4090D",region:"重庆A区",price:1,free:5,vram:24},{model:"RTX 4090",region:"北京B区",price:1,free:5,vram:24},{model:"RTX 4090",region:"重庆A区",price:1,free:1,vram:24}];
assert.deepEqual(candidates(mixRows,noMax),[mixRows[0]]);
assert.deepEqual(filterStock(mixRows,noMax),[mixRows[0],mixRows[3]]);
assert.equal(funds(9,noMax).level,"low");assert.throws(()=>validRules({...noMax,models:"RTX 4090",max:"invalid"},true));
console.log("All/none actual checkbox events and exact region/model filters with optional max price passed.");

// Paid action is isolated from search and requires an unchanged quote, selected host/count/image.
let qty=1,hostChosen=false,orderClicks=0,imageVisible=true,fee=3.76,stockFree=3;
const quantityNodes=[1,2,3,4,5,6,7,8,10,12].map(n=>({...node2(String(n)),getAttribute:k=>k==="aria-checked"?String(n===qty):null,click(){qty=n}}));
const countLabel={...node2("GPU数量:"),parentElement:{querySelectorAll:()=>quantityNodes}};
const bill={...node2("按量计费"),getAttribute:k=>k==="aria-checked"?"true":null,click(){}};
const hostRadio={...node2(""),get checked(){return hostChosen},click(){hostChosen=true}};
const imageTag={...node2("FishHawk/auto-novel/Sakura-LNovel:v1.0.0"),parentElement:node2("FishHawk/auto-novel/Sakura-LNovel:v1.0.0 重新选择")};
const submit={...node2("创建并开机"),click(){orderClicks++}};
const hdr=["主机ID","算力型号/显存","空闲GPU","价格(单卡)"];
const rt={...node2(""),querySelectorAll:s=>s==="thead th"?hdr.map(node2):s==="tbody tr"?[{...node2(""),querySelectorAll:s=>s===":scope > td"?["009机","V100-32GB\n32GB",stockFree+" / 8","￥1.88/时"].map(node2):s.includes('input[type="radio"]')?[hostRadio]:[]}]:[]};
activeRegion="V100专区";
global.document={querySelectorAll:s=>s==="table"?[rt]:s==='label,button,[role="radio"],[role="button"]'?[...radioRegions,bill]:s==="label,span,div"?[countLabel]:s==="span,div,label,p"?(imageVisible?[imageTag]:[]):s==="span,div,p"?[node2("日常费用：￥0.00/日 配置费用：￥"+fee+"/时")]:s.startsWith("span,div,label,")?[node2("账户余额：￥53.86")]:s==='button,[role="button"]'?[submit]:[]};
const order={region:"V100专区",machine:"009机",model:"V100-32GB",count:2,price:1.88};
assert.equal(cloudPage("rentalQuantity",order).changed,true);assert.equal(qty,2);
assert.equal(cloudPage("prepareRental",order).ok,true);assert.ok(hostChosen);
let quote=cloudPage("rentalQuote",order).quote;assert.equal(quote.hourly,3.76);assert.equal(orderClicks,0);
imageVisible=false;assert.equal(cloudPage("rentalQuote",order).manual,true);assert.equal(orderClicks,0);imageVisible=true;
stockFree=1;assert.ok(cloudPage("submitRental",{...order,quote}).error);stockFree=3;
fee=5;assert.equal(cloudPage("submitRental",{...order,quote}).manual,true);fee=3.76;
assert.equal(orderClicks,0);
assert.ok(cloudPage("submitRental",{...order,quote:{...quote,balance:50}}).error);
assert.equal(cloudPage("submitRental",{...order,quote}).submitted,true);assert.equal(orderClicks,1);
console.log("Rental quantity, exact host, required image, changed stock/fee/quote and explicit submit tests passed.");

// Screenshot layout: a separate radio cell, actual fixed footer and discount row.
{
qty=1;hostChosen=false;orderClicks=0;
const hiddenNative={...node2(""),getClientRects:()=>[],get checked(){return hostChosen}};
const wrapper={...node2(""),contains:e=>e===hiddenNative,classList:{contains:c=>c==="is-checked"&&hostChosen},querySelectorAll:s=>s.includes("radio")?[hiddenNative]:[],click(){hostChosen=true}};
const radioCell={...node2(""),querySelectorAll:s=>s.includes("radio")?[hiddenNative,wrapper]:[]};
const screenshotHeaders=["主机ID","算力型号/显存","空闲GPU","每GPU分配","CPU型号","硬盘","驱动/CUDA","价格(单卡)"];
let available=1,disabled=false,footerFee=1.88,extraSubmit=false;
const footer={...node2(""),get innerText(){return "日常费用： ￥0.00/日 配置费用： ￥"+footerFee+"/时 费用明细 账户余额： ￥53.86 取消 创建并开机"}};
const realSubmit={...node2("创建并开机"),parentElement:footer,get disabled(){return disabled},click(){orderClicks++}};
const screenshotRow={...node2(""),contains:e=>e===wrapper||e===hiddenNative,querySelectorAll:s=>s===":scope > td"?[radioCell,...["034机","RTX 4090D\n24GB",available+" / 12","CPU: 15核","Xeon(R) Platinum","数据盘：50GB","CUDA: 13.0","￥1.88/时\n￥1.98/时"].map(node2)]:s.includes("radio")?[hiddenNative,wrapper]:[]};
const screenshotTable={...node2(""),querySelectorAll:s=>s==="thead th"?screenshotHeaders.map(node2):s==="tbody tr"?[screenshotRow]:[]};
activeRegion="重庆A区";
global.document={querySelectorAll:s=>s==="table"?[screenshotTable]:s==='label,button,[role="radio"],[role="button"]'?[...radioRegions,bill]:s==="label,span,div"?[countLabel]:s==="span,div,label,p"?[imageTag]:s==="span,div,p"?[node2("日常费用：￥99.00/日 配置费用：￥99.00/时")]:s.startsWith("span,div,label,")?[footer]:s.startsWith("button,[role=")?(extraSubmit?[realSubmit,{...node2("创建并开机"),click(){orderClicks++}}]:[realSubmit]):[]};
const screenshotOrder={region:"重庆A区",machine:"034机",model:"RTX 4090D",count:1,price:1.88};
assert.equal(cloudPage("prepareRental",screenshotOrder).ok,true);assert.ok(hostChosen);
const screenshotQuote=cloudPage("rentalQuote",screenshotOrder).quote;
assert.equal(screenshotQuote.hourly,1.88);assert.equal(screenshotQuote.daily,0);assert.equal(screenshotQuote.balance,53.86);assert.equal(orderClicks,0);
disabled=true;assert.equal(cloudPage("submitRental",{...screenshotOrder,quote:screenshotQuote}).manual,true);disabled=false;
extraSubmit=true;assert.equal(cloudPage("submitRental",{...screenshotOrder,quote:screenshotQuote}).manual,true);extraSubmit=false;
available=0;assert.ok(cloudPage("submitRental",{...screenshotOrder,quote:screenshotQuote}).error);available=1;
footerFee=1.98;assert.equal(cloudPage("submitRental",{...screenshotOrder,quote:screenshotQuote}).manual,true);footerFee=1.88;
assert.equal(orderClicks,0);assert.equal(cloudPage("submitRental",{...screenshotOrder,quote:screenshotQuote}).submitted,true);assert.equal(orderClicks,1);
console.log("Screenshot 034 rental: hidden radio, separate cell, fixed footer, changed stock/fee and disabled or ambiguous submit guarded.");
}

// Release is scoped to the stopped exact host and never clicks on a running one.
global.location={origin:"https://autodl.com",pathname:"/console/instance/list"};
tt=[hostTable("已关机",3,[mkCtrl("释放实例")])];dialog=false;
global.document={querySelectorAll:s=>s==="table"?tt:s.includes('[role="dialog"]')&&dialog?[node2("dialog")]:[]};
host=cloudPage("read").rows[0];assert.equal(cloudPage("release",host).clicked,true);
tt=[hostTable("运行中",3,[mkCtrl("释放实例")])];assert.ok(cloudPage("release",host).error);
tt=[hostTable("已关机",3,[mkCtrl("释放实例"),mkCtrl("释放实例")])];assert.equal(cloudPage("release",host).manual,true);
console.log("Release: stopped exact instance only; running or ambiguous controls do not click.");

// Restore the last search across host/rental navigation without a new scan.
(async()=>{
 const known={kind:"rental",rows:[{region:"西北B区",model:"RTX 4090",machine:"A机",free:2,price:1.5,vram:24}],stocks:[],balance:10,headers:[],coverage:[]};
 const fields={models:"RTX 4090",regions:"西北B区",vram:"0",specs:"",sort:"price",max:"2",count:"1",minutes:"15",hours:"2",reserve:"10"};
 const cached={data:known,rules:validRules(fields,true),fields,at:Date.now()};
 const map=new Map(),get2=id=>{if(!map.has(id))map.set(id,el());return map.get(id)};
 let queries=0;
 const env={document:{getElementById:get2,createElement:el,createTextNode:x=>x,querySelector:()=>({hidden:true}),addEventListener(){}},chrome:{storage:{local:{get:async()=>({autodlLastSearch:cached}),set:async()=>{},remove:async()=>{}}},tabs:{query:async()=>{queries++;return []}}},setInterval:()=>1,clearInterval(){},console};
 const source=fs.readFileSync("extension/autodl.js","utf8").replace(/\}\)\(\);\s*$/,"globalThis.testMode=setMode;})();");
 vm.runInNewContext(source,env);
 await Promise.resolve();await Promise.resolve();
 env.testMode("rental");assert.match(get2("cloudStatus").textContent,/上次搜尋結果/);assert.ok(get2("cloudRows").children.length);
 env.testMode("instances");env.testMode("rental");assert.match(get2("cloudStatus").textContent,/上次搜尋結果/);assert.ok(get2("cloudRows").children.length);
 console.log("Saved search is restored across host/rental navigation.");
})().catch(e=>{console.error(e);process.exitCode=1});

// The original status cell can include GPU availability; it must not hide the stopped-host controls.
global.location={origin:"https://autodl.com",pathname:"/console/instance/list"};
global.document={querySelectorAll:s=>s==="table"?tt:[]};
tt=[hostTable("已关机 GPU充足",3,[mkCtrl("开机"),mkCtrl("释放实例")])];
let gpuHost=cloudPage("read").rows[0];assert.equal(gpuHost.power.kind,"stopped");assert.equal(gpuHost.power.available,"available");assert.equal(gpuHost.power.canPower,true);assert.equal(gpuHost.power.canRelease,true);
assert.ok(cloudPage("power",{...gpuHost,mode:"on"}).clicked);
tt=[hostTable("已关机 GPU不足",1,[mkCtrl("开机"),mkCtrl("释放实例")])];
assert.equal(cloudPage("read").rows[0].power.available,"insufficient");assert.ok(cloudPage("power",{...gpuHost,mode:"on"}).error);
assert.ok(cloudPage("release",gpuHost).clicked);
tt=[hostTable("关机中 GPU充足",3,[mkCtrl("开机"),mkCtrl("释放实例")])];
assert.equal(cloudPage("read").rows[0].power.kind,"pending");assert.ok(cloudPage("release",gpuHost).error);
console.log("Screenshot regression: stopped GPU sufficient, insufficient and pending status classified correctly.");

// Open only the selected row's More menu; exact release item, not another action.
(async()=>{
 let opened=false,releaseCount=0;
 const item={...mkCtrl("释放实例"),click(){releaseCount++}};
 const menu={...node2("释放实例"),querySelectorAll:s=>s==='button,a,[role="button"]'?[item]:[]};
 const more={...mkCtrl("更多"),click(){opened=true}};
 tt=[hostTable("已关机 GPU充足",3,[mkCtrl("开机"),more])];
 global.document={querySelectorAll:s=>s==="table"?tt:s.startsWith('[role="menu"]')&&opened?[menu]:[]};
 const target=cloudPage("read").rows[0];assert.equal(target.power.canRelease,true);
 const result=await cloudPage("release",target);assert.equal(result.clicked,true);assert.equal(releaseCount,1);
 console.log("More menu opens the exact row and releases only the explicit matching option.");
})().catch(e=>{console.error(e);process.exitCode=1});

// Current selections are saved even before searching, and an intentional empty selection is not reset to all.
(async()=>{
 const fields={regions:"西北B区",models:"RTX 3090",vram:"0",specs:"",sort:"price",max:"2",count:"1",minutes:"15",hours:"2",reserve:"10"};
 const store={autodlCurrentRules:{...fields,models:""},autodlRules:fields};
 const map=new Map(),get3=id=>{if(!map.has(id))map.set(id,el());return map.get(id)};
 const env={document:{getElementById:get3,createElement:el,createTextNode:x=>x,querySelector:()=>({hidden:true}),addEventListener(){}},chrome:{storage:{local:{get:async()=>({...store}),set:async d=>Object.assign(store,d),remove:async k=>delete store[k]}},tabs:{query:async()=>[]}},setInterval:()=>1,clearInterval(){},console};
 vm.runInNewContext(fs.readFileSync("extension/autodl.js","utf8"),env);
 await Promise.resolve();await Promise.resolve();
 assert.equal(get3("cloud_regions").value,"西北B区");assert.equal(get3("cloud_models").value,"");
 assert.ok(get3("cloudModelChoices").children.every(l=>!l.children[0].checked));
 await get3("cloudLoadSaved").onclick();
 assert.equal(get3("cloud_models").value,"RTX 3090");assert.equal(store.autodlCurrentRules.models,"RTX 3090");
 get3("cloudNoModels").onclick();assert.equal(store.autodlCurrentRules.models,"");
 assert.equal(store.autodlRules.models,"RTX 3090");
 console.log("Remember recent choices (including none) independently of reusable favorite filters.");
})().catch(e=>{console.error(e);process.exitCode=1});

// All menu entries from the supplied console screenshot, exact action identity, no hidden confirmations.
global.location={origin:"https://autodl.com",pathname:"/console/instance/list"};
global.document={querySelectorAll:s=>s==="table"?tt:[]};
const advancedLabels={cpu:"无卡模式开机",rename:"设置名称",schedule:"设置定时关机",imageChange:"更换镜像",imageSave:"保存镜像",resize:"升降配置",diskGrow:"扩容数据盘",diskShrink:"缩容数据盘",billing:"转包年包月",clone:"克隆实例 新",copyData:"跨实例拷贝数据",sshPassword:"修改 SSH 密码",reset:"重置系统"};
for(const [mode,label] of Object.entries(advancedLabels)){
 let count=0;
 const action={...mkCtrl(label),click(){count++}};
 tt=[hostTable("已关机 GPU充足",3,[action,mkCtrl("开机")])];
 const selected=cloudPage("read").rows[0];
 assert.equal(cloudPage("manageHost",{...selected,mode}).clicked,true,mode);
 assert.equal(count,1,mode);
 assert.ok(cloudPage("manageHost",{...selected,mode:"release"}).error);
}
tt=[hostTable("已关机 GPU不足",0,[mkCtrl("无卡模式开机")])];
let h166=cloudPage("read").rows[0];assert.ok(cloudPage("power",{...h166,mode:"on"}).error);assert.equal(cloudPage("manageHost",{...h166,mode:"cpu"}).clicked,true);
tt=[hostTable("运行中",3,[mkCtrl("重置系统")])];h166=cloudPage("read").rows[0];assert.ok(cloudPage("manageHost",{...h166,mode:"reset"}).error);
tt=[hostTable("已关机",3,[mkCtrl("修改SSH密码",true)])];h166=cloudPage("read").rows[0];assert.equal(cloudPage("manageHost",{...h166,mode:"sshPassword"}).manual,true);
console.log("Screenshot menu: all thirteen management actions; no-card distinct from normal; reset requires stopped host; disabled controls blocked.");

// A closed read-only source is recovered once; existing/login-error and cancelled scans never reopen.
(async()=>{
 const script=fs.readFileSync("extension/autodl.js","utf8");
 const live=new Set(),created=[],reads=[];
 const ctx={chrome:{tabs:{get:async id=>{if(!live.has(id))throw Error("No tab");return {id}}}},marketTab:async()=>{created.push("rental");live.add(2);return {id:2}},sourceTab:async(kind,open,active)=>{created.push(kind);assert.equal(active,false);live.add(3);return {id:3}}};
 ctx.boundedTabGet=id=>ctx.chrome.tabs.get(id);vm.createContext(ctx);vm.runInContext(script.slice(script.indexOf("async function tabExists("),script.indexOf("async function scanRegions(")),ctx);
 let notice=0;
 const read=async t=>{reads.push(t.id);if(!live.has(t.id))throw Error("No tab");return [t.id]};
 const r=await ctx.readWithRecovery({id:1},"rental",()=>true,read,()=>notice++);
 assert.equal(r.tab.id,2);assert.deepEqual(reads,[1,2]);assert.equal(notice,1);assert.deepEqual(created,["rental"]);
 await assert.rejects(ctx.readWithRecovery({id:2},"rental",()=>true,async()=>{throw Error("Login required")},()=>notice++),/Login required/);
 await assert.rejects(ctx.readWithRecovery({id:1},"instances",()=>false,read,()=>notice++),/No tab/);
 await assert.rejects(ctx.readWithRecovery({id:1},"instances",()=>true,read,()=>notice++,false),/No tab/);
 assert.equal(created.length,1);
 const host=await ctx.readWithRecovery({id:1},"instances",()=>true,read,()=>notice++);
 assert.equal(host.tab.id,3);assert.deepEqual(created,["rental","instances"]);
 console.log("Closed AutoDL source: one background replacement for read/scan; no reopen on login error, cancellation or passive read.");
})().catch(e=>{console.error(e);process.exitCode=1});

// The refresh scheduler never interrupts an operation or a prepared rental form.
(()=>{
 const src=fs.readFileSync("extension/autodl.js","utf8"),nodes={cloudAutoRefresh:{checked:true},cloudRentalPage:{hidden:true}},panel={hidden:false};
 const c={$c:id=>nodes[id],document:{querySelector:()=>panel},busy:false,timer:null,rentalInProgress:false,pendingPower:new Set(),loginBlocked:new Set(),mode:"instances",rentalAutoPaused:true,lastSearch:null};
 vm.createContext(c);vm.runInContext(src.slice(src.indexOf("function autoRefreshAllowed("),src.indexOf("setInterval(()=>{if(autoRefreshAllowed())")),c);
 assert.equal(c.autoRefreshAllowed(),true);
 panel.hidden=true;assert.equal(c.autoRefreshAllowed(),false);panel.hidden=false;
 c.pendingPower.add("one");assert.equal(c.autoRefreshAllowed(),false);c.pendingPower.clear();
 c.rentalInProgress=true;assert.equal(c.autoRefreshAllowed(),false);c.rentalInProgress=false;
 c.mode="rental";assert.equal(c.autoRefreshAllowed(),false);c.rentalAutoPaused=false;c.lastSearch={};assert.equal(c.autoRefreshAllowed(),true);
 nodes.cloudRentalPage.hidden=false;assert.equal(c.autoRefreshAllowed(),false);nodes.cloudRentalPage.hidden=true;
 nodes.cloudAutoRefresh.checked=false;assert.equal(c.autoRefreshAllowed(),false);
 console.log("Automatic refresh: only visible AutoDL view, skips pending host/rental actions, prepared form, paused search, and disabled preference.");
})();
(async()=>{
 const src=fs.readFileSync("extension/autodl.js","utf8"),messages=[],calls=[],handoffs=[];
 const host={region:"西北B区",machine:"A机",model:"RTX 4090",price:1},rules={count:1};
 const c={status:x=>messages.push(x),rentalHandoff:()=>handoffs.push("global"),rentalAttempted:new Set(),rentalFullUntil:new Map(),rentalRecheckUntil:new Map(),rentalKey:r=>[r.region,r.machine,r.model].join("|"),rentalInProgress:false,rentalAutoPaused:false,watchMode:"",timer:null,rentalHandoffId:null,marketTabId:null,stopWatch(){},scanEpoch:0,busy:false,$c:()=>({}),ROOT:"https://www.autodl.com",paths:{rental:"/create"},chrome:{tabs:{create:async()=>({id:8}),remove:async()=>{}}},marketTab:async()=>({id:8}),mode:"rental",readWithRecovery:async()=>({tab:{id:8},data:{rows:[host]}}),candidates:rows=>rows,pause:async()=>{},call:async(id,a)=>{calls.push(a);if(a==="rentalImage")return {ready:true};if(a==="rentalQuote")return {manual:true,reason:"請選鏡像"};return {ok:true}},confirm:()=>{throw Error("Unconfirmed quote must not purchase")}};
 c.takeRentalTab=async()=>c.chrome.tabs.create({active:false});c.prepareRentalTarget=async()=>({state:"ready",order:{...host,count:1},changedPrice:false});
 vm.createContext(c);vm.runInContext(src.slice(src.indexOf("async function focusRental("),src.indexOf("function render(data,")),c);
 const task=c.focusRental(host,rules,m=>messages.push("card:"+m),()=>handoffs.push("card"));
 assert.match(messages.join(" "),/card:正在準備承租/);
 await task;assert.match(messages.join(" "),/card:已選取主機及張數/);assert.deepEqual(handoffs,["global","card"]);assert.ok(!calls.includes("submitRental"));assert.equal(c.rentalAutoPaused,true);
 console.log("Rental click: immediate card feedback, safe manual handoff, no purchase without confirmed quote.");
})().catch(e=>{console.error(e);process.exitCode=1});

// Continuous search repeatedly replaces the candidate list and never submits rental.
(async()=>{
 const src=fs.readFileSync("extension/autodl.js","utf8"),nodes=new Map(),messages=[],alerts=[],rendered=[],reloads=[];
 const $c=id=>{if(!nodes.has(id))nodes.set(id,{hidden:true,checked:true,textContent:""});return nodes.get(id)};
 const host={region:"西北B区",machine:"A机",model:"RTX 4090",price:1,free:1,vram:24};
 const r=validRules({models:"RTX 4090",regions:"西北B区",count:1,minutes:1,hours:1,reserve:0,max:2},true);
 let rows=[host],fail=false,scans=0;
 const c={$c,status:x=>messages.push(x),notify:(a,b)=>alerts.push(a),timer:1,watchMode:"continuous",watchRound:0,watchSeen:new Set(),busy:false,rentalInProgress:false,scanEpoch:0,watchSerial:1,mode:"rental",watchRules:r,watchReload:false,lastAlert:"",deadline:0,sourceId:2,
   rentalAutoPaused:true,pendingPower:new Set(),loginBlocked:new Set(),lastSearch:null,lastHostData:null,refreshReadTab:async t=>{reloads.push(t.id);return null},readSource:async()=>({rows:[host],stocks:[]}),chome:null,chrome:{tabs:{get:async id=>({id,url:"https://www.autodl.com/create",active:false,status:"complete"}),reload:async id=>reloads.push(id)}},tabExists:async()=>true,marketTab:async()=>({id:2}),pageKind,kindLabel:k=>k,regionTargets,pause:async()=>{},readWithRecovery:async(t,k,current,read)=>({tab:t,data:await read(t)}),scanRegions:async()=>{scans++;if(fail)throw Error("暫時讀取失敗");return {kind:"rental",rows,stocks:[],balance:100,coverage:[{state:"read"}],warnings:[]}},render:d=>rendered.push(d.rows),saveSearch(){},funds,availableCandidates:candidates,clearInterval(){},Date,Set,JSON,Math};
 vm.createContext(c);vm.runInContext(src.slice(src.indexOf("function stopWatch("),src.indexOf('$c("cloudList").onclick=')),c);
 await c.scan(true,true);assert.equal(c.timer,1);assert.equal(c.watchRound,1);assert.equal(alerts.length,1);
 await c.scan(true,true);assert.equal(c.timer,1);assert.equal(alerts.length,1);assert.equal(reloads.length,2);
 rows=[];await c.scan(true,true);assert.equal(rendered.at(-1).length,0);assert.equal(c.timer,1);
 rows=[host];await c.scan(true,true);assert.equal(alerts.length,2);assert.equal(c.timer,1);
 fail=true;await c.scan(true,true);assert.match(messages.at(-1),/下一輪重試/);assert.equal(c.timer,1);
 c.rentalInProgress=true;const before=scans;await c.scan(true,true);assert.equal(scans,before);c.rentalInProgress=false;
 c.stopWatch("已停止");await c.scan(true,true);assert.equal(scans,before);assert.equal(c.timer,null);
 fail=false;c.timer=1;c.watchMode="until-found";c.watchRules=r;c.sourceId=2;c.deadline=Date.now()+60000;
 await c.scan(true,true);assert.equal(c.timer,null);assert.match(messages.at(-1),/找到 1 台/);
 console.log("Continuous mode: keeps searching after matches and timeout, removes gone stock, deduplicates alerts, retries errors, pauses for rental, stops explicitly; old mode stops on match.");
})().catch(e=>{console.error(e);process.exitCode=1});

// A stale availability card must not end an unlimited search or reuse its browsing tab.
(async()=>{
 const src=fs.readFileSync("extension/autodl.js","utf8"),notes=[],removed=[],calls=[],host={region:"西北B区",machine:"A机",model:"RTX 4090",price:1},nodes={cloudStop:{},cloudStatus:{}};
 const c={status:x=>{notes.push(x);nodes.cloudStatus.textContent=x},rentalHandoff(){throw Error("stale stock should not hand off")},rentalAttempted:new Set(),rentalFullUntil:new Map(),rentalRecheckUntil:new Map(),rentalKey:r=>[r.region,r.machine,r.model].join("|"),rentalInProgress:false,rentalAutoPaused:false,watchMode:"continuous",timer:1,rentalHandoffId:null,marketTabId:9,stopWatch(){throw Error("continuous search must not stop")},scanEpoch:0,busy:false,$c:id=>nodes[id],ROOT:"https://www.autodl.com",paths:{rental:"/create"},chrome:{tabs:{create:async o=>{assert.equal(o.active,false);return {id:10}},remove:async id=>removed.push(id)}},marketTab:async()=>{throw Error("do not use search page for rental")},mode:"rental",readWithRecovery:async(t,k,current,read,recover,open)=>{assert.equal(t.id,10);assert.equal(open,false);return {tab:t,data:{rows:[]}}},candidates:rows=>rows,pause:async()=>{},call:async(id,a)=>calls.push(a),confirm(){throw Error("must not order")}};
 c.takeRentalTab=async()=>c.chrome.tabs.create({active:false});c.prepareRentalTarget=async()=>({state:"missing",reason:"原站未顯示這台主機"});
 vm.createContext(c);vm.runInContext(src.slice(src.indexOf("async function focusRental("),src.indexOf("function render(data,")),c);
 await c.focusRental(host,{count:1});assert.equal(c.timer,1);assert.equal(c.busy,false);assert.equal(nodes.cloudStop.disabled,false);assert.deepEqual(removed,[10]);assert.ok(!calls.includes("submitRental"));assert.match(notes.at(-1),/持續搜尋將於下一輪自動繼續/);
 console.log("Continuous rental: stale host does not stop search; rental tab separate, no order, next round resumes.");
})().catch(e=>{console.error(e);process.exitCode=1});

// The user's exact AutoDL notification is recognized, but generic errors and hidden notices are not.
{
 global.location={origin:"https://autodl.com",pathname:"/create"};
 let notice=node2("错误\n当前主机已满租，请更换其它主机");
 global.document={querySelectorAll:s=>s.includes('role="alert"')?[notice]:[]};
 assert.equal(cloudPage("rentalOutcome").full,true);
 notice=node2("错误\n网络连接失败");assert.equal(cloudPage("rentalOutcome").full,false);
 notice={...node2("当前主机已满租，请更换其它主机"),getClientRects:()=>[]};assert.equal(cloudPage("rentalOutcome").full,false);
 console.log("Exact AutoDL full-rental toast recognized; hidden and unrelated errors ignored.");
}
(async()=>{
 const src=fs.readFileSync("extension/autodl.js","utf8"),notes=[],removed=[],calls=[],host={region:"西北B区",machine:"A机",model:"RTX 4090",price:1},nodes={cloudStop:{},cloudStatus:{}},quote={hourly:1,daily:0,balance:50,image:"Sakura"};
 const c={status:x=>{notes.push(x);nodes.cloudStatus.textContent=x},rentalHandoff(){throw Error("rejected rental should not hand off")},rentalAttempted:new Set(),rentalFullUntil:new Map(),rentalRecheckUntil:new Map(),rentalKey:r=>[r.region,r.machine,r.model].join("|"),rentalInProgress:false,rentalAutoPaused:false,watchMode:"continuous",timer:1,rentalHandoffId:null,marketTabId:9,stopWatch(){throw Error("continuous search must not stop")},scanEpoch:0,busy:false,$c:id=>nodes[id],ROOT:"https://www.autodl.com",paths:{rental:"/create"},chrome:{tabs:{create:async()=>({id:10}),remove:async id=>removed.push(id)}},mode:"rental",readWithRecovery:async t=>({tab:t,data:{rows:[host]}}),candidates:rows=>rows,pause:async()=>{},call:async(id,a)=>{calls.push(a);return a==="rentalImage"?{ready:true}:a==="rentalQuote"?{quote}:a==="submitRental"?{submitted:true}:a==="rentalOutcome"?{full:true}:{ok:true}},confirm:()=>true};
 c.takeRentalTab=async()=>c.chrome.tabs.create({active:false});c.prepareRentalTarget=async()=>({state:"ready",order:{...host,count:1},changedPrice:false});
 vm.createContext(c);vm.runInContext(src.slice(src.indexOf("async function focusRental("),src.indexOf("function render(data,")),c);
 await c.focusRental(host,{count:1});assert.equal(c.timer,1);assert.equal(c.rentalAttempted.size,0);assert.ok(c.rentalFullUntil.get(c.rentalKey(host))>Date.now());assert.equal(calls.filter(x=>x==="submitRental").length,1);assert.deepEqual(removed,[10]);assert.match(notes.at(-1),/已滿租.*下一輪自動繼續/);
 await c.focusRental(host,{count:1});assert.equal(calls.filter(x=>x==="submitRental").length,1);
 console.log("Confirmed full rental: exactly one paid attempt; cooldown and next search continue; no automatic retry.");
})().catch(e=>{console.error(e);process.exitCode=1});

// Fast scan: timings are simulated (no external AutoDL requests).
(async()=>{
 const src=fs.readFileSync("extension/autodl.js","utf8"),lib=require("./extension/autodl.js"),regions=Object.keys(lib.regionCatalog);
 let active=regions[0],previous=active,elapsed=0,switchedAt=-10000,lag=0,reads=0,switches=0,run=true,partial=[];
 const snap=r=>({kind:"rental",region:active,loading:false,billing:"按量计费",balance:53,rows:[{region:active,machine:r+"机",model:"RTX 4090",price:1,free:1,vram:24}],stocks:[{region:active,model:"RTX 4090",free:1,total:regions.indexOf(r)+10}],headers:[]});
 const ctx={...lib,allRegions:regions,scanEpoch:0,snapshotKey:(d,which)=>JSON.stringify(d[which].map(r=>which==="rows"?[r.machine,r.model,r.free,r.price,r.vram]:[r.model,r.free,r.total])),readSource:async()=>snap(active),pause:async ms=>{elapsed+=ms},chrome:{tabs:{get:async()=>({active:false})}},tabExists:async()=>true,call:async(id,action,arg)=>{if(action==="switchRegion"){previous=active;active=arg.region;switchedAt=elapsed;switches++;return {changed:true};}if(action==="read"){reads++;return snap(elapsed-switchedAt<lag?previous:active);}throw Error("unexpected action");}};
 ctx.boundedTabGet=id=>ctx.chrome.tabs.get(id);vm.createContext(ctx);vm.runInContext(src.slice(src.indexOf("async function scanRegions("),src.indexOf("async function call(")),ctx);
 const result=await ctx.scanRegions({id:2},regions,()=>run,()=>{},(d,i)=>partial.push({i,at:elapsed,rows:d.rows.map(x=>x.machine)}));
 assert.equal(result.rows.length,9);assert.equal(switches,8);assert.equal(partial[0].rows.length,1);assert.equal(partial[0].at,150);assert.ok(elapsed<4000);assert.equal(partial.length,9);
 const fastTime=elapsed;
 // Active region changes before its host and stock rows load: never emit stale previous rows.
 active=regions[0];previous=active;elapsed=0;switchedAt=-10000;lag=850;partial=[];
 const slow=await ctx.scanRegions({id:2},[regions[1]],()=>run,()=>{},(d,i)=>partial.push(d));
 assert.equal(slow.rows[0].machine,regions[1]+"机");assert.ok(elapsed>=850);assert.equal(partial.length,1);
 // Never continue when cancelled between regions.
 active=regions[0];lag=0;elapsed=0;switchedAt=-10000;switches=0;run=true;
 assert.equal(await ctx.scanRegions({id:2},regions,()=>run,()=>{},()=>{run=false}),null);assert.equal(switches,0);
 console.log("Fast scan simulated nine regions: "+fastTime+"ms fixed waits vs old minimum 18900ms; delayed stale rows rejected, progressive output and cancellation passed.");
})().catch(e=>{console.error(e);process.exitCode=1});

// A reload must be acknowledged by a newer document, not stale DOM or a loading indicator.
(async()=>{
 const src=fs.readFileSync("extension/autodl.js","utf8");
 let calls=0;const old={kind:"instances",rows:[{id:"old"}],navigationAt:10,loading:false};
 const next={kind:"instances",rows:[{id:"new"}],navigationAt:20,loading:false};
 const sequence=[old,{...next,loading:true},next];
 const c={scanEpoch:2,chrome:{tabs:{get:async()=>({url:"https://www.autodl.com/console/instance/list",status:"complete"})}},pageKind,kindLabel:k=>k,call:async()=>sequence[calls++],tabExists:async()=>true,pause:async()=>{},sourceError:(m,code)=>Object.assign(Error(m),{code})};
 c.boundedTabGet=id=>c.chrome.tabs.get(id);vm.createContext(c);vm.runInContext(src.slice(src.indexOf("async function readSource("),src.indexOf("function setMode(")),c);
 assert.equal((await c.readSource({id:1},"instances",2,10)).rows[0].id,"new");assert.equal(calls,3);
 c.call=async()=>({...old,rows:[],navigationAt:20,empty:true});
 assert.equal((await c.readSource({id:1},"instances",2,10)).empty,true);
 c.call=async()=>({...old,rows:[],navigationAt:20,empty:false});
 await assert.rejects(c.readSource({id:1},"instances",2,10),/尚未載入/);
 console.log("Read freshness: stale document rejected, loading rejected, confirmed empty accepted, unknown empty rejected.");
})().catch(e=>{console.error(e);process.exitCode=1});

(async()=>{
 const src=fs.readFileSync("extension/autodl.js","utf8");let recovered=0,calls=0;
 const error=code=>Object.assign(Error(code),{code});
 const c={chrome:{tabs:{get:async()=>({id:1})}},sourceError:error};
 c.boundedTabGet=id=>c.chrome.tabs.get(id);vm.createContext(c);vm.runInContext(src.slice(src.indexOf("async function tabExists("),src.indexOf("async function scanRegions(")),c);
 const recover=async()=>{recovered++;return {id:2}};
 const r=await c.readWithRecovery({id:1},"instances",()=>true,async t=>{calls++;if(t.id===1)throw error("SOURCE_TIMEOUT");return "fresh";},()=>{},true,recover);
 assert.equal(r.data,"fresh");assert.equal(calls,2);assert.equal(recovered,1);
 await assert.rejects(c.readWithRecovery({id:1},"instances",()=>true,async()=>{throw error("SOURCE_LOGIN")},()=>{},true,recover),/SOURCE_LOGIN/);
 await assert.rejects(c.readWithRecovery({id:1},"instances",()=>true,async()=>{throw error("ACTION_UNKNOWN")},()=>{},true,recover),/ACTION_UNKNOWN/);
 assert.equal(recovered,1);
 console.log("Read-only timeout recovery: one fresh tab, no retries for login or uncertain paid action.");
})().catch(e=>{console.error(e);process.exitCode=1});

(async()=>{
 const src=fs.readFileSync("extension/autodl.js","utf8"),messages=[];let writes=0,detach=0;
 const c={hostPendingReady:Promise.resolve(),hostPending:new Map(),saveHostPending:()=>{},hostOperationLabel:m=>m,clearHostPending:()=>{},mode:"instances",protectTab:async()=>{},lastHostData:null,busy:false,rentalInProgress:false,pendingPower:new Set(),releaseRequested:new Map(),powerRequested:new Map(),Date,operationLocked:(m,id)=>(m.get(id)||0)>Date.now(),reserveOperation:(m,id)=>m.set(id,Date.now()+60000),status:x=>messages.push(x),confirm:()=>true,hostSource:async(id,r,fresh)=>{assert.equal(fresh,true);return 2},lastHostAction:null,call:async(id,a)=>{assert.equal(a,"power");writes++;throw Error("timeout")},detachReadTab:async()=>detach++};
 vm.createContext(c);vm.runInContext(src.slice(src.indexOf("async function powerHost("),src.indexOf("let rentalInProgress=")),c);
 const r={id:"abc",name:"test",state:"已关机",power:{mode:"on",kind:"stopped"}};
 await c.powerHost(1,r);await c.powerHost(1,r);
 assert.equal(writes,1);assert.equal(detach,1);assert.match(messages.at(-2),/結果未確認/);assert.match(messages.at(-1),/尚未確認/);assert.equal(c.hostPending.size,1);
 console.log("Power timeout: one exact dispatch, hold for confirmation, suppress repeat and preserve origin tab.");
})().catch(e=>{console.error(e);process.exitCode=1});

// Screenshot-based SSH cell: two separately labelled native copy buttons; never read the general clipboard.
(async()=>{
 const vm=require("node:vm"),{hostConnectionName}=require("./extension/autodl.js");
 class N{
   constructor(tag,value="",attributes={},children=[]){this.tag=tag;this.valueText=value;this.attrs=attributes;this.children=children;this.isConnected=true;this.disabled=false;for(const c of children)c.parentElement=this}
   get innerText(){return this.valueText||this.children.map(c=>c.innerText).filter(Boolean).join("\n")}
   get textContent(){return this.innerText}
   getClientRects(){return [{}]}
   getAttribute(k){return this.attrs[k]??null}
   hasAttribute(k){return Object.hasOwn(this.attrs,k)}
   contains(e){return this===e||this.children.some(c=>c.contains(e))}
   descendants(){return this.children.flatMap(c=>[c,...c.descendants()])}
   querySelectorAll(sel){const d=this.descendants();if(sel==="*")return d;if(sel==="thead th")return d.filter(e=>e.tag==="th");if(sel==="tbody tr")return d.filter(e=>e.tag==="tr");if(sel===":scope > td")return this.children.filter(e=>e.tag==="td");if(sel==="[data-clipboard-text]")return d.filter(e=>e.hasAttribute("data-clipboard-text"));if(sel.includes("button"))return d.filter(e=>e.tag==="button");return []}
   closest(sel){for(let e=this;e;e=e.parentElement)if(e.tag==="button"||e.tag==="a"||e.hasAttribute("data-clipboard-text"))return e;return null}
   click(){this.onClick?.()}
 }
 const sampleCommand="ssh -p 12345 root@sample.example.com",samplePassword="Fixture!Only9";
 const commandIcon=new N("span","",{class:"anticon anticon-copy"}),passwordIcon=new N("span","",{class:"anticon anticon-copy"});
 const commandGroup=new N("div","",{},[new N("div","登录指令"),new N("div","",{},[new N("span","ssh******"),commandIcon])]);
 const passwordGroup=new N("div","",{},[new N("div","密码"),new N("div","",{},[new N("span","********"),passwordIcon])]);
 const cell=new N("td","",{},[commandGroup,passwordGroup]);
 const state=new N("td","运行中"),id="sample123-abcd5678";
 const host=new N("tr","",{"data-row-key":id},[new N("td","西北B区 / G41机\n"+id+"\n设置名称"),state,new N("td","RTX 4090 * 1卡"),cell]);
 const other=new N("tr","",{"data-row-key":"other123-xyz5678"},[new N("td","北京B区 / 872机\nother123-xyz5678"),new N("td","运行中"),new N("td","RTX 3090 * 1卡"),new N("td","密码\nDoNotRead!")]);
 const headers=new N("thead","",{},["实例ID /名称","状态","规格详情","SSH登录"].map(x=>new N("th",x)));
 const body=new N("tbody","",{},[host,other]),table=new N("table","",{},[headers,body]);
 const clicked=[],actualClipboard=[];
 const nativeWrite=v=>{actualClipboard.push(v);return Promise.resolve()};
 const clipboard={writeText:nativeWrite,readText(){throw Error("Clipboard reading is forbidden")}};
 const nativeExec=()=>{throw Error("No real clipboard write expected")};
 const doc={querySelectorAll:s=>s==="table"?[table]:[],execCommand:nativeExec,activeElement:null};
 commandIcon.onClick=()=>{clicked.push("command");clipboard.writeText(sampleCommand)};
 passwordIcon.onClick=()=>{clicked.push("password");doc.activeElement={value:samplePassword,selectionStart:0,selectionEnd:samplePassword.length};doc.execCommand("copy");doc.activeElement=null};
 const c={document:doc,navigator:{clipboard},setTimeout,clearTimeout,getComputedStyle:()=>({visibility:"visible",pointerEvents:"auto"}),location:{origin:"https://autodl.com",pathname:"/console/instance/list"},Date,URL};
 vm.createContext(c);vm.runInContext("const page="+cloudPage.toString(),c);
 const run=(action,arg)=>vm.runInContext("page("+JSON.stringify(action)+","+JSON.stringify(arg||null)+")",c);
 const listing=run("read"),r=listing.rows[0];assert.equal(r.id,id);assert.equal(hostConnectionName(r),"西北B區 / G41機");
 assert.equal(hostConnectionName({id:"id",name:"My GPU",region:"重庆A区 / 034机"}),"重慶A區 / 034機 · My GPU");
 assert.equal(hostConnectionName({id:"id",name:"id",region:"摩尔线程专区 / 069机"}),"摩爾線程專區 / 069機");
 assert.ok(!JSON.stringify(listing).includes(samplePassword));assert.equal(clicked.length,0);
 const d=await run("ssh",{id,name:id,copy:true});assert.equal(d.command,sampleCommand);assert.equal(d.password,samplePassword);assert.deepEqual(clicked,["command","password"]);assert.equal(clipboard.writeText,nativeWrite);assert.equal(doc.execCommand,nativeExec);assert.deepEqual(actualClipboard,[]);
 assert.ok(run("ssh",{id:"wrong",name:id,copy:true}).error);assert.equal(clicked.length,2);
 state.valueText="已关机";assert.ok(run("ssh",{id,name:id,copy:true}).error);assert.equal(clicked.length,2);state.valueText="运行中";
 // Per-button declared payload takes precedence; no click or unrelated field inspection.
 commandIcon.attrs["data-clipboard-text"]=sampleCommand;passwordIcon.attrs["data-clipboard-text"]=samplePassword;
 const attr=await run("ssh",{id,name:id,copy:true});assert.equal(attr.command,sampleCommand);assert.equal(attr.password,samplePassword);assert.equal(clicked.length,2);
 passwordIcon.attrs["data-clipboard-text"]="********";passwordIcon.onClick=()=>clipboard.writeText("********");const partial=await run("ssh",{id,name:id,copy:true});assert.equal(partial.command,sampleCommand);assert.equal(partial.password,"");
 commandIcon.attrs["data-clipboard-text"]="ssh -p 12345 root@sample.example.com; bad";const invalid=await run("ssh",{id,name:id,copy:true});assert.equal(invalid.command,"");assert.equal(invalid.password,"");
 // Duplicate ID refuses to pick a row, even if both credentials appear to be usable.
 body.children.push(new N("tr","",{"data-row-key":id},[new N("td",id),new N("td","运行中"),new N("td","RTX 4090"),new N("td","密码\nNope")]));
 assert.ok(run("ssh",{id,name:id,copy:true}).error);assert.equal(clicked.length,2);
 body.children.pop();
 delete commandIcon.attrs["data-clipboard-text"];delete passwordIcon.attrs["data-clipboard-text"];
 // Actual icon-only markup and deferred promise copies common to modern web UI.
 commandIcon.attrs={};passwordIcon.attrs={};
 commandIcon.tag="svg";passwordIcon.tag="svg";
 commandIcon.onClick=()=>{clicked.push("command-async");setTimeout(()=>clipboard.writeText(sampleCommand),20)};
 const nativeWriteItems=async()=>{throw Error("No real clipboard write expected")};
 clipboard.write=nativeWriteItems;
 passwordIcon.onClick=()=>{clicked.push("password-async");setTimeout(()=>clipboard.write([{types:["text/plain"],getType:async()=>({text:async()=>samplePassword})}]),20)};
 const deferred=await run("ssh",{id,name:id,copy:true});
 assert.equal(deferred.command,sampleCommand);assert.equal(deferred.password,samplePassword);
 assert.equal(clipboard.writeText,nativeWrite);assert.equal(clipboard.write,nativeWriteItems);
 assert.equal(doc.execCommand,nativeExec);assert.deepEqual(actualClipboard,[]);
 // A foreground page must never be hooked or read by the automated import.
 doc.visibilityState="visible";const foreground=await run("ssh",{id,name:id,copy:true});assert.equal(foreground.command,"");assert.match(foreground.credentials.command,/前景/);doc.visibilityState="hidden";
 // Even with a valid command, ambiguous password icons are not clicked.
 passwordGroup.children[1].children.push(new N("svg",""));passwordGroup.children[1].children.at(-1).parentElement=passwordGroup.children[1];
 const ambiguous=await run("ssh",{id,name:id,copy:true});assert.equal(ambiguous.command,sampleCommand);assert.equal(ambiguous.password,"");assert.match(ambiguous.credentials.password,/多個/);
 // Some AutoDL releases make the masked value itself the copy button.
 passwordGroup.children[1].children.pop();
 commandIcon.tag="span";passwordIcon.tag="span";
 const commandValue=commandGroup.children[1].children[0],passwordValue=passwordGroup.children[1].children[0];
 commandValue.attrs["data-clipboard-text"]=sampleCommand;passwordValue.attrs["data-clipboard-text"]=samplePassword;
 commandGroup.children[1].children=[commandValue];passwordGroup.children[1].children=[passwordValue];
 const declaredMasked=await run("ssh",{id,name:id,copy:true});assert.equal(declaredMasked.command,sampleCommand);assert.equal(declaredMasked.password,samplePassword);
 // Both label and mask can be direct text nodes in one group.
 const directCommandIcon=new N("svg",""),directPasswordIcon=new N("svg","");
 const directCommand=new N("div","登录指令 ssh******",{},[directCommandIcon]),directPassword=new N("div","密码 ********",{},[directPasswordIcon]);
 cell.children=[directCommand,directPassword];directCommand.parentElement=cell;directPassword.parentElement=cell;
 directCommandIcon.onClick=()=>clipboard.writeText(sampleCommand);directPasswordIcon.onClick=()=>clipboard.writeText(samplePassword);
 const combined=await run("ssh",{id,name:id,copy:true});assert.equal(combined.command,sampleCommand);assert.equal(combined.password,samplePassword);
 assert.deepEqual(actualClipboard,[]);
 console.log("AutoDL SSH import: traditional host label, exact running row, two labelled copy icons, clipboard methods restored, no actual clipboard access, partial and ambiguous data blocked.");
})().catch(e=>{console.error(e);process.exitCode=1});

// Local selector shows only the running instances, using their physical region + machine.
(()=>{
 const src=require("fs").readFileSync("extension/autodl.js","utf8"),vm=require("node:vm"),nodes={localRunningHosts:{value:"",replaceChildren(...items){this.options=items},append(item){this.options.push(item)}},localBringHost:{},localHostStatus:{}};
 const c={$c:id=>nodes[id],hostConnectionName:require("./extension/autodl.js").hostConnectionName,Option:class{constructor(text,value){this.text=text;this.value=value}},Date};
 vm.createContext(c);vm.runInContext(src.slice(src.indexOf("let localHostRows="),src.indexOf("async function refreshLocalHosts(")),c);
 const running={id:"run",name:"run",region:"重庆A区 / 034机",gpu:"RTX 4090D",power:{kind:"running"}};
 const stopped={id:"stop",name:"stop",region:"北京B区 / 872机",power:{kind:"stopped"}};
 c.localHostPicker({rows:[stopped,running],observedAt:Date.now()},2);
 assert.equal(nodes.localRunningHosts.options.length,2);assert.equal(nodes.localRunningHosts.options[1].text,"重慶A區 / 034機 · RTX 4090D");assert.equal(nodes.localRunningHosts.value,"run");assert.equal(nodes.localBringHost.disabled,false);
 c.localHostPicker({rows:[stopped]},2);assert.equal(nodes.localRunningHosts.value,"");assert.equal(nodes.localBringHost.disabled,true);assert.match(nodes.localHostStatus.textContent,/0 台已開機/);
 console.log("Local AutoDL selector: running only, traditional label, single-host selection, safely clears disappeared instances.");
})();

// Real target revalidation: count/model filters BEFORE checking inventory, bounded scroll and refreshed price.
(async()=>{
 const src=fs.readFileSync("extension/autodl.js","utf8");
 const host={region:"重庆A区",machine:"034机",model:"RTX 4090D",price:1.88,vram:24,free:1,specs:"CUDA 13.0"};
 const rules=validRules({models:"RTX 4090D",regions:"重慶A區",max:"2.50",count:1,vram:24,specs:"CUDA",minutes:5,hours:1,reserve:5});
 let price=2.08,free=1,probeCount=0,moved=false,count=0,model=0,alive=true,behavior="scroll",actions=[];
 const c={candidates,pause:async()=>{},call:async(id,a,arg)=>{
   actions.push(a);assert.equal(arg.machine,"034机");assert.equal(arg.model,"RTX 4090D");
   if(a==="rentalQuantity")return {changed:++count===1};
   if(a==="rentalModel")return {state:++model===1?"changed":"ready"};
   if(a==="rentalScroll"){moved=true;return {state:"moved"};}
   if(a==="rentalProbe"){
     assert.ok(count>=2&&model>=2);probeCount++;
     if(behavior==="cancel"){alive=false;return {state:"loading"};}
     if(behavior==="loading")return {state:"loading"};
     if(behavior==="missing"||behavior==="scroll"&&!moved)return {state:"missing"};
     return {state:free>=rules.count?"ready":"insufficient",row:{...host,price,free}};
   }
   throw Error("unexpected "+a);
 }};
 vm.createContext(c);vm.runInContext(src.slice(src.indexOf("async function prepareRentalTarget("),src.indexOf("async function focusRental(")),c);
 const run=async()=>{count=model=probeCount=0;moved=false;actions=[];return c.prepareRentalTarget({id:1},host,rules,()=>alive,()=>{});};
 let result=await run();assert.equal(result.state,"ready");assert.equal(result.order.price,2.08);assert.equal(result.changedPrice,true);assert.ok(actions.includes("rentalScroll"));assert.ok(probeCount>=2);assert.deepEqual(actions.slice(0,4),["rentalQuantity","rentalQuantity","rentalModel","rentalModel"]);
 behavior="direct";price=3;result=await run();assert.equal(result.state,"conditions");assert.match(result.reason,/超過/);
 price=1.88;free=0;result=await run();assert.equal(result.state,"insufficient");assert.match(result.reason,/只有 0 張/);
 behavior="missing";result=await run();assert.equal(result.state,"missing");assert.match(result.reason,/未顯示 034机/);
 behavior="loading";result=await run();assert.equal(result.state,"loading");
 behavior="cancel";result=await run();assert.equal(result,null);
 console.log("Targeted rental: quantity and exact model before lookup, virtual-table scroll, latest price, max-price guard, missing vs insufficient vs loading, cancellation.");
})().catch(e=>{console.error(e);process.exitCode=1});

// Real page model checkbox and host probes against screenshot-like native controls.
{
 global.location={origin:"https://autodl.com",pathname:"/create"};
 activeRegion="V100专区";qty=2;stockFree=3;orderClicks=0;
 let chosen=false,other=true,modelClicks=0;
 const desired={...node2("V100-32GB (3/152)"),get checked(){return chosen},click(){chosen=!chosen;modelClicks++}};
 const extra={...node2("RTX 4090 (5/10)"),get checked(){return other},click(){other=!other;modelClicks++}};
 global.document={querySelectorAll:s=>s==="table"?[rt]:s==='label,button,[role="radio"],[role="button"]'?[...radioRegions,bill]:s==="label,span,div"?[countLabel]:s.startsWith('label,[role="checkbox"]')?[desired,extra]:[]};
 assert.equal(cloudPage("rentalModel",order).state,"changed");assert.equal(chosen,true);
 assert.equal(cloudPage("rentalModel",order).state,"changed");assert.equal(other,false);
 assert.equal(cloudPage("rentalModel",order).state,"ready");assert.equal(modelClicks,2);
 assert.equal(cloudPage("rentalProbe",order).state,"ready");
 stockFree=1;assert.equal(cloudPage("rentalProbe",order).state,"insufficient");
 assert.equal(cloudPage("rentalProbe",{...order,machine:"008机"}).state,"missing");
 assert.equal(cloudPage("rentalProbe",{...order,region:"A800专区"}).state,"loading");
 assert.equal(orderClicks,0);
 console.log("Screenshot-like model checkbox: exact model selected, other deselected, host probe distinguishes stock/absent/wrong region; no paid action.");
}

// Idle read tab can be reused, but never touch an active user page or concurrent scan.
(async()=>{
 const src=fs.readFileSync("extension/autodl.js","utf8"),detached=[],protectedIds=[],created=[];
 let active=false;
 const c={marketTabId:2,rentalHandoffId:null,pageKind,ROOT:"https://www.autodl.com",paths:{rental:"/create"},chrome:{tabs:{get:async id=>({id,active,status:"complete",url:"https://www.autodl.com/create"}),create:async o=>{created.push(o);return {id:7}}}},detachReadTab:async id=>detached.push(id),protectTab:async t=>protectedIds.push(t.id)};
 c.boundedTabGet=id=>c.chrome.tabs.get(id);vm.createContext(c);vm.runInContext(src.slice(src.indexOf("async function takeRentalTab("),src.indexOf("async function prepareRentalTarget(")),c);
 assert.equal((await c.takeRentalTab(true)).id,2);assert.deepEqual(detached,[2]);assert.equal(created.length,0);
 assert.equal((await c.takeRentalTab(false)).id,7);active=true;assert.equal((await c.takeRentalTab(true)).id,7);
 active=false;c.rentalHandoffId=2;assert.equal((await c.takeRentalTab(true)).id,7);assert.ok(created.every(x=>!x.active));assert.deepEqual(protectedIds,[2,7,7,7]);
 console.log("Rental tab reuse: idle owned page only; concurrent, foreground or handoff page never reused.");
})().catch(e=>{console.error(e);process.exitCode=1});
