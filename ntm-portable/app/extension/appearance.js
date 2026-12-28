"use strict";
// All colors remain local to the NTM dashboard. No site styles or credentials are affected.
const THEME_PRESETS={
 classic:{page:"#f0f4f7",panel:"#ffffff",header:"#15394d",auto:"#315fa2",novelia:"#12796c"},
 night:{page:"#111827",panel:"#1e293b",header:"#101827",auto:"#77b5ff",novelia:"#58d6ab"},
 ocean:{page:"#eaf4fb",panel:"#ffffff",header:"#17446f",auto:"#245bb5",novelia:"#087d92"},
 lavender:{page:"#f2eef9",panel:"#fffcff",header:"#483665",auto:"#5d62b6",novelia:"#9250a3"},
 sand:{page:"#f5eee4",panel:"#fffaf2",header:"#684d3d",auto:"#a06539",novelia:"#647741"},
 forest:{page:"#e9f1e9",panel:"#fbfdf8",header:"#20473c",auto:"#426e85",novelia:"#3e7854"}
};
const THEME_FIELDS={page:"themePage",panel:"themePanel",header:"themeHeader",auto:"themeAuto",novelia:"themeNovelia"};
function isHexColor(v){return typeof v==="string"&&/^#[0-9a-f]{6}$/i.test(v)}
function normalizeTheme(value){
 const preset=Object.hasOwn(THEME_PRESETS,value?.preset)?value.preset:"classic";
 const custom=value?.preset==="custom";
 const colors={...THEME_PRESETS[preset]};
 if(custom)for(const k of Object.keys(THEME_FIELDS))if(isHexColor(value?.colors?.[k]))colors[k]=value.colors[k].toLowerCase();
 return {preset:custom?"custom":preset,colors};
}
function rgb(c){return [1,3,5].map(i=>parseInt(c.slice(i,i+2),16))}
function mixColor(a,b,t){const x=rgb(a),y=rgb(b);return "#"+x.map((v,i)=>Math.round(v+(y[i]-v)*t).toString(16).padStart(2,"0")).join("")}
function luminance(c){return rgb(c).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4}).reduce((n,v,i)=>n+v*[.2126,.7152,.0722][i],0)}
function contrast(a,b){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)}
function readableInk(bg){return contrast("#14283a",bg)>=4.5?"#14283a":contrast("#ffffff",bg)>=4.5?"#ffffff":"#000000"}
function fitContrast(c,bg,min=4.5){
 if(contrast(c,bg)>=min)return c;
 const ink=readableInk(bg);
 for(let i=1;i<=20;i++){const n=mixColor(c,ink,i/20);if(contrast(n,bg)>=min)return n}
 return ink;
}
function themeVariables(value){
 const {page,panel,header,auto,novelia}=normalizeTheme(value).colors,ink=readableInk(panel);
 const result={"page":page,"panel":panel,"header":header,"page-ink":readableInk(page),"ink":ink,"header-ink":readableInk(header),
 "muted":fitContrast(mixColor(panel,ink,.68),panel),"line":mixColor(panel,ink,.21),"input-line":mixColor(panel,ink,.38),
 "soft":mixColor(panel,ink,.05),"hover":mixColor(panel,ink,.095),"primary":novelia,"primary-ink":readableInk(novelia),
 "auto":auto,"auto-ink":readableInk(auto),"novelia":novelia,"novelia-ink":readableInk(novelia),
 "primary-hover":mixColor(novelia,readableInk(novelia)==="#ffffff"?"#000000":"#ffffff",.1),"auto-hover":mixColor(auto,readableInk(auto)==="#ffffff"?"#000000":"#ffffff",.1)};
 // Use a tinted region with a contrasting heading, not the accent as body text.
 for(const [k,c] of [["auto",auto],["novelia",novelia],["success","#15804b"],["warning","#bb791c"],["error","#c24b39"],["info","#416eae"]]){
   const bg=mixColor(panel,c,.09);result[k+"-bg"]=bg;result[k+"-line"]=mixColor(panel,c,.37);result[k+"-text"]=fitContrast(c,bg);
   result[k+"-body"]=readableInk(bg);
 }
 result["link"]=fitContrast(novelia,panel);
 result["focus"]=fitContrast(novelia,panel,3);
 return result;
}
function mountAppearance(doc,storage){
 const get=id=>doc.getElementById(id);let current=normalizeTheme(null),revision=0;
 function apply(){
   for(const [k,v] of Object.entries(themeVariables(current)))doc.documentElement.style.setProperty("--"+k,v);
   doc.documentElement.style.colorScheme=luminance(current.colors.panel)<.25?"dark":"light";
   get("themePreset").value=current.preset;
   for(const [k,id] of Object.entries(THEME_FIELDS))get(id).value=current.colors[k];
 }
 function dirty(){revision++;get("themeStatus").textContent="已預覽新配色，按「儲存配色」即可保留。"}
 get("themePreset").onchange=()=>{const preset=get("themePreset").value;current=normalizeTheme(preset==="custom"?{preset,colors:current.colors}:{preset});dirty();apply()};
 for(const [k,id] of Object.entries(THEME_FIELDS))get(id).oninput=()=>{const color=get(id).value;if(!isHexColor(color))return;current=normalizeTheme({preset:"custom",colors:{...current.colors,[k]:color}});dirty();apply()};
 get("resetTheme").onclick=()=>{current=normalizeTheme(null);dirty();apply()};
 get("saveTheme").onclick=async()=>{const b=get("saveTheme"),rev=revision,snapshot=normalizeTheme(current);b.disabled=true;
   try{await storage.set({ntmAppearance:snapshot});if(rev===revision)get("themeStatus").textContent="配色已儲存，下次開啟 NTM 會自動套用。"}
   catch(e){get("themeStatus").textContent="配色儲存失敗，請再試一次。"}
   finally{b.disabled=false}
 };
 apply();return Promise.resolve(storage.get("ntmAppearance")).then(result=>{if(revision===0){current=normalizeTheme(result?.ntmAppearance);apply()}}).catch(()=>{get("themeStatus").textContent="無法讀取上次配色，目前使用預設主題。"});
}
if(typeof document!=="undefined"&&typeof chrome!=="undefined")mountAppearance(document,chrome.storage.local);
if(typeof module!=="undefined")module.exports={THEME_PRESETS,THEME_FIELDS,normalizeTheme,themeVariables,contrast,mountAppearance};
