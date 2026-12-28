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
global.document={querySelectorAll:s=>s==="table"?tableSet:s.includes("label,[role")?[node2("vGPU-32GB (4/2861)")]:s==="span,div,label"?[node2("账户余额: ￥12.39")]:[]};
global.location={origin:"https://autodl.com",pathname:"/create"};
read=cloudPage("read");assert.equal(read.balance,12.39);assert.equal(read.stocks[0].free,4);assert.equal(read.rows[0].price,1.58);assert.equal(read.rows[0].free,4);assert.equal(read.rows[0].model,"vGPU-32GB");
console.log("AutoDL screenshot-derived split tables, GPU stock, hourly price, masked credentials and balance passed");
