const dashboard=()=>chrome.runtime.getURL("dashboard.html");
let openingDashboard=null;
chrome.action.onClicked.addListener(()=>{
 if(openingDashboard)return;
 openingDashboard=(async()=>{
  const tabs=await chrome.tabs.query({url:dashboard()+"*"});
  const existing=tabs.find(t=>t.active)||tabs[0];
  if(!existing){await chrome.tabs.create({url:dashboard()});return;}
  await chrome.tabs.update(existing.id,{active:true});
  if(existing.windowId!=null)await chrome.windows.update(existing.windowId,{focused:true}).catch(()=>{});
 })().catch(()=>{}).finally(()=>{openingDashboard=null;});
});
// An unpacked extension reload invalidates the old page. Reopen only our own dashboard after an update.
chrome.runtime.onInstalled.addListener(async()=>{
 try{
  const {ntmUpdateResume:r}=await chrome.storage.local.get("ntmUpdateResume");
  if(!r?.reload||r.expires<Date.now()||r.target!==chrome.runtime.getManifest().version)return;
  const tabs=await chrome.tabs.query({url:dashboard()+"*"});
  if(tabs.length)await chrome.tabs.reload(tabs[0].id);else await chrome.tabs.create({url:dashboard(),active:true});
 }catch{}
});
