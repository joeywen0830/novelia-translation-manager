(function NoveliaPro(initial, test) {
'use strict';
const defaults={autoScan:true,verify:true,phaseStrategy:true,tailThreshold:3,scanDelay:800,scanSteps:100,mode:'smart',parallel:5,initial:5,chapters:200,gap:3,poll:2,limit:0,minutes:0,endTime:'',order:'original',adaptive:true,timeout:5,busyWait:60,cooldown:60,retries:2,unlimitedRetries:true,autoRetry:true,autoResume:true,background:true,notify:true,collapse:false,logs:200,scope:'all',minMissing:1,maxMissing:0,query:'',exclude:'',onlySelected:false,follow:'off',scrollMotion:'smooth',theme:'green',accent:'#12664e',panelBg:'#ffffff',panelText:'#20332c'};
const enums={mode:['smart','parallel','batch','single'],order:['original','least','most','progress','new','random'],scope:['all','new','partial'],follow:['off','out','always'],scrollMotion:['smooth','instant'],theme:['green','blue','purple','orange','dark','custom']};
const ranges={tailThreshold:[1,20],scanDelay:[300,5000],scanSteps:[10,300],parallel:[1,20],initial:[1,20],chapters:[0,5000],gap:[1,300],poll:[1,60],limit:[0,1000],minutes:[0,1440],timeout:[1,120],busyWait:[5,600],cooldown:[30,1800],retries:[0,3],logs:[50,1000],minMissing:[1,10000],maxMissing:[0,10000]};
function normalize(x={}){
 const c={...defaults};if(!x||typeof x!=='object')return c;
 for(const k in c){let v=x[k];if(v===undefined)continue;
 if(enums[k]){if(enums[k].includes(v))c[k]=v}
 else if(ranges[k]){if(v!==''&&Number.isFinite(Number(v)))c[k]=Math.round(Math.max(ranges[k][0],Math.min(ranges[k][1],Number(v))))}
 else if(typeof c[k]==='boolean'){if(typeof v==='boolean')c[k]=v}
 else if(['accent','panelBg','panelText'].includes(k)){if(/^#[0-9a-f]{6}$/i.test(v))c[k]=v.toLowerCase()}
 else if(typeof v==='string')c[k]=v.slice(0,500);
 }if(x.unlimitedRetries===undefined&&Number(x.retries)===0)c.unlimitedRetries=false;c.initial=Math.min(c.initial,c.parallel);if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(c.endTime))c.endTime='';return c
}
const norm=t=>String(t||'').normalize('NFKC').replace(/\s+/g,' ').trim(), missing=r=>Math.max(0,r.total-r.done);
const pending=(journal)=>Object.values(journal).filter(j=>j.status==='pending'||j.status==='uncertain');
const blocked=(r,j)=>!!j&&!(j.status==='confirmed'&&r.total>j.total)&&j.status!=='released';
function eligible(r,c,journal,selected){
 const n=missing(r),s=norm(r.name).toLowerCase(),include=norm(c.query).toLowerCase(),ex=norm(c.exclude).toLowerCase().split(/[,，;；]+/).map(x=>x.trim()).filter(Boolean);
 return r.total>0&&r.done>=0&&r.done<r.total&&n>=c.minMissing&&(!c.maxMissing||n<=c.maxMissing)&&(!include||s.includes(include))&&!ex.some(x=>s.includes(x))&&(c.scope==='all'||(c.scope==='new'?r.done===0:r.done>0))&&(!c.onlySelected||selected.has(r.key))&&!blocked(r,journal[r.key]);
}
function suggest(rows,c,journal,selected,priority,random,cap,batchCount,externalLoad=0,externalCount=0){
 const p=pending(journal),n=p.length,slot=c.mode==='single'?1:cap;
 if(n>=slot||c.mode==='batch'&&batchCount>=slot&&n>0)return null;
 const load=p.reduce((sum,j)=>sum+Math.max(1,j.total-j.done),externalLoad);
 const a=rows.filter(r=>eligible(r,c,journal,selected)&&!r.busy);
 a.sort((a,b)=>{
 const ap=priority.has(a.key)?priority.get(a.key):1e9,bp=priority.has(b.key)?priority.get(b.key):1e9;
 if(ap!==bp)return ap-bp;
 switch(c.order){case'least':return missing(a)-missing(b);case'most':return missing(b)-missing(a);case'progress':return b.done/b.total-a.done/a.total;case'new':return Number(b.done===0)-Number(a.done===0);case'random':return (random.get(a.key)||0)-(random.get(b.key)||0);default:return 0}
 });
 return a.find(r=>c.mode!=='smart'||!c.chapters||load+missing(r)<=c.chapters||(n===0&&!externalCount&&missing(r)>c.chapters))||null
}
function tailStatus(r,j){
 if(!r)return 'not-loaded';
 if(!Number.isSafeInteger(r.total)||!Number.isSafeInteger(r.done)||r.total<=0||r.done<0||r.done>r.total)return 'invalid';
 if(r.done===r.total)return 'complete';
 if(j&&['pending','uncertain'].includes(j.status))return 'unconfirmed';
 if(r.busy||['active','open'].includes(r.task?.state))return 'busy';
 // A previous verified ending is sufficient if the log has disappeared.
 // If multiple or ambiguous present logs are detected, don't assume they ended.
 if(j&&['ended','confirmed'].includes(j.status)){
  if(r.task?.state==='ended')return 'ready';
  if(r.task?.state==='absent'&&(j.status==='confirmed'||j.endReason==='site-ended-incomplete'))return 'ready';
  return 'unknown';
 }
 if(j&&j.status!=='released')return 'unknown';
 return 'ready';
}
function retryEligible(r,c,j,selected,folder){
 const x=j[r.key];
 // Once a book was actually submitted, finish its last chapters even if the
 // initial scope was "new books" or there are now fewer chapters than the threshold.
 const retryCfg={...c,scope:'all',minMissing:1,maxMissing:0};
 return !!(c.autoRetry&&x?.status==='ended'&&x.endReason==='site-ended-incomplete'&&x.folder===folder&&
  retryAllowed(x,c)&&tailStatus(r,x)==='ready'&&
  eligible(r,retryCfg,{...j,[r.key]:{status:'released'}},selected));
}
function tailPlan(rows,journal,targets,attempted,c,cap){
 const rowMap=new Map(rows.map(r=>[r.key,r])),items=[...targets].map(key=>({key,row:rowMap.get(key),reason:tailStatus(rowMap.get(key),journal[key]),attempted:attempted.has(key)}));
 const p=pending(journal),external=rows.filter(r=>['active','open'].includes(r.task?.state)&&!['pending','uncertain'].includes(journal[r.key]?.status));
 const used=p.length+external.length,load=p.reduce((n,j)=>n+Math.max(1,j.total-j.done),external.reduce((n,r)=>n+Math.max(1,missing(r)),0));
 const ready=items.filter(x=>!x.attempted&&x.reason==='ready').sort((a,b)=>missing(a.row)-missing(b.row));
 const candidate=used<cap?ready.find(x=>!c.chapters||load+missing(x.row)<=c.chapters||!used):null;
 const ownPending=items.filter(x=>x.attempted&&journal[x.key]?.status==='pending').length;
 return {candidate:candidate?.row||null,ready:ready.length,used,ownPending,items};
}
function tailSummary(plan,seen){
 const open=plan.items.filter(x=>x.reason!=='complete'),reasons={};
 let remaining=0;
 for(const x of open){
  const r=x.row||seen.get(x.key);if(r)remaining+=Math.max(0,r.total-r.done);
  const k=x.attempted&&x.reason==='ready'?'still-incomplete':x.reason;
  reasons[k]=(reasons[k]||0)+1;
 }
 const labels={'not-loaded':'尚未載入','invalid':'章節數不明','unconfirmed':'原站尚未確認結束','busy':'原站忙碌／按鈕不可用','unknown':'原站狀態不明','ready':'本次未送出','still-incomplete':'已送出但仍有缺章'};
 return {open:open.length,remaining,reasons:Object.entries(reasons).map(([k,n])=>n+' 本'+(labels[k]||'尚未完成')).join('、')};
}
function retryAllowed(j,c){return c.unlimitedRetries||(j.attempts||1)<=c.retries}
function backoff(n){return Math.min(300000,30000*2**Math.min(4,Math.max(0,n-1)))}
function retryTime(j){return (j.finishedAt||j.at||0)+backoff(j.attempts||1)}
function hardFault(t){return /原站有開啟的對話視窗|未登录|未登入|登录失效|登入失效|请登录|請登入|无权限|無權限|账号异常|帳號異常|\b401\b|\b403\b|验证码|驗證碼/i.test(t)}
function recoveryDecision(fault,now,c,used,until,rateVisible=false){
 if(fault&&(hardFault(fault)||!c.autoResume))return 'pause';
 if(rateVisible||now<until||until&&used)return 'wait';
 return 'go'
}
function externalActive(rows,journal){return rows.filter(r=>['active','open'].includes(r.task?.state)&&!['pending','uncertain'].includes(journal[r.key]?.status)).length}
function schedulePlan(rows,c,journal,selected,priority,random,params){
 const {now,cap,batchCount,nextAt,draining,verified,lastSearch,folder,hidden,searchExhausted=false}=params;
 const jobs=pending(journal),external=externalActive(rows,journal),used=jobs.length+external,room=Math.max(0,cap-external);
 const externalLoad=rows.filter(r=>['active','open'].includes(r.task?.state)&&!['pending','uncertain'].includes(journal[r.key]?.status)).reduce((a,r)=>a+Math.max(1,missing(r)),0);
 const fresh=draining||!room?null:suggest(rows,c,journal,selected,priority,random,room,batchCount,externalLoad,external);
 const available=rows.some(r=>eligible(r,c,journal,selected)&&!r.busy);
 const usedChapters=jobs.reduce((sum,j)=>sum+Math.max(1,j.total-j.done),externalLoad);
 const canRetry=!(c.mode==='batch'&&batchCount>=room&&used>0)&&used<cap;
 const retries=!draining&&!available&&canRetry&&(verified||searchExhausted||!(c.autoScan||c.verify))?rows.filter(r=>retryEligible(r,c,journal,selected,folder)&&
  (c.mode!=='smart'||!c.chapters||usedChapters+missing(r)<=c.chapters||!used)):[];
 retries.sort((a,b)=>missing(a)-missing(b)||retryTime(journal[a.key])-retryTime(journal[b.key]));const retry=retries.find(r=>now>=retryTime(journal[r.key]));
 if(fresh||retry){
  const r=fresh||retry;
  if(hidden&&!c.background)return {kind:'background',used,cap};
  return {kind:now>=nextAt?'dispatch':'gap',row:r,retry:!fresh,used,cap};
 }
 if(retries.length&&jobs.length)return {kind:'retryWait',until:Math.min(...retries.map(r=>retryTime(journal[r.key]))),used,cap};
 if(jobs.some(j=>j.status==='uncertain')&&!jobs.some(j=>j.status==='pending')&&!external&&!rows.some(r=>journal[r.key]?.status==='uncertain'&&['active','open'].includes(r.task?.state)))return {kind:'uncertain',used,cap};
 if(draining)return {kind:used?'drain':'finish',used,cap};
 const busy=rows.filter(r=>eligible(r,c,journal,selected)&&r.busy).length;
 if(used){
  if(retries.length)return {kind:'retryWait',until:Math.min(...retries.map(r=>retryTime(journal[r.key]))),used,cap};
  if(c.autoScan&&!searchExhausted&&used<cap&&!available&&!busy&&!(c.mode==='batch'&&batchCount>=room)&&now-lastSearch>=Math.max(15000,c.poll*1000))return {kind:'seek',used,cap};
  return {kind:used>=cap?'slots':available?'chapters':'active',used,cap};
 }
 if(!verified&&(c.autoScan||c.verify))return {kind:'verify',used,cap};
 if(retries.length)return {kind:'retryWait',until:Math.min(...retries.map(r=>retryTime(journal[r.key]))),used,cap};
 if(busy)return {kind:'busy',busy,used,cap};
 if(rows.some(r=>journal[r.key]?.status==='confirmed'&&journal[r.key]?.recheckAt))return {kind:'recheck',used,cap};
 return {kind:'finish',used,cap};
}
function summarize(rows){
 const valid=rows.filter(r=>r.total>0&&r.done>=0&&r.done<=r.total);
 const total=valid.reduce((a,r)=>a+r.total,0),done=valid.reduce((a,r)=>a+r.done,0);
 return {books:rows.length,complete:valid.filter(r=>r.done===r.total).length,new:valid.filter(r=>r.done===0).length,partial:valid.filter(r=>r.done>0&&r.done<r.total).length,unknown:rows.length-valid.length,total,done,remaining:total-done,percent:total?100*done/total:0}
}
function phaseFor(rows,c,journal,selected){
 const a=rows.filter(r=>eligible(r,c,journal,selected));
 if(!a.length)return pending(journal).length?'normal':'verify';
 if(a.length<=c.tailThreshold&&a.some(r=>r.done>0))return 'tail';
 if(a.some(r=>r.done===0))return 'initial';
 return 'normal'
}
function phaseConfig(c,phase){return c.phaseStrategy&&phase==='tail'?{...c,order:'least'}:c}
function verification(all,current,coverage,c,journal,selected){
 const m=summarize(all),unmounted=all.filter(r=>!current.some(x=>x.key===r.key)).length;
 const remaining=all.filter(r=>r.done<r.total).length,available=current.filter(r=>eligible(r,c,journal,selected)).length;
 const filtered=remaining-all.filter(r=>eligible(r,c,journal,selected)).length;
 const pendingCount=pending(journal).length;
 return {m,unmounted,remaining,available,filtered,pendingCount,verified:!!coverage&&m.books>0&&!m.unknown&&!unmounted&&!remaining&&!pendingCount}
}
function observedGain(before,after){
 let gain=0;for(const r of after){const b=before.get(r.key);if(b&&b.total===r.total&&r.done>=b.done&&r.done<=r.total)gain+=r.done-b.done}return gain
}
function bookTaskStatus(text){
 const t=norm(text);
 const matches=[...t.matchAll(/有道翻[译譯]\s*((?:\[[^\]\n]{1,32}\]\s*){1,4})/g)];
 if(matches.length!==1)return {state:matches.length?'unknown':'absent',signature:''};
 const m=matches[0],labels=[...m[1].matchAll(/\[([^\]]+)\]/g)].map(x=>x[1].trim());
 const ended=labels.some(x=>/^(已结束|已結束|已完成|已停止|已取消|已失败|已失敗)$/.test(x));
 const active=labels.some(x=>/^(翻译中|翻譯中|正在翻译|正在翻譯|运行中|運行中|执行中|執行中|进行中|進行中|处理中|處理中|等待中|排队中|排隊中|未结束|未結束|已开始|已開始|翻译进行中|翻譯進行中|未完成|正在运行|正在運行)$/.test(x));
 const open=!ended&&!active&&labels.some(x=>/^(过期章节|過期章節|全部章节|全部章節|未翻译章节|未翻譯章節)$/.test(x))&&/第\s*\d+\s*次|原文\s*[/／]\s*[输輸]出|正在翻[译譯]/.test(t.slice(m.index));
 if(ended===active&&!open)return {state:'unknown',signature:''};
 // A compact fingerprint, not the actual translation log or text.
 let h=2166136261;for(const ch of t.slice(m.index,m.index+20000)){h^=ch.charCodeAt(0);h=Math.imul(h,16777619)}
 return {state:ended?'ended':active?'active':'open',signature:String(h>>>0)};
}
function reconcile(rows,journal,now){
 let changed=false,completed=0,ended=[],progressed=0,reopened=0;
 for(const r of rows){const j=journal[r.key];if(!j||!['pending','uncertain','ended','confirmed'].includes(j.status))continue;
 if(j.status==='confirmed'){
  // A book may briefly look complete and then show missing chapters again.
  // Require a stable incomplete count and an explicit ended status before reopening.
  if(r.total===j.total&&r.done>=0&&r.done<r.total&&!r.busy&&r.task?.state==='ended'){
   const sig=r.done+'/'+r.total;
   if(j.recheckSignature!==sig||!j.recheckAt){j.recheckSignature=sig;j.recheckAt=now;changed=true}
   else if(now-j.recheckAt>=2000){j.status='ended';j.done=r.done;j.finishedAt=now;j.endReason='site-ended-incomplete';j.progressAt=now;delete j.recheckAt;delete j.recheckSignature;changed=true;reopened++}
  }else if(j.recheckAt){delete j.recheckAt;delete j.recheckSignature;changed=true}
  continue
 }
 if(j.status==='ended'){if(r.total>=j.total&&r.done===r.total){j.status='confirmed';j.done=r.done;j.total=r.total;j.finishedAt=now;changed=true;completed++}continue}
 if(r.done>r.total||r.total<j.total||r.done<j.done)continue;
 if(r.total!==j.total){j.total=r.total;changed=true}
 if(r.done>j.done){progressed+=r.done-j.done;j.done=r.done;j.progressAt=now;delete j.stallReported;if(j.status==='uncertain')j.status='pending';changed=true}
 const task=r.task||{state:'unknown',signature:''};
 const active=['active','open'].includes(task.state);
 if(active){
  if(j.lastTaskSignature!==task.signature){j.lastTaskSignature=task.signature;j.taskProgressAt=now;delete j.stallReported;changed=true}
  if(j.status==='uncertain'){j.status='pending';changed=true}
 }
 if(j.lastTaskState!==task.state||now-(j.taskObservedAt||0)>=15000){j.lastTaskState=task.state;j.taskObservedAt=now;changed=true}
 if(r.done===r.total&&!active&&!r.busy){j.status='confirmed';j.progressAt=now;j.finishedAt=now;changed=true;completed++;continue}
 if((task.state==='active'||task.state==='open'&&j.dispatchTask&&['absent','ended'].includes(j.dispatchTask.state)&&j.dispatchTask.signature!==task.signature)&&!j.activeSeen){j.activeSeen=true;changed=true}
 // An already-visible old "ended" heading is NOT proof that this dispatch ended.
 // A new ended log also proves the round ended when every chapter failed.
 // An unchanged prior ended log is never sufficient.
 const freshEnd=task.state==='ended'&&!r.busy&&(j.activeSeen||
  (j.dispatchTask&&j.dispatchTask.state==='absent'&&task.signature)||
  (j.dispatchTask&&j.dispatchTask.signature!==task.signature&&task.signature));
 if(freshEnd){
  if(j.endSignature!==task.signature||!j.endSeenAt){j.endSignature=task.signature;j.endSeenAt=now;changed=true}
  else if(now-j.endSeenAt>=2000){j.status='ended';j.finishedAt=now;j.endReason='site-ended-incomplete';changed=true;ended.push({key:r.key,name:j.name,done:r.done,total:r.total,gain:r.done-(j.initialDone??r.done)})}
 }else if(j.endSeenAt){delete j.endSeenAt;delete j.endSignature;changed=true}
 }
 return {changed,completed,ended,progressed,reopened}
}
function expireJobs(journal,now,timeout){
 const expired=[];for(const [key,j] of Object.entries(journal)){
  const active=['active','open'].includes(j.lastTaskState)&&now-(j.taskObservedAt||0)<45000;
  if(j.status==='pending'&&!active&&now-Math.max(j.progressAt||j.at||0,j.taskProgressAt||0)>=timeout*60000){j.status='uncertain';expired.push(key)}
 }return expired
}
// Recovery uses the persisted journal as its source of truth, not mounted cards.
function recoveryEntries(journal,rows,now){
 const visibleRows=new Map(rows.map(r=>[r.key,r]));
 return Object.entries(journal).filter(([,j])=>j&&['pending','uncertain'].includes(j.status)).map(([key,j])=>{
  const r=visibleRows.get(key);
  return {key,name:j.name||'未命名小說',folder:j.folder||'舊版未記錄收藏夾',status:j.status,age:Math.max(0,now-(j.progressAt||j.at||now)),attempts:j.attempts||1,
   observed:!r?'目前未載入／無法配對':r.busy?'原站按鈕目前不可用':r.done===r.total?'畫面顯示已完成':r.task?.state==='ended'?'原站顯示已結束（需確認是否為本次）':r.done<j.done||r.total<j.total?'章節紀錄不同':'畫面可載入'}
 })
}
function releaseRecords(journal,keys,now){
 let count=0;
 for(const key of new Set(keys)){const j=journal[key];if(!j||!['pending','uncertain'].includes(j.status))continue;
  j.status='released';j.releasedAt=now;j.releaseReason='manual-confirmed-stopped';j.priorAttempts=j.attempts||1;j.attempts=0;count++
 }return count
}
function hiddenPending(journal,rows,folder){
 const mounted=new Set(rows.map(r=>r.key));
 return pending(journal).filter(j=>j.folder===folder||!j.folder).length>0 && Object.entries(journal).some(([key,j])=>['pending','uncertain'].includes(j.status)&&(j.folder===folder||!j.folder)&&!mounted.has(key))
}
function queueDiagnostics(rows,c,journal,selected){
 const incomplete=rows.filter(r=>r.total>0&&r.done>=0&&r.done<r.total);
 return {mounted:rows.length,incomplete:incomplete.length,busy:incomplete.filter(r=>r.busy).length,blocked:incomplete.filter(r=>blocked(r,journal[r.key])).length,eligible:incomplete.filter(r=>eligible(r,c,journal,selected)&&!r.busy).length,unconfirmed:pending(journal).length}
}
function rateLimited(text){return /(?:\b429\b|rate[ -]?limit|too many requests|限流|请求过于频繁|請求過於頻繁|操作过于频繁|操作過於頻繁|请求太频繁|請求太頻繁)/i.test(norm(text))}
function noticeFault(text,status='',dialog=false){
 const t=norm(text);if(!t)return '';
 if(dialog)return '原站有開啟的對話視窗，請先處理：'+t.slice(0,150);
 const fault=youdaoFault(t);if(fault)return fault;
 if(keyFallback(t)&&!rateLimited(t)&&!/未登录|未登入|翻译失败|翻譯失敗|请求失败|請求失敗|\berror\b|\bfailed\b/i.test(t))return '';
 if(rateLimited(t)||/失败|失敗|错误|錯誤|超时|超時|未登录|未登入|error|failed/i.test(t)&&status!=='success')return t;
 return ''
}
function busyReasons(e,style){
 const out=[],attr=k=>e.getAttribute(k),tokens=String(e.getAttribute('class')||e.className||'').split(/\s+/);
 if(e.disabled===true||e.hasAttribute?.('disabled')||e.matches?.(':disabled'))out.push('按鈕目前不能按');
 if(attr('aria-disabled')==='true'||e.closest?.('[aria-disabled="true"]'))out.push('網站暫停使用按鈕');
 if(attr('aria-busy')==='true')out.push('網站處理中');
 if(e.closest?.('[inert]'))out.push('網站暫停操作區域');
 if(style?.pointerEvents==='none')out.push('網站禁止點擊');
 if(tokens.some(t=>['disabled','is-disabled','n-button--disabled','el-button--disabled','ant-btn-disabled'].includes(t)))out.push('按鈕已停用');
 if(tokens.some(t=>['loading','is-loading','n-button--loading','el-button--loading','ant-btn-loading'].includes(t)))out.push('按鈕正在處理');
 if(e.getAttribute('data-disabled')==='true')out.push('按鈕已停用');
 if(e.getAttribute('data-loading')==='true'||e.getAttribute('data-state')==='loading')out.push('正在載入');
 return [...new Set(out)]
}
const themes={green:['#12664e','#ffffff','#20332c'],blue:['#2563eb','#ffffff','#172a42'],purple:['#7c3aed','#faf8ff','#2d2342'],orange:['#c65a12','#fffaf3','#3c2918'],dark:['#60a5fa','#18212e','#e7edf6']};
function luminance(hex){const z=hex.slice(1).match(/../g).map(x=>parseInt(x,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*z[0]+.7152*z[1]+.0722*z[2]}
const contrast=(a,b)=>{const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
const readable=bg=>contrast(bg,'#ffffff')>=contrast(bg,'#000000')?'#ffffff':'#000000';
function palette(c){const accent=c.accent,bg=c.panelBg,fg=contrast(c.panelText,bg)>=4.5?c.panelText:readable(bg);return {accent,bg,fg,onAccent:readable(accent),adjusted:fg!==c.panelText}}
function keyFallback(value){return /(?:无法获得key[,，、]?使用默认值|無法獲得key[,，、]?使用默認值|無法取得key[,，、]?使用預設值)/i.test(norm(value).replace(/\s+/g,''))}
function youdaoFault(value){
 const t=norm(value).replace(/\s+/g,'').toLowerCase();
 if(/无法访问有道rlog|無法訪問有道rlog|無法存取有道rlog/.test(t)||/rlogs\.youdao\.com/.test(t)&&/白名单|白名單|广告屏蔽|廣告屏蔽|无法访问|無法訪問|無法存取/.test(t))return '有道 rlog 連線異常（rlogs.youdao.com）：原站提示檢查廣告阻擋／白名單。等待原站跑完這一輪後再試。';
 return ''
}
if(test)return {normalize,defaults,eligible,suggest,reconcile,pending,blocked,busyReasons,palette,contrast,themes,youdaoFault,summarize,phaseFor,phaseConfig,verification,observedGain,expireJobs,recoveryEntries,releaseRecords,queueDiagnostics,rateLimited,noticeFault,hiddenPending,bookTaskStatus,keyFallback,schedulePlan,retryEligible,retryTime,externalActive,tailStatus,tailPlan,tailSummary,retryAllowed,backoff,recoveryDecision,hardFault};
const allowed=()=>location.origin==='https://n.novelia.cc'&&/^\/favorite\/local(?:\/|$)/.test(location.pathname);
if(!allowed()){alert('請先登入 Novelia 並開啟本地小說收藏頁。');return}
const id='novelia-youdao-pro',old=document.getElementById(id);
if(old){if(old.dataset?.version!=='2.1.4'){alert('頁面仍載有舊版有道工具。請先停止舊工具、重新整理，再使用 V2.1.4；不要同時開兩個版本。');return}old.hidden=false;old.shadowRoot?.getElementById('body')?.removeAttribute('hidden');const f=old.shadowRoot?.getElementById('fold');if(f)f.textContent='−';return}
if(document.getElementById('novelia-youdao-assistant-v1')){alert('請先重新整理頁面，並勿同時使用 V1.0 與 Pro。');return}
const route=location.href,K='novelia.youdao.pro.v11.',J=K+'journal',S=K+'settings',P=K+'profiles',L=K+'logs',T=K+'lastscan',F=K+'folders',folder=location.pathname;
const read=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}};
const write=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));return true}catch{return false}};
let cfg=normalize({...read(S,{}),...(initial||{})}),profiles=Object.assign(Object.create(null),read(P,{})),journal=Object.assign(Object.create(null),read(J,{})),logs=read(L,[]),rows=[],seen=new Map(),selected=new Set(),priority=new Map(),random=new Map(),known=new Set();
if(!Array.isArray(logs))logs=[];
let running=false,scanning=false,closed=false,epoch=0,release=null,observer=null,error='',nextAt=0,coolUntil=0,adaptiveCap=cfg.initial,batchCount=0,round=0,startAt=0,deadline=0,lastScan=read(T,0),draining=false,dirty=false,lastClicked='',restoreWatch=null;
let lastKeyWarning=0,serviceFailures=0,healthyBooks=0,serviceUntil=0,previousNotices=new Set(),probeMode=false;
function signalService(now,message,rate=false){
 if(!serviceUntil||now>=serviceUntil&&probeMode){serviceFailures++;healthyBooks=0;adaptiveCap=Math.max(1,Math.floor(adaptiveCap/2));serviceUntil=now+Math.max(backoff(serviceFailures),rate?cfg.cooldown*1000:0);probeMode=false;log(message+'；先等原站這一輪結束，再試一本。')}
 if(rate&&coolUntil<serviceUntil){coolUntil=serviceUntil;write(K+'coolUntil',coolUntil);write(K+'coolReason','原站明確限流')}
}
function gateService(current,now,fault){
 const used=pending(journal).length+externalActive(current,journal);
 if(fault&&hardFault(fault))return 'pause';
 if(fault){if(!cfg.autoResume)return 'pause';signalService(now,'網站暫時異常：'+fault.slice(0,140),rateLimited(fault))}
 if(!navigator.onLine){if(!cfg.autoResume)return 'pause';signalService(now,'網路中斷');state('網路中斷；連線恢復後自動繼續。');return 'wait'}
 const rateVisible=[...previousNotices].some(rateLimited);
 if(rateVisible&&now>=coolUntil){coolUntil=now+cfg.cooldown*1000;write(K+'coolUntil',coolUntil)}
 const until=Math.max(serviceUntil,coolUntil);
 const decision=recoveryDecision('',now,cfg,used,until&&(!probeMode||now<until)?until:0,rateVisible);
 if(decision==='wait'){state('暫時出錯，等原站現有 '+used+' 本結束，再自動重試'+(now<until?'（至少 '+Math.ceil((until-now)/1000)+' 秒）':'')+'。');return 'wait'}
 if(until&&!probeMode){probeMode=true;log('等待結束，先試一本，成功後再逐步加快。')}
 return 'go'
}
function effectiveCap(){return cfg.mode==='single'||probeMode&&healthyBooks<1?1:cfg.adaptive?adaptiveCap:cfg.parallel}let phase='idle',coverage=false,scanNote='尚未完整捲動掃描',baseline=new Map(),observed=0,finalCheck=null,parseIssues=0;
const host=document.createElement('div');host.id=id;host.dataset.version='2.1.4';document.body.append(host);const sh=host.attachShadow({mode:'open'});
const fields=[
 ['parallel','最多同時更新幾本','n'],['gap','每本點擊間隔（秒）','n'],['chapters','同時等待翻譯的章節總數（0＝不限）','n'],
 ['autoScan','自動捲動尋找下一本','b'],['verify','結束前再檢查一次所有小說','b'],['phaseStrategy','快翻完時先完成剩餘章節較少的書','b'],['tailThreshold','剩下幾本時優先收尾','n'],['scanDelay','每次捲動後等待（毫秒）','n'],['scanSteps','最多捲動幾次','n'],
 ['mode','更新方式','smart:翻完一本就補下一本（兼顧章節數）|parallel:翻完一本就補下一本（只看本數）|batch:整批翻完再換下一批|single:一次只翻一本'],
 ['initial','剛開始同時更新幾本','n'],['poll','每隔幾秒查看翻譯進度','n'],['adaptive','由少量開始，翻完後逐步增加本數','b'],
 ['order','小說更新順序','original:依網站順序|least:剩餘章節少的優先|most:剩餘章節多的優先|progress:快完成的優先|new:完全沒翻過的優先|random:隨機'],
 ['scope','更新哪些小說','all:所有未翻完的小說|new:完全沒翻過的小說|partial:只翻到一半的小說'],['minMissing','至少剩幾章才更新','n'],['maxMissing','最多剩幾章才更新（0＝不限）','n'],['query','書名必須包含','t'],['exclude','跳過包含這些文字的書（逗號分隔）','t'],['onlySelected','只更新自己勾選的小說','b'],
 ['limit','本次最多送出幾本（0＝不限，全部翻完）','n'],['minutes','最多執行幾分鐘（0＝不限）','n'],['endTime','幾點停止送出新小說（留空＝不限）','time'],
 ['timeout','多久沒看到進度就提醒（分鐘）','n'],['busyWait','原站更新按鈕不能按時等幾秒','n'],['cooldown','網站明確要求減速時等待幾秒','n'],['unlimitedRetries','自動補翻直到完成（不限次數）','b'],['retries','取消不限次數時，最多重試幾次','n'],['autoRetry','先翻其他小說，最後自動補翻剩餘章節','b'],['autoResume','連線／翻譯出錯後自動繼續','b'],['background','切換到其他分頁時繼續更新','b'],['follow','點擊更新時畫面是否跟著移動','off:不要移動|out:小說不在畫面時才移動|always:每次都移動'],['scrollMotion','畫面移動速度','smooth:平滑捲動|instant:立即跳轉'],['theme','介面顏色','green:森林綠|blue:晴空藍|purple:薰衣草紫|orange:琥珀橘|dark:深色|custom:自訂'],['accent','按鈕與標題顏色','color'],['panelBg','背景顏色','color'],['panelText','文字顏色','color'],['notify','全部翻完時通知我','b'],['collapse','開始後自動縮小面板','b'],['logs','保留幾筆操作紀錄','n']
];
const descriptions={
 parallel:'翻完一本就補下一本，直到本次要翻的小說都完成。實際本數也會受更新方式及章節數影響。',
 gap:'例如 3 秒：點完一本後至少等 3 秒再點下一本。',
 chapters:'避免一次送出太多章節；單本超過上限仍可單獨更新。只在兼顧章節數模式使用。',
 limit:'保持 0，才會一直接續更新，不會只翻前幾本。',
 timeout:'原站仍在翻譯時繼續等候；只有狀態不明時才提醒，不會重複送出。',
 initial:'開跑時使用的本數，最多不超過上方的設定。',
 autoScan:'找不到下一本時，工具會自己捲動網頁。',
 verify:'檢查是否還有未翻完的書，避免太早結束。'
};
const esc=s=>String(s).replace(/[&<>"']/g,z=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[z]));
const fieldHtml=([k,name,t])=>'<label class="field"><span>'+name+(descriptions[k]?'<small class="help">'+descriptions[k]+'</small>':'')+'</span>'+(t==='b'?'<input type="checkbox" id="f-'+k+'">':t==='n'?'<input type="number" id="f-'+k+'" min="'+ranges[k][0]+'" max="'+ranges[k][1]+'">':t==='t'||t==='time'||t==='color'?'<input type="'+(t==='time'?'time':t==='color'?'color':'text')+'" id="f-'+k+'">':'<select id="f-'+k+'">'+t.split('|').map(s=>{const [v,l]=s.split(':');return '<option value="'+v+'">'+l+'</option>'}).join('')+'</select>')+'</label>';
const fieldGroup=(...keys)=>keys.map(k=>fieldHtml(fields.find(f=>f[0]===k))).join('');
const quickPresets={stable:{parallel:2,initial:2,gap:10,chapters:100},normal:{parallel:5,initial:5,gap:3,chapters:200},fast:{parallel:8,initial:5,gap:3,chapters:300}};
sh.innerHTML=`<style>:host{all:initial;position:fixed;right:16px;bottom:16px;z-index:2147483647;color:#20332c;font:13px system-ui,sans-serif}
:host([hidden]){display:none!important}*{box-sizing:border-box}#panel{background:#fff;border:1px solid #aacbbd;box-shadow:0 10px 36px #142f2555;border-radius:13px;width:min(480px,calc(100vw - 32px));overflow:hidden;resize:horizontal;min-width:min(330px,95vw);max-width:95vw}
header{display:flex;align-items:center;gap:6px;background:#12664e;color:white;padding:10px 12px;cursor:move;touch-action:none}header strong{flex:1;font-size:15px}header button{flex:none;background:transparent;border-color:#ffffff66;color:white;font-size:19px;line-height:1;padding:4px 9px}
#body{max-height:min(82vh,780px);overflow:auto;padding:12px}button,input,select{font:inherit}button{border:1px solid #b5cbbf;background:#fff;border-radius:7px;color:#204235;padding:7px 9px;cursor:pointer;flex:1}button:hover{background:#eaf4ef}button:disabled{opacity:.45;cursor:default}.primary{background:#12664e;color:white;border-color:#12664e}.primary:hover{background:#07523c}.row{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:7px 0}
.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:5px}.tile{background:#eef5f1;text-align:center;padding:8px;border-radius:8px}.tile b{display:block;font-size:20px;color:#11664e}.state{padding:9px;background:#e8f3ee;border-radius:7px;overflow-wrap:anywhere;margin:8px 0}progress{width:100%;accent-color:#128160;height:13px}small{color:#557165}details{margin:9px 0;border:1px solid #d8e5dc;border-radius:8px;padding:8px}summary{cursor:pointer;font-weight:650}#list{max-height:235px;overflow:auto;margin:7px 0;border-radius:6px;background:#f6f8f7}.item{display:flex;align-items:center;gap:5px;border-bottom:1px solid #e1e8e3;padding:6px}.item span{flex:1;overflow-wrap:anywhere}.item button{flex:none;font-size:12px;padding:3px 6px}.item small{display:block}.field{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:6px 0}.field span{flex:1}input:not([type=checkbox]),select{min-width:0;max-width:55%;border:1px solid #b5cbbf;padding:5px;border-radius:5px}input[type=number]{width:76px}input[type=text]{width:150px}#log{white-space:pre-wrap;overflow-wrap:anywhere;max-height:145px;overflow:auto;background:#f5f7f5;padding:7px;font-size:11px}#dirty{color:#a26500}#body[hidden]{display:none}
:host{color:var(--fg,#20332c);--line:color-mix(in srgb,var(--fg) 24%,var(--bg));--soft:color-mix(in srgb,var(--accent) 10%,var(--bg));--surface:color-mix(in srgb,var(--fg) 5%,var(--bg))}#panel{background:var(--bg,#fff);border-color:var(--line)}header,.primary{background:var(--accent,#12664e);color:var(--on-accent,#fff);border-color:var(--accent)}header button{color:inherit;border-color:currentColor}button{background:var(--bg);color:var(--fg);border-color:var(--line)}button:hover,.primary:hover{background:var(--soft);color:var(--fg)}header button:hover{background:var(--bg);color:var(--fg)}.tile,.state{background:var(--soft)}.tile b{color:var(--fg)}progress,input[type=checkbox]{accent-color:var(--accent)}small{color:var(--fg)}details,.item{border-color:var(--line)}#list,#log{background:var(--surface)}input:not([type=checkbox]),select{color:var(--fg);background:var(--bg);border-color:var(--line)}input[type=color]{width:68px;height:30px;padding:3px}#dirty{color:var(--fg);text-decoration:underline}.help{display:block;font-size:11px;font-weight:400;opacity:.78;margin-top:3px;line-height:1.4}.field{padding:5px 0;border-bottom:1px solid var(--line);align-items:flex-start}.field input,.field select{flex-shrink:0}.field select{max-width:52%}.quickInfo{line-height:1.5;padding:8px;background:var(--soft);border-radius:7px}.subgroup{margin:6px 0}.actions button{min-height:38px;font-weight:650}.liveBook{padding:7px 0;border-bottom:1px solid var(--line)}.liveBook:last-child{border:0}.liveBook strong{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px}.liveBook .row{margin:3px 0;justify-content:space-between}.liveBook small{font-size:11px}.liveBook progress{height:8px;display:block}.liveList{max-height:230px;overflow:auto}.liveBook button{flex:none;padding:3px 6px;font-size:11px}#endedRow{display:grid;grid-template-columns:minmax(0,1fr);gap:8px;padding:10px;margin:10px 0;background:var(--soft);border:1px solid var(--line);border-radius:8px}#retryEnded{width:100%;min-width:0;min-height:42px;flex:none;white-space:normal;line-height:1.4;font-weight:650;word-break:normal;overflow-wrap:anywhere}#endedCount{display:block;line-height:1.5;overflow-wrap:anywhere;min-width:0}[hidden]{display:none!important}</style>
<section id="panel"><header id="head"><strong>有道自動更新 · Pro V2.1.4</strong><button title="收合／展開（不停止任務）" id="fold">−</button><button title="關閉並停止送出" id="close">×</button></header><div id="body">
<div class="stats"><div class="tile">找到小說<b id="total">0</b></div><div class="tile">已完成<b id="done">0</b></div><div class="tile">待更新<b id="todo">0</b></div><div class="tile">等待翻完<b id="active">0</b></div><div class="tile">卡住待確認<b id="failed">0</b></div><div class="tile">剩餘章節<b id="remaining">0</b></div></div>
<progress id="progress" max="100" value="0"></progress><small id="detail"></small><div class="state"><b id="phase">尚未開始</b> · <span id="chapterStats"></span><br><small id="speed"></small><br><small id="coverage"></small></div><div id="state" class="state">掃描中</div><div id="recoveryHint" class="state" hidden><span id="recoveryText"></span><details><summary>查看上次未確認的任務</summary><div id="recoveryList"></div></details><div class="row"><button id="recoverQuick" class="primary">解除上次卡住的任務（全部）</button></div></div>
<div class="row actions"><button id="start" class="primary">開始／繼續</button><button id="pause">暫停</button><button id="stop">停止</button></div><div class="row" id="endedRow" hidden><button id="retryEnded" class="primary">補翻剩餘章節（直接開始）</button><small id="endedCount"></small></div><div class="quickInfo" id="quickInfo"></div><details id="liveDetails" open><summary>正在更新的小說 <span id="liveCount"></span></summary><div id="liveList" class="liveList"></div></details><div class="row"><button id="diagnoseMain">下載問題檢查檔</button><button id="versionCheck">檢查版本</button></div><div class="row" id="keepGoingRow" hidden><button id="keepGoing">取消本數／時間限制，持續翻完</button></div>
<details><summary>小說清單與選擇</summary><div class="row"><button id="scan">重新讀取清單</button><button id="scroll">捲動找所有小說</button></div><div class="row"><button id="selectAll">全選未翻完</button><button id="selectNone">清除勾選</button><button id="selectOnly">只翻勾選</button><button id="exportTasks">匯出</button><button id="diagnose">檢查按鈕</button><button id="locateLast">找上次點擊的書</button></div><small>★ 優先。點擊鈕在開始前重新核對；異常不會自動重送。</small><div id="list"></div></details>
<details><summary>翻譯紀錄與收藏夾</summary><div class="row"><button id="report">匯出完整報告</button><button id="folderSave">記錄收藏夾的目前進度</button></div><small>僅記錄已操作的收藏夾；點選連結後再開始。只顯示上次記錄的進度。</small><div id="folders"></div><div id="history"></div></details>
<details id="settings"><summary>常用設定 <span id="dirty"></span></summary>
<small>選擇速度或自行修改數字，再按「儲存設定」。一般只需要調整這三項。</small>
<div class="row"><button id="presetStable">穩定</button><button id="presetNormal">均衡（預設）</button><button id="presetFast">較快</button></div>
${fieldGroup('parallel','gap','chapters')}
<div class="row"><button id="save" class="primary">儲存設定</button><button id="cancelSettings">取消修改</button><button id="defaults">恢復預設</button></div>
<details><summary>進階設定（平常不用改）</summary>
<details class="subgroup"><summary>更新方式與順序</summary>${fieldGroup('mode','initial','adaptive','order','phaseStrategy','tailThreshold','poll','background')}</details>
<details class="subgroup"><summary>選擇要翻哪些書</summary>${fieldGroup('scope','minMissing','maxMissing','query','exclude','onlySelected')}</details>
<details class="subgroup"><summary>何時停止（預設全部翻完）</summary>${fieldGroup('limit','minutes','endTime')}</details>
<details class="subgroup"><summary>找小說及確認完成</summary>${fieldGroup('autoScan','verify','scanDelay','scanSteps')}</details>
<details class="subgroup"><summary>卡住或出錯時</summary>${fieldGroup('timeout','busyWait','cooldown','unlimitedRetries','retries','autoRetry','autoResume','logs')}</details>
<details class="subgroup"><summary>外觀、畫面移動與通知</summary>${fieldGroup('theme','accent','panelBg','panelText','follow','scrollMotion','notify','collapse')}<small id="colorHint"></small><button id="notification">允許瀏覽器通知</button></details>
<details class="subgroup"><summary>儲存自己的設定與備份</summary><div class="row"><select id="profile" aria-label="已儲存的設定"></select><button id="applyProfile">載入</button><button id="saveProfile">另存</button><button id="delProfile">刪除</button></div>
<div class="row"><button id="exportSettings">匯出設定</button><button id="importSettings">匯入設定</button><button id="personal">備份設定</button></div></details>
</details><small>修改進階設定後，一樣按上方「儲存設定」。</small></details>
<details><summary>操作紀錄與卡住時的處理</summary><div class="row"><button id="recoverOld" class="primary">解除上次卡住的任務（全部）</button><button id="retry">單本重新試一次（先確認原站已停止）</button><button id="clearLogs">清除紀錄</button></div><div id="log"></div><small>上次未確認的任務仍會佔用名額。若原站實際已停止更新，用「解除上次卡住的任務」釋放所有本機未確認紀錄（包含其他收藏夾），不需要找到原本書卡；不會直接重送。</small></details>
</div></section>`;
const $=k=>sh.getElementById(k),state=t=>{$('state').textContent=t};
function log(t){logs.unshift(new Date().toLocaleTimeString('zh-TW')+' '+t);logs=logs.slice(0,cfg.logs);$('log').textContent=logs.join('\n');write(L,logs)}
function saveJournal(){if(!write(J,journal))throw Error('無法儲存防重複紀錄，已禁止送出')}
const pattern=/(?:总计|總計|总計|總计)\s*[:：]?\s*([\d,]+)\s*(?:[/／|｜·]\s*)?有道\s*[:：]?\s*([\d,]+)/g;
const btnSelector='button,[role="button"],input[type="button"]',visible=e=>e.isConnected&&e.getClientRects().length>0&&getComputedStyle(e).visibility!=='hidden'&&getComputedStyle(e).display!=='none',label=e=>norm(e.tagName==='INPUT'?e.value:e.textContent);
const isUpdate=e=>[label(e),norm(e.getAttribute('aria-label')),norm(e.getAttribute('title'))].some(t=>/^(更新有道|更新有道翻[译譯])$/.test(t));
const reasons=e=>busyReasons(e,getComputedStyle(e));const disabled=e=>reasons(e).length>0;
function parse(){
 const found=[],counts=new Map();
 for(const b of document.querySelectorAll(btnSelector)){if(!isUpdate(b)||!visible(b))continue;
 for(let e=b.parentElement,depth=0;e&&e!==document.body&&depth<14;e=e.parentElement,depth++){
 const tx=norm(e.textContent),matches=[...tx.matchAll(pattern)],buttons=[...e.querySelectorAll(btnSelector)].filter(isUpdate);
 if(matches.length>1||buttons.length>1)break;if(matches.length!==1||buttons.length!==1||buttons[0]!==b)continue;
 const m=matches[0],total=Number(m[1].replace(/,/g,'')),done=Number(m[2].replace(/,/g,'')),name=tx.slice(0,m.index).trim();
 if(!name)continue;if(name.length>800||!Number.isSafeInteger(total)||!Number.isSafeInteger(done)||total<0||done<0)break;
 const link=[...e.querySelectorAll('a[href]')].find(a=>norm(a.textContent)===name),key=link?name+'|'+link.href:name;
 let task={state:'unknown',signature:''};
 for(let box=e,level=0;box&&box!==document.body&&level<8;box=box.parentElement,level++){
  const boxText=norm(box.textContent),stats=[...boxText.matchAll(pattern)],updates=[...box.querySelectorAll(btnSelector)].filter(isUpdate);
  if(stats.length!==1||updates.length!==1||updates[0]!==b)break;
  task=bookTaskStatus(boxText.slice(stats[0].index+stats[0][0].length));
  if(['active','open','ended'].includes(task.state))break;
 }
 const why=reasons(b);if(['active','open'].includes(task.state))why.push('原站顯示正在翻譯');found.push({key,name,total,done,b,e,busy:why.length>0,why,task});counts.set(key,(counts.get(key)||0)+1);break
 }}const unique=found.filter(r=>counts.get(r.key)===1);
 const buttons=[...document.querySelectorAll(btnSelector)].filter(b=>isUpdate(b)&&visible(b)).length;
 const stats=[...norm(document.body.textContent).matchAll(pattern)].length;
 parseIssues=Math.max(0,buttons-unique.length,stats-unique.length);
 return unique
}
function refresh(){
 rows=parse();for(const r of rows){seen.set(r.key,{key:r.key,name:r.name,total:r.total,done:r.done});if(!known.has(r.key)){known.add(r.key);if(!cfg.onlySelected)selected.add(r.key);random.set(r.key,Math.random())}}
 if(running){const x=reconcile(rows,journal,Date.now());if(x.changed)saveJournal();
 if(x.reopened)log(x.reopened+' 本重新出現未翻章節，已安排最後補翻。');
 if(x.completed){
  healthyBooks+=x.completed;
  if(probeMode){probeMode=false;serviceUntil=0;serviceFailures=0;coolUntil=0;write(K+'coolUntil',0)}
  if(healthyBooks>=2){if(cfg.adaptive)adaptiveCap=Math.min(cfg.parallel,adaptiveCap+1);healthyBooks=0}
  log('確認 '+x.completed+' 本完成')
 }
 for(const j of x.ended){healthyBooks=0;if(cfg.adaptive)adaptiveCap=Math.max(1,Math.floor(adaptiveCap/2));if(j.gain<=0&&cfg.autoResume)signalService(Date.now(),'這一輪沒有成功章節');log('原站已結束，仍剩 '+(j.total-j.done)+' 章；'+(cfg.autoRetry?'稍後自動補翻：':'未開啟自動補翻：')+j.name)}
 for(const j of pending(journal)){
  const now=Date.now();
  if(j.status==='pending'&&['active','open'].includes(j.lastTaskState)&&now-(j.taskObservedAt||0)<45000&&now-Math.max(j.progressAt||j.at,j.taskProgressAt||0)>=cfg.timeout*60000&&!j.stallReported){
   j.stallReported=true;saveJournal();if(cfg.autoResume)signalService(now,'原站仍在翻譯，但進度長時間沒有變化');else if(cfg.adaptive)adaptiveCap=Math.max(1,Math.floor(adaptiveCap/2));
  }
 }
 }
 const all=[...seen.values()],p=pending(journal),m=summarize(all),wait=rows.filter(r=>eligible(r,cfg,journal,selected)&&!r.busy),waiting=rows.filter(r=>eligible(r,cfg,journal,selected)&&r.busy).length;
 $('total').textContent=all.length;$('done').textContent=m.complete;$('todo').textContent=wait.length;$('active').textContent=p.filter(j=>j.status==='pending').length;$('failed').textContent=p.filter(j=>j.status==='uncertain').length;$('remaining').textContent=all.reduce((a,r)=>a+missing(r),0);
 $('progress').value=m.percent;
 const incompleteHere=rows.filter(r=>r.total>0&&r.done>=0&&r.done<r.total),endedCount=Object.values(journal).filter(j=>j.folder===folder&&j.status==='ended').length;
 $('endedRow').hidden=running||scanning||(!incompleteHere.length&&!endedCount);$('endedCount').textContent=incompleteHere.length+' 本目前尚未翻完。每本再試一次，不捲動、不受原本的篩選與停止條件限制。';$('retryEnded').disabled=running||scanning;
 const recovery=recoveryEntries(journal,rows,Date.now());
 $('recoveryHint').hidden=!recovery.length||running&&!recovery.some(j=>j.status==='uncertain');
 const unknown=recovery.filter(j=>j.status==='uncertain');
 $('recoveryText').textContent=unknown.length?'有 '+unknown.length+' 本尚未確認是否翻完（可能在其他收藏夾）。工具會繼續查看；只有確定原站已停止才需要手動解除。':recovery.length?'上次送出的 '+recovery.length+' 本仍待原站確認，開始後會繼續查看。':'';
 const recoveryBox=$('recoveryList'),recoveryKey=JSON.stringify(recovery.map(r=>[r.key,r.folder,r.status,r.observed]));
 if(recoveryBox.dataset.key!==recoveryKey){recoveryBox.dataset.key=recoveryKey;recoveryBox.replaceChildren();for(const r of recovery){const item=document.createElement('div');item.className='item';const t=document.createElement('span');t.textContent=r.name;const sm=document.createElement('small');sm.textContent=(r.folder===folder?'目前收藏夾':r.folder)+' ｜ '+(r.status==='uncertain'?'逾時未確認':'尚未確認')+' ｜ '+r.observed;t.append(sm);item.append(t);recoveryBox.append(item)}}
 $('recoverQuick').disabled=running||scanning;
 if(running){for(const r of all){if(!baseline.has(r.key))baseline.set(r.key,r)}observed=observedGain(baseline,all)}
 const elapsed=Math.max(0,(Date.now()-startAt)/60000),rate=running&&elapsed>=.25?observed/elapsed:0;
 $('phase').textContent=({idle:'尚未開始',scan:'完整掃描',initial:'開始翻譯',normal:'持續更新下一本',tail:'最後幾本',verify:'最後檢查',done:'確認完成',paused:'已停止／待續'}[phase]||phase);
 $('chapterStats').textContent=m.done+'/'+m.total+' 章（'+m.percent.toFixed(1)+'%）｜未翻 '+m.new+' 本／部分 '+m.partial+' 本';
 $('speed').textContent='本輪觀察新增 '+observed+' 章'+(rate>=.1?' ｜ 約 '+rate.toFixed(1)+' 章/分 ｜ 全部已辨識剩餘估計 '+Math.ceil(m.remaining/rate)+' 分':' ｜ 尚無法估計完成時間');
 $('coverage').textContent=scanNote+' ｜ 目前讀到 '+rows.length+'/'+all.length+' ｜ 無法辨認 '+parseIssues+' ｜ 數字待確認 '+m.unknown;
 
 $('detail').textContent=({smart:'按本數及章節數更新',parallel:'按本數更新',batch:'整批更新',single:'逐本更新'}[cfg.mode])+' ｜ '+cfg.gap+' 秒 ｜ 按鈕暫不可用 '+waiting+' ｜ 本輪點擊 '+round+' ｜ 同時更新上限 '+(cfg.mode==='single'?1:cfg.adaptive?adaptiveCap:cfg.parallel)+' ｜ '+(lastScan?'上次掃描 '+new Date(lastScan).toLocaleTimeString('zh-TW'):'未掃描');
 renderActive();renderList();
 return rows
}
function renderActive(){
 const box=$('liveList'),now=Date.now(),active=Object.entries(journal).filter(([,j])=>['pending','uncertain','ended'].includes(j.status)&&
  (j.status!=='ended'||j.folder===folder));
 $('liveCount').textContent='（'+(active.filter(([,j])=>j.status!=='ended').length+externalActive(rows,journal))+' 本等待）';
 const data=active.map(([key,j])=>{const r=rows.find(x=>x.key===key);return {key,name:j.name,done:r?.done??j.done,total:r?.total??j.total,status:j.status==='ended'&&['active','open'].includes(r?.task?.state)?'external':j.status,site:r?.task?.state||'unknown',loaded:!!r,age:Math.floor(Math.max(0,now-(j.progressAt||j.at||now))/1000),attempts:j.attempts||1}}).sort((a,b)=>Number(a.status==='ended')-Number(b.status==='ended'));
 for(const r of rows.filter(r=>['active','open'].includes(r.task?.state)&&!active.some(([key])=>key===r.key))){data.push({key:r.key,name:r.name,done:r.done,total:r.total,status:'external',site:'active',loaded:true,age:0,attempts:0})}
 const signature=JSON.stringify(data);
 if(box.dataset.key===signature)return;box.dataset.key=signature;box.replaceChildren();
 if(!data.length){box.textContent='目前沒有等待中的小說。按開始即可更新。';return}
 for(const j of data){
  const card=document.createElement('div');card.className='liveBook';const name=document.createElement('strong');name.textContent=j.name;name.title=j.name;
  const bar=document.createElement('progress');bar.max=Math.max(1,j.total||1);bar.value=Math.min(bar.max,Math.max(0,j.done||0));
  const line=document.createElement('div');line.className='row';const left=document.createElement('span');left.textContent=j.done+'/'+j.total+' 章，剩 '+Math.max(0,j.total-j.done)+' 章';
  const btn=document.createElement('button');btn.textContent='查看原站';btn.disabled=!j.loaded;btn.onclick=()=>locateKey(j.key);line.append(left,btn);
  const desc=document.createElement('small');desc.textContent=(j.status==='external'?'原站正在翻譯（非本次工具送出）':j.status==='ended'?'原站已結束，尚未翻完':j.status==='uncertain'?'尚未確認原站是否已結束':['active','open'].includes(j.site)?'原站翻譯中':j.site==='ended'?'原站顯示已結束，正在核對':!j.loaded?'尚未讀到原站小說':'等待原站進度')+' ｜ '+(j.status==='ended'?'已送出 '+j.attempts+' 次；'+(!cfg.autoRetry?'自動補翻已關閉':j.attempts>cfg.retries?'自動補翻次數已用完':'還可自動補翻 '+Math.max(0,cfg.retries-j.attempts+1)+' 次'):Math.floor(j.age/60)+' 分 '+(j.age%60)+' 秒無新增章節');
  card.append(name,bar,line,desc);box.append(card)
 }
}
let lastList='';function renderList(){
 const all=[...seen.values()];const data=all.map(r=>[r,selected.has(r.key),priority.has(r.key),journal[r.key]?.status,rows.find(x=>x.key===r.key)?.why||[],rows.some(x=>x.key===r.key),eligible(r,cfg,journal,selected)]);
 const key=JSON.stringify(data);$('selectOnly').textContent=cfg.onlySelected?'只翻勾選：開':'只翻勾選：關';if(key===lastList)return;lastList=key;
 const list=$('list');list.replaceChildren();
 for(const [r,checked,star,status,why,loaded,allowedByFilter] of data.filter(([r])=>r.done!==r.total||journal[r.key]?.status==='pending'||journal[r.key]?.status==='uncertain')){
 const el=document.createElement('div');el.className='item';const check=document.createElement('input');check.type='checkbox';check.checked=checked;check.onchange=()=>{if(check.checked)selected.add(r.key);else selected.delete(r.key);lastList='';refreshSafe()};el.append(check);
 const span=document.createElement('span'),sm=document.createElement('small');span.textContent=r.name;sm.textContent=r.done+'/'+r.total+' ｜ '+(r.done>r.total?'數字異常':status==='pending'?'等待翻完'+(rows.find(x=>x.key===r.key)?.task?.state==='ended'?'（原站顯示已結束，正在核對）':''):status==='uncertain'?'卡住待確認':status==='ended'?'原站已結束，尚未翻完':!loaded?'尚未載入':why.length?'原站按鈕暫不可用：'+why.join('、'):status==='confirmed'&&blocked(r,journal[r.key])?'已送出':!allowedByFilter?'被篩選／不在本輪範圍':'待翻譯');span.append(sm);el.append(span);
 const b=document.createElement('button');b.textContent=star?'★':'☆';b.title='優先更新';b.onclick=()=>{if(priority.has(r.key))priority.delete(r.key);else priority.set(r.key,Date.now());lastList='';refreshSafe()};el.append(b);const locateBtn=document.createElement('button');locateBtn.textContent='定位';locateBtn.title='滑至此小說（不會更新）';locateBtn.disabled=!loaded;locateBtn.onclick=()=>locateKey(r.key);el.append(locateBtn);list.append(el)
 }
 if(!list.children.length)list.textContent='無待翻譯項目（以已辨識清單為準）'
}
function onScreen(e){if(!e?.isConnected||!e.getBoundingClientRect)return false;const r=e.getBoundingClientRect();let top=0,bottom=innerHeight,left=0,right=innerWidth;
 for(let p=e.parentElement;p&&p!==document.body;p=p.parentElement){const st=getComputedStyle(p),box=p.getBoundingClientRect?.();if(!box)continue;if(/auto|scroll|hidden|clip/.test(st.overflowY||'')){top=Math.max(top,box.top);bottom=Math.min(bottom,box.bottom)}if(/auto|scroll|hidden|clip/.test(st.overflowX||'')){left=Math.max(left,box.left);right=Math.min(right,box.right)}}
 return r.top>=top&&r.bottom<=bottom&&r.left>=left&&r.right<=right}
function locate(r,manual=false){const target=r?.b?.isConnected?r.b:r?.e?.isConnected?r.e:null;if(!target||typeof target.scrollIntoView!=='function')return false;if(!manual&&(cfg.follow==='off'||document.hidden||cfg.follow==='out'&&onScreen(target)))return false;
 try{target.scrollIntoView({block:'center',inline:'nearest',behavior:cfg.scrollMotion==='smooth'?'smooth':'instant'});r.e?.animate?.([{outline:'3px solid '+cfg.accent,outlineOffset:'2px'},{outline:'3px solid transparent',outlineOffset:'2px'}],{duration:1800,easing:'ease-out'});return true}catch{return false}}
function locateKey(key){const r=parse().find(x=>x.key===key);if(!r){state('目前尚未載入此小說，請先捲動載入。');return}if(locate(r,true))state('已定位：'+r.name+'（不會更新）');else state('目前無法定位此項目。')}
function paint(c){const p=palette(c);for(const [k,v] of Object.entries({accent:p.accent,bg:p.bg,fg:p.fg,'on-accent':p.onAccent}))host.style.setProperty('--'+k,v);$('colorHint').textContent=p.adjusted?'文字與背景對比不足，已自動使用黑／白文字。':'配色已預覽；儲存後保留。'}
function refreshSafe(){try{refresh()}catch(e){if(running)halt('安全停止：'+e.message);else state('檢查失敗：'+e.message)}}
const sleepers=new Set();
function wakeScheduler(){if(document.hidden)return;for(const wake of [...sleepers])wake()}
document.addEventListener('visibilitychange',wakeScheduler);window.addEventListener('focus',wakeScheduler);window.addEventListener('pageshow',wakeScheduler);window.addEventListener('online',wakeScheduler);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const pollSleep=ms=>new Promise(resolve=>{const wake=()=>{clearTimeout(timer);sleepers.delete(wake);resolve()};const timer=setTimeout(wake,ms);sleepers.add(wake)}),still=g=>!closed&&epoch===g&&allowed()&&location.href===route;
function quickSummary(){const mode=({smart:'翻完一本接下一本',parallel:'翻完一本接下一本',batch:'整批翻完再換下一批',single:'一次一本'}[cfg.mode]);const limits=[cfg.limit?'最多送出 '+cfg.limit+' 本':'',cfg.minutes?'最多 '+cfg.minutes+' 分鐘':'',cfg.endTime?'到 '+cfg.endTime+' 停止':''].filter(Boolean);$('quickInfo').textContent=mode+'｜最多同時 '+(cfg.mode==='single'?1:cfg.parallel)+' 本｜每本至少間隔 '+cfg.gap+' 秒｜'+(limits.length?limits.join('、'):'不限本數，持續更新至完成')+(cfg.onlySelected?'｜只翻勾選的書':'');$('keepGoingRow').hidden=!limits.length}
function syncFields(){for(const [k,,t] of fields){if(t==='b')$('f-'+k).checked=cfg[k];else $('f-'+k).value=cfg[k]}dirty=false;$('dirty').textContent='';paint(cfg);quickSummary()}
function draft(){const x={};for(const [k,,t] of fields)x[k]=t==='b'?$('f-'+k).checked:$('f-'+k).value;return normalize(x)}
function markDirty(k){dirty=true;$('dirty').textContent='未儲存';if(k==='theme'){const p=themes[$('f-theme').value];if(p){$('f-accent').value=p[0];$('f-panelBg').value=p[1];$('f-panelText').value=p[2]}}else if(['accent','panelBg','panelText'].includes(k))$('f-theme').value='custom';if(['theme','accent','panelBg','panelText'].includes(k))paint(draft())}
function apply(c,persist=true){cfg=normalize(c);if(running&&startAt){deadline=stopDeadline(cfg.endTime,startAt);nextAt=Math.max(Date.now(),...Object.values(journal).map(j=>(j.at||0)+cfg.gap*1000))}if(persist&&!write(S,cfg)){state('設定儲存失敗，僅套用本頁')}adaptiveCap=Math.max(1,Math.min(adaptiveCap,cfg.parallel));if(!running)adaptiveCap=cfg.initial;syncFields();lastList='';refreshSafe()}
function profileList(){const opts={穩定優先:{...defaults,parallel:2,initial:2,gap:10,chapters:100},均衡模式:defaults,效率優先:{...defaults,parallel:8,initial:5,chapters:300},...profiles};$('profile').replaceChildren();for(const k of Object.keys(opts)){const o=document.createElement('option');o.value=k;o.textContent=k;$('profile').append(o)}return opts}
function download(name,content,type='text/plain'){const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function recordKeyWarning(){const now=Date.now();if(now-lastKeyWarning<60000)return;lastKeyWarning=now;log('網站提示：有道 Key 取得失敗，原站改用預設值。先觀察實際翻譯進度，不直接停止。')}
function notices(){
 const dialogs=[...document.querySelectorAll('[role="dialog"],.n-dialog')].filter(e=>visible(e)&&e.getAttribute('data-state')!=='closed');
 if(dialogs.length)return dialogs.map(e=>noticeFault(e.textContent,'',true)).filter(Boolean);
 const elements=[...document.querySelectorAll('[role="region"][aria-label*="通知"] li[data-status],.n-message,.n-notification,.el-message,.ant-message-notice,[role="alert"],[role="status"]')].filter(e=>visible(e)&&e.getAttribute('aria-hidden')!=='true'&&e.getAttribute('data-state')!=='closed');
 return [...new Set(elements.map(e=>{if(running&&keyFallback(e.textContent))recordKeyWarning();return noticeFault(e.textContent,e.getAttribute('data-status')||'')}).filter(Boolean))]
}
function catchYoudao(t){if(running&&keyFallback(t))recordKeyWarning();const fault=youdaoFault(t);if(fault&&running){if(!error)error=fault;else if(!error.includes(fault))error+=' ｜ '+fault;return true}return false}
function watchYoudao(){
 // Only recognize two known messages; do not save or transmit other console contents.
 const c=globalThis.console,restores=[];
 if(c)for(const k of ['warn','error','log','info']){const fn=c[k];if(typeof fn!=='function')continue;const wrapper=function(...args){if(running){for(const a of args){if(typeof a==='string'||a instanceof Error)catchYoudao(typeof a==='string'?a:a.message)}catchYoudao(args.filter(a=>typeof a==='string').join(' '))}return Reflect.apply(fn,this,args)};try{c[k]=wrapper;if(c[k]===wrapper)restores.push(()=>{if(c[k]===wrapper)c[k]=fn})}catch{}}
 const handle=e=>{const v=e?.message??e?.reason;if(typeof v==='string'||v instanceof Error)catchYoudao(typeof v==='string'?v:v.message)};
 if(typeof globalThis.addEventListener==='function'){globalThis.addEventListener('error',handle);globalThis.addEventListener('unhandledrejection',handle);restores.push(()=>{globalThis.removeEventListener('error',handle);globalThis.removeEventListener('unhandledrejection',handle)})}
 return ()=>{for(const f of restores)try{f()}catch{}}
}
function readMutations(m){
 for(const x of m){if(host.contains(x.target))continue;
 if(x.type==='characterData')catchYoudao(x.target.textContent);
 // Include appended log elements or separate text nodes, but not the whole document.
 for(const n of x.addedNodes||[])if(n!==host)catchYoudao(n.textContent);
 if(x.type==='characterData'&&x.target.parentElement&&x.target.parentElement.textContent.length<1000)catchYoudao(x.target.parentElement.textContent)
 }
 monitor()
}
function monitor(){const n=notices(),fresh=n.find(t=>hardFault(t))||n.find(t=>!previousNotices.has(t));previousNotices=new Set(n);if(fresh&&(!error||hardFault(fresh)))error=fresh}
function controls(){$('start').disabled=running||scanning;$('scan').disabled=running||scanning;$('scroll').disabled=running||scanning;$('pause').disabled=!running&&!scanning;$('stop').disabled=!running&&!scanning;$('retry').disabled=running||scanning;$('recoverOld').disabled=running||scanning;$('recoverQuick').disabled=running||scanning;$('retryEnded').disabled=running||scanning}
function halt(t){if(phase!=='done')phase='paused';epoch++;running=false;scanning=false;observer?.disconnect();observer=null;restoreWatch?.();restoreWatch=null;release?.();release=null;state(t);log(t);controls();refreshSafe()}
function scan(){coverage=false;scanNote='只讀取目前網頁已載入的小說';finalCheck=null;phase='idle';seen.clear();lastScan=Date.now();write(T,lastScan);refreshSafe();state(rows.length?'小說已讀取，按開始即可更新。'+(cfg.onlySelected?'（只翻勾選模式，請選取小說）':''):'找不到唯一配對的小說；請確認列表已載入。');controls()}
async function sweep(g,seek=false){
 const checking=seek==='pending',retrySearch=seek==='retry';
 if(!checking){coverage=false;finalCheck=null;scanNote='掃描中';if(!pending(journal).length)seen.clear()}
 else scanNote='尋找先前送出的小說';
 refresh();let issues=parseIssues;
 const targets=new Set(checking?Object.entries(journal).filter(([key,j])=>['pending','uncertain'].includes(j.status)&&(j.folder===folder||!j.folder)&&!rows.some(r=>r.key===key)).map(([key])=>key):[]);
 if(checking&&!targets.size)return false;
 let el=rows[0]?.e?.parentElement;while(el&&el!==document.body&&!(/auto|scroll/.test(getComputedStyle(el).overflowY)&&el.scrollHeight>el.clientHeight+10))el=el.parentElement;
 if(!el||el===document.body)el=document.scrollingElement;
 if(!el){scanNote='無法確認捲動容器，僅辨識掛載清單';return false}
 const initial=el.scrollTop;let last='',stable=0,found=false;
 try{
 el.scrollTop=0;await sleep(cfg.scanDelay);
 for(let i=0;i<cfg.scanSteps&&still(g)&&!error;i++){
 if(running)monitor();if(error||!navigator.onLine)break;
 refresh();issues=Math.max(issues,parseIssues);if(checking){for(const r of rows)targets.delete(r.key);if(!targets.size)break;}if((seek===true&&running&&rows.some(r=>eligible(r,cfg,journal,selected)&&!r.busy))||(retrySearch&&running&&rows.some(r=>retryEligible(r,cfg,journal,selected,folder)))){found=true;break}const mark=el.scrollHeight+'|'+seen.size;
 stable=el.scrollTop+el.clientHeight>=el.scrollHeight-4&&mark===last?stable+1:0;last=mark;
 state(checking?'正在找回先前送出的小說，確認翻譯是否完成…':'正在尋找小說：已找到 '+seen.size+' 本');if(stable>=3)break;
 el.scrollTop+=Math.max(200,el.clientHeight*.8);await sleep(cfg.scanDelay)
 }
 }finally{if(still(g)&&!found)el.scrollTop=initial}
 if(!still(g))return false;
 if(checking){scanNote='已重新查看先前送出的小說';refresh();return false}
 if(found){scanNote='找到可更新小說，停止捲動並開始更新';refresh();return false}
 await sleep(cfg.scanDelay);if(!still(g))return false;
 refresh();issues=Math.max(issues,parseIssues);
 coverage=stable>=3&&issues===0&&seen.size>0&&rows.length===seen.size;
 lastScan=Date.now();write(T,lastScan);scanNote=coverage?'已捲動到底並讀到全部小說':'尚未確認是否找到所有小說';refresh();saveFolder();return coverage
}
async function scrollScan(){
 if(running||scanning)return;scanning=true;phase='scan';error='';controls();const g=++epoch;
 try{await sweep(g);if(still(g)){phase='idle';state(scanNote+'；目前掛載 '+rows.length+' 本。');refresh()}}finally{if(still(g)){scanning=false;controls()}}
}
function saveFolder(){
 const f=read(F,{}),m=summarize([...seen.values()]);
 f[folder]={path:folder,at:Date.now(),...m,coverage,verified:!!finalCheck?.verified&&verification([...seen.values()],rows,coverage&&parseIssues===0,cfg,journal,selected).verified};
 const entries=Object.entries(f).filter(([k])=>/^\/favorite\/local(?:\/|$)/.test(k)).sort((a,b)=>b[1].at-a[1].at).slice(0,50);
 write(F,Object.fromEntries(entries));renderFolders()
}
function renderFolders(){
 const box=$('folders');box.replaceChildren();
 for(const [path,data] of Object.entries(read(F,{}))){
 if(!/^\/favorite\/local(?:\/|$)/.test(path))continue;
 const d=document.createElement('div'),a=document.createElement('button');
 a.textContent=(path===folder?'目前：':'切換：')+path.split('/').pop();a.disabled=path===folder;
 a.onclick=()=>{if(running||scanning){state('請先暫停，再切換收藏夾。');return}location.href=location.origin+path};
 d.append(a);const t=document.createElement('small');t.textContent=' '+data.complete+'/'+data.books+' 本，剩 '+data.remaining+' 章 ｜ '+(data.verified?'上次已驗證':'快照')+' ｜ '+new Date(data.at).toLocaleString('zh-TW');d.append(t);box.append(d)
 }
 const jobs=Object.values(journal).filter(j=>j.finishedAt&&j.at!=null).sort((a,b)=>b.finishedAt-a.finishedAt).slice(0,12);
 $('history').textContent=jobs.length?'最近確認完成（送出至觀察完成）：'+jobs.map(j=>j.name+' '+Math.max(0,Math.round((j.finishedAt-j.at)/1000))+'秒').join(' ｜ '):'尚無本版完成時間紀錄'
}
function finish(t){saveFolder();halt(t);if(phase==='done'&&cfg.notify&&typeof Notification!=='undefined'&&Notification.permission==='granted'){try{new Notification('Novelia 有道智慧更新',{body:t})}catch{}}}
async function acquire(g){
 if(!navigator.locks){halt('此瀏覽器不支援跨分頁安全鎖，為防重複未啟動。');return false}
 return new Promise(resolve=>{navigator.locks.request(K+'exclusive',{ifAvailable:true},lock=>{if(!lock||!still(g)){resolve(false);return}return new Promise(done=>{release=done;resolve(true)})}).catch(()=>resolve(false))})
}
function stopDeadline(t,start){if(!t)return 0;const [h,m]=t.split(':').map(Number),d=new Date(start);d.setHours(h,m,0,0);if(+d<=start)d.setDate(d.getDate()+1);return +d}
async function start(){
 if(running||scanning)return;if(dirty){state('請先儲存或取消未儲存設定。');return}
 coolUntil=Math.max(coolUntil,read(K+'coolUntil',0));
 running=true;controls();const g=++epoch;if(!await acquire(g)){if(still(g))halt('另一分頁正在執行或安全鎖不可用。');return}if(!still(g))return;
 try{
 journal=Object.assign(Object.create(null),read(J,{}));saveJournal();error='';serviceUntil=0;serviceFailures=0;healthyBooks=0;probeMode=false;previousNotices.clear();round=0;batchCount=0;draining=false;startAt=Date.now();deadline=stopDeadline(cfg.endTime,startAt);
 adaptiveCap=Math.min(cfg.parallel,Math.max(1,adaptiveCap));nextAt=Math.max(Date.now(),...Object.values(journal).map(j=>(j.at||0)+cfg.gap*1000));
 baseline=new Map();observed=0;finalCheck=null;let externalFingerprint='',externalAt=Date.now(),verifiedAfterDispatch=false,retrySearched=false,searchExhausted=false,hiddenAttempts=0,hiddenProgress='',lastPendingScan=-Infinity,lastSearch=-Infinity,busySince=null;
 phase='initial';restoreWatch=watchYoudao();observer=new MutationObserver(readMutations);observer.observe(document.body,{childList:true,subtree:true,characterData:true});refresh();if(cfg.collapse)$('body').hidden=true;log('開始自動更新（V2.1.4）');
 while(still(g)&&running){
  let current=refresh(),now=Date.now();
  if((cfg.limit&&round>=cfg.limit)||(cfg.minutes&&now-startAt>=cfg.minutes*60000)||(deadline&&now>=deadline))draining=true;
  if(draining&&!pending(journal).length&&!externalActive(current,journal)){finish('已達停止條件；已知工作已結束。');break}
  monitor();const fault=error;error='';
  if(fault&&hardFault(fault)){halt('需要你處理：'+fault.slice(0,180));break}
  if(fault&&!cfg.autoResume){halt('網站異常，已暫停：'+fault.slice(0,180));break}
  if(fault)signalService(now,'網站暫時異常：'+fault.slice(0,140),rateLimited(fault));
  const progressKey=JSON.stringify(Object.entries(journal).filter(([,j])=>['pending','uncertain'].includes(j.status)).map(([k,j])=>[k,j.done,j.status]));
  if(progressKey!==hiddenProgress){hiddenProgress=progressKey;hiddenAttempts=0}
  if(cfg.autoScan&&navigator.onLine&&pending(journal).length&&hiddenPending(journal,current,folder)&&now-lastPendingScan>=Math.max(60000,cfg.poll*1000)){
   hiddenAttempts++;state('正在尋找尚未載入的更新工作（第 '+hiddenAttempts+' 次）…');await sweep(g,'pending');if(!still(g))return;lastPendingScan=Date.now();if(error)continue;current=refresh();now=Date.now()
  }
  const expired=expireJobs(journal,now,cfg.timeout);if(expired.length){saveJournal();log(expired.length+' 本長時間沒有新進度，仍保留原站未確認的工作，不重複點擊。');refresh()}
  const p=pending(journal);
  const siteActive=current.filter(r=>['active','open'].includes(r.task?.state)&&!['pending','uncertain'].includes(journal[r.key]?.status));
  const foreignNow=JSON.stringify(siteActive.map(r=>[r.key,r.done,r.total]));
  if(foreignNow!==externalFingerprint){externalFingerprint=foreignNow;externalAt=now}
  if(siteActive.length&&!p.length&&now-externalAt>=cfg.timeout*60000&&!serviceUntil&&cfg.autoResume)signalService(now,'原站仍在處理其他小說');
  const gate=gateService(current,now,'');
  if(gate==='pause'){halt('網站或網路異常，已暫停。');break}
  if(gate==='wait'){await pollSleep(cfg.poll*1000);continue}
  if(cfg.mode==='batch'&&!p.length)batchCount=0;
  if((cfg.limit&&round>=cfg.limit)||(cfg.minutes&&now-startAt>=cfg.minutes*60000)||(deadline&&now>=deadline))draining=true;
  phase=phaseFor(current,cfg,journal,selected);const effective=phaseConfig(cfg,phase),cap=effectiveCap();
  const allLoaded=coverage&&parseIssues===0&&seen.size>0&&current.length===seen.size&&current.every(r=>seen.has(r.key));
  if(allLoaded){verifiedAfterDispatch=true;searchExhausted=true}
  const params={now,cap,batchCount,nextAt,draining,verified:verifiedAfterDispatch,lastSearch,folder,hidden:document.hidden,searchExhausted};
  const plan=schedulePlan(current,effective,journal,selected,priority,random,params);
  if(plan.kind!=='busy')busySince=null;
  if(plan.kind==='uncertain'){state('有 '+p.length+' 本仍待確認原站是否結束，持續查看，不會重複送出。');await pollSleep(cfg.poll*1000);continue}
  if(plan.kind==='seek'||plan.kind==='verify'){
   phase=plan.kind==='verify'?'verify':phase;state(plan.kind==='verify'?'最後檢查：確認是否還有未翻完的小說…':'找一次其他尚未載入的小說…');
   const full=await sweep(g,true);if(!still(g))return;if(error)continue;
   searchExhausted=true;lastSearch=Date.now();if(plan.kind==='verify'||full)verifiedAfterDispatch=true;continue
  }
  if(plan.kind==='finish'){
   if(draining){finish('已達停止條件；已知工作已結束。');break}
   if(!current.length&&parseIssues){halt('無法安全辨識小說與章節數；請下載問題檢查檔。');break}
   if(!retrySearched&&cfg.autoRetry&&(cfg.autoScan||cfg.verify)&&Object.entries(journal).some(([key,j])=>j.folder===folder&&j.status==='ended'&&retryAllowed(j,cfg)&&!current.some(r=>r.key===key))){
    retrySearched=true;state('正在找回未翻完但原站已結束的小說…');await sweep(g,'retry');if(!still(g))return;continue
   }
   finalCheck={...verification([...seen.values()],current,cfg.verify&&verifiedAfterDispatch&&coverage&&parseIssues===0,cfg,journal,selected),at:Date.now()};saveFolder();
   if(finalCheck.verified){phase='done';finish('全部確認完成：'+finalCheck.m.complete+' 本、'+finalCheck.m.total+' 章。');break}
   const incomplete=[...seen.values()].filter(r=>r.done<r.total).length;
   const unfinished=Object.values(journal).filter(j=>j.folder===folder&&j.status==='ended').length;
   const tailRemaining=[...seen.values()].filter(r=>r.done<r.total).reduce((a,r)=>a+Math.max(0,r.total-r.done),0);
   finish(unfinished?'其他小說已處理；'+unfinished+' 本已結束但沒翻完，目前讀到仍剩 '+tailRemaining+' 章。按「補翻剩餘章節」直接再試一輪，不用解除舊任務。':incomplete?'仍有 '+incomplete+' 本尚未翻完，可能受篩選、原站狀態或載入影響。':'目前讀到的小說均已翻完；未能確認整個收藏夾，未宣告全部完成。');break
  }
  if(plan.kind==='busy'){
   if(busySince===null)busySince=now;if(now-busySince>=cfg.busyWait*1000){if(!cfg.autoResume){halt('原站更新按鈕仍不能按，已暫停。');break}if(!serviceUntil||probeMode)signalService(now,'原站更新按鈕暫時不能按');busySince=now}
   state('原站有 '+plan.busy+' 本按鈕不能按，等待可用。')
  }else if(plan.kind==='dispatch'&&still(g)){
   const fresh=parse(),checked=schedulePlan(fresh,effective,journal,selected,priority,random,{...params,now:Date.now()});
   monitor();
   if(checked.kind==='dispatch'&&checked.row.key===plan.row.key&&!disabled(checked.row.b)&&!error&&still(g)){
    const r=checked.row,prior=journal[r.key],at=Date.now();journal[r.key]={name:r.name,folder,initialDone:r.done,total:r.total,done:r.done,at,progressAt:at,status:'pending',dispatchTask:r.task||{state:'unknown',signature:''},attempts:checked.retry||prior?.status==='released'?(prior.attempts||0)+1:1};
    saveJournal();if(!allLoaded){verifiedAfterDispatch=false;searchExhausted=false;retrySearched=false}finalCheck=null;round++;batchCount++;nextAt=at+cfg.gap*1000;
    log((checked.retry?'自動重試 ':'點擊 ')+r.done+'/'+r.total+' '+r.name);lastClicked=r.key;r.b.click();locate(r);state('已送出 '+round+' 次更新，持續檢查翻譯進度。')
   }
  }else{
   const msg={gap:'等待下一次點擊時間。',background:'分頁在背景，依設定暫不送出。',drain:'已達停止設定，等待原站目前工作結束。',slots:'同時更新本數已滿，等待完成或原站結束。',chapters:'同時等待的章節數已達限制，等待章節翻譯完成。',active:'等待原站進度或下一本小說載入。',recheck:'再次確認剛翻完的小說是否還有缺漏，不捲動頁面。',retryWait:'等待 '+Math.max(0,Math.ceil(((plan.until||now)-now)/1000))+' 秒後重試沒有翻完的書。'};
   state('已送出 '+round+' 次｜目前 '+plan.used+'/'+cap+' 本等待。'+(msg[plan.kind]||'正在確認下一步。'))
  }
  await pollSleep(cfg.poll*1000)
 }
 }catch(e){if(still(g))halt('安全停止：'+e.message)}
}
for(const [k] of fields){$('f-'+k).oninput=()=>markDirty(k);$('f-'+k).onchange=()=>markDirty(k)}
for(const [id,key] of [['presetStable','stable'],['presetNormal','normal'],['presetFast','fast']])$(id).onclick=()=>{for(const [k,v] of Object.entries(quickPresets[key]))$('f-'+k).value=v;markDirty('parallel')};
$('keepGoing').onclick=()=>{if(dirty){state('請先儲存或取消目前修改的設定。');return}if(!confirm('取消本次的本數與時間限制，其他設定不變？'))return;apply({...cfg,limit:0,minutes:0,endTime:''});draining=false;state('已取消本數與時間限制。'+(running?'繼續自動更新。':'請按開始／繼續。'))};
$('save').onclick=()=>{apply(draft());log('設定已套用')};$('cancelSettings').onclick=syncFields;$('defaults').onclick=()=>{if(confirm('恢復預設設定？'))apply(defaults)};
$('applyProfile').onclick=()=>{const v=profileListCache()[$('profile').value];if(v)apply(v)};
function profileListCache(){return {穩定優先:{...defaults,parallel:2,initial:2,gap:10,chapters:100},均衡模式:defaults,效率優先:{...defaults,parallel:8,initial:5,chapters:300},...profiles}}
$('saveProfile').onclick=()=>{const name=prompt('設定檔名稱');if(!name)return;if(['穩定優先','均衡模式','效率優先'].includes(name)){alert('請使用其他名稱');return}profiles[name.slice(0,80)]=draft();write(P,profiles);profileList()};
$('delProfile').onclick=()=>{const k=$('profile').value;if(Object.hasOwn(profiles,k)&&confirm('刪除設定檔 '+k+'？')){delete profiles[k];write(P,profiles);profileList()}};
$('exportSettings').onclick=()=>download('Novelia-Pro-settings.json',JSON.stringify({settings:cfg,profiles},null,2),'application/json');
$('importSettings').onclick=()=>{const input=document.createElement('input');input.type='file';input.accept='.json,application/json';input.onchange=async()=>{try{const f=input.files[0];if(!f||f.size>200000)throw Error('檔案太大或未選擇');const a=JSON.parse(await f.text());if(!a||typeof a.settings!=='object'||!a.settings)throw Error('缺少設定');if(a.profiles&&typeof a.profiles==='object'){profiles=Object.assign(Object.create(null),Object.fromEntries(Object.entries(a.profiles).slice(0,50).map(([k,v])=>[k.slice(0,80),normalize(v)])));write(P,profiles);profileList()}apply(a.settings)}catch(e){alert('匯入失敗：'+e.message)}};input.click()};
$('personal').onclick=()=>{download('Novelia-Pro-settings.json',JSON.stringify({settings:cfg,profiles},null,2),'application/json');state('已匯出個人設定。新版短書籤可同步；在其他裝置載入工具後匯入設定。')};
$('notification').onclick=async()=>{if(typeof Notification==='undefined'){state('瀏覽器不支援通知');return}state('通知權限：'+await Notification.requestPermission())};
$('locateLast').onclick=()=>{if(lastClicked)locateKey(lastClicked);else state('本頁尚未點擊小說。')};
$('selectAll').onclick=()=>{for(const r of seen.values())if(r.done<r.total)selected.add(r.key);lastList='';refreshSafe()};
$('selectNone').onclick=()=>{selected.clear();lastList='';refreshSafe()};
$('selectOnly').onclick=()=>apply({...cfg,onlySelected:!cfg.onlySelected});
$('exportTasks').onclick=()=>download('Novelia-Pro-tasks.json',JSON.stringify({rows:[...seen.values()],journal},null,2),'application/json');
$('diagnose').onclick=()=>{
 const buttons=parse(),groups=Object.create(null);
 for(const r of buttons){const b=r.b,style=getComputedStyle(b),info={tag:b.tagName,classes:String(b.getAttribute('class')||b.className||'').split(/\s+/).filter(t=>/^[a-zA-Z0-9_:\-\[\]\/.*]+$/.test(t)).slice(0,40),disabled:b.disabled===true,disabledAttr:!!b.hasAttribute?.('disabled'),ariaDisabled:b.getAttribute('aria-disabled'),ariaBusy:b.getAttribute('aria-busy'),pointerEvents:style.pointerEvents,reasons:r.why};const k=JSON.stringify(info);groups[k]=(groups[k]||0)+1}
 const report={version:'2.1.4',running,settings:{parallel:cfg.parallel,initial:cfg.initial,chapters:cfg.chapters,gap:cfg.gap,poll:cfg.poll,timeout:cfg.timeout,mode:cfg.mode,autoRetry:cfg.autoRetry,autoResume:cfg.autoResume,retries:cfg.retries,autoScan:cfg.autoScan,verify:cfg.verify,limit:cfg.limit},externalActive:externalActive(buttons,journal),waitingTotal:pending(journal).length,cooldownRemainingSeconds:Math.max(0,Math.ceil((coolUntil-Date.now())/1000)),queue:queueDiagnostics(buttons,cfg,journal,selected),unmatchedOldRecords:recoveryEntries(journal,buttons,Date.now()).filter(r=>r.observed==='目前未載入／無法配對').length,visibleUpdateButtons:[...document.querySelectorAll(btnSelector)].filter(b=>visible(b)&&isUpdate(b)).length,parseIssues,paired:buttons.length,remainingDetails:buttons.filter(r=>r.done<r.total).map(r=>({total:r.total,done:r.done,remaining:r.total-r.done,record:journal[r.key]?.status||'not-sent',attempts:journal[r.key]?.attempts||0,siteState:r.task?.state||'unknown',busy:r.busy,eligible:eligible(r,cfg,journal,selected),safeRetry:retryEligible(r,cfg,journal,selected,folder),manualTail:tailStatus(r,journal[r.key])})),waitingDetails:buttons.filter(r=>['pending','uncertain','ended'].includes(journal[r.key]?.status)).map(r=>({total:r.total,done:r.done,status:journal[r.key].status,siteState:r.task?.state||'unknown',busy:r.busy,waitingSeconds:Math.max(0,Math.round((Date.now()-(journal[r.key].progressAt||journal[r.key].at))/1000)),observedActive:!!journal[r.key].activeSeen,dispatchState:journal[r.key].dispatchTask?.state||'unrecorded'})),waiting:buttons.filter(r=>r.done<r.total).length,busy:buttons.filter(r=>r.done<r.total&&r.busy).length,eligible:buttons.filter(r=>eligible(r,cfg,journal,selected)&&!r.busy).length,groups:Object.entries(groups).slice(0,30).map(([k,count])=>({count,...JSON.parse(k)}))};
 download('Novelia-Pro-button-diagnostic.json',JSON.stringify(report,null,2),'application/json');state('已產生檢查按鈕檔，不含小說名稱、帳號或登入資料。')
};
$('diagnoseMain').onclick=$('diagnose').onclick;
$('versionCheck').onclick=async()=>{try{const r=await fetch('https://joeywen0830.github.io/novelia-translation-manager/manifest.json?t='+Date.now(),{cache:'no-store'});if(!r.ok)throw Error('HTTP '+r.status);const m=await r.json();if(!/^\d+\.\d+\.\d+$/.test(m.version))throw Error('版本資訊格式不正確');const message='目前工具 V2.1.4；GitHub 發布版本 V'+m.version+(m.version==='2.1.4'?'，兩者一致。':'，兩者不同。請確認 GitHub Pages 已發布新檔。');alert(message)}catch(e){alert('無法讀取 GitHub 發布版本：'+e.message)}};
$('report').onclick=()=>{refreshSafe();const report={version:'2.1.4',folder,at:new Date().toISOString(),scanNote,coverage,parseIssues,summary:summarize([...seen.values()]),verification:finalCheck,observed,settings:cfg,rows:[...seen.values()],journal,folders:read(F,{})};download('Novelia-Pro-V2-report.json',JSON.stringify(report,null,2),'application/json');state('報告已產生（含小說名稱，請自行保管）。')};
$('folderSave').onclick=()=>{refreshSafe();saveFolder();state('收藏夾快照已更新。')};
$('clearLogs').onclick=()=>{logs=[];write(L,logs);$('log').textContent=''};
async function recoverOld(){
 if(running||scanning)return;
 if(!navigator.locks){state('瀏覽器不支援安全鎖，請勿在多個分頁同時操作。');return}
 await navigator.locks.request(K+'exclusive',{ifAvailable:true},lock=>{
  if(!lock){state('另一分頁正在執行，請先停止。');return}
  journal=Object.assign(Object.create(null),read(J,{}));
  let current=[];try{current=parse()}catch{} // Missing or changed DOM must not block a journal reset.
  const x=reconcile(current,journal,Date.now());if(x.changed)saveJournal();
  const options=recoveryEntries(journal,current,Date.now());
  if(!options.length){refreshSafe();state('目前沒有待解除的舊紀錄，名額已釋放。請按開始。');return}
  const preview=options.slice(0,20).map(r=>'• '+r.name+' ('+r.observed+')').join('\n');
  const busy=options.filter(r=>r.observed==='原站按鈕目前不可用').length;
  if(!confirm('解除全部 '+options.length+' 筆本機未確認紀錄（包含其他收藏夾）？\n'+preview+(options.length>20?'\n…完整清單可在面板展開，共 '+options.length+' 筆':'')+
   (busy?'\n注意：其中 '+busy+' 筆目前原站按鈕不可用。':'')+
   '\n\n請確認原站沒有這些小說仍在更新。解除後重置這些紀錄的重試次數，不會取消原站任務，也不會自動重新送出。\n如果無法確認已停止，請按取消。'))return;
  // Cross-tab lock remains held throughout confirmation and save. The journal,
  // not the current DOM, determines exactly which records are released.
  const n=releaseRecords(journal,options.map(r=>r.key),Date.now());
  saveJournal();adaptiveCap=cfg.initial;verifiedReset();
  log('已手動解除 '+n+' 筆本機舊紀錄（跨收藏夾），尚未重新送出。');
  refreshSafe();let currentNow=[];try{currentNow=parse()}catch{}const d=queueDiagnostics(currentNow,cfg,journal,selected);
  state('已解除 '+n+' 筆舊紀錄；目前佔用名額 '+d.unconfirmed+'，可更新 '+d.eligible+' 本。'+(d.eligible?'請按開始／繼續。':d.mounted?'目前沒有可直接更新的書卡，請確認章節數、按鈕狀態或篩選。':'目前沒有辨識到書卡，請先載入收藏頁，再按開始。'));
 }).catch(e=>state('無法解除舊任務：'+e.message))
}
async function retryEnded(){
 if(running||scanning)return;
 if(dirty){state('設定尚未儲存，請先儲存或取消。');return}
 if(!navigator.locks){state('瀏覽器不支援防止重複更新的功能，請不要在多分頁操作。');return}
 running=true;controls();const g=++epoch;
 if(!await acquire(g)){if(still(g))halt('另一分頁正在更新，請先停止。');return}if(!still(g))return;
 try{
  journal=Object.assign(Object.create(null),read(J,{}));saveJournal();error='';serviceUntil=0;serviceFailures=0;healthyBooks=0;probeMode=false;previousNotices.clear();round=0;batchCount=0;draining=false;startAt=Date.now();deadline=0;baseline=new Map();observed=0;finalCheck=null;phase='tail';
  coolUntil=Math.max(coolUntil,read(K+'coolUntil',0));nextAt=Math.max(Date.now(),...Object.values(journal).map(j=>(j.at||0)+cfg.gap*1000));
  adaptiveCap=Math.max(1,Math.min(cfg.parallel,adaptiveCap));
  restoreWatch=watchYoudao();observer=new MutationObserver(readMutations);observer.observe(document.body,{childList:true,subtree:true,characterData:true});
  let current=refresh();const targets=new Set(current.filter(r=>r.total>0&&r.done>=0&&r.done<r.total).map(r=>r.key)),attempted=new Set();
  if(!targets.size){halt('目前已載入的小說沒有剩餘章節，不需要補翻。');return}
  const atStart=tailPlan(current,journal,targets,attempted,cfg,cfg.mode==='single'?1:cfg.parallel);
  log('開始補翻 '+targets.size+' 本，目前 '+atStart.ready+' 本可更新；每本最多再送出一次。不捲動頁面。');
  let dispatchBlockedAt=null;
  while(still(g)&&running){
   current=refresh();const now=Date.now();
   monitor();const fault=error;error='';
   const gate=gateService(current,now,fault);
   if(gate==='pause'){halt('網站需要處理：'+(fault||'網路中斷'));return}
   if(gate==='wait'){await pollSleep(cfg.poll*1000);continue}
   const expired=expireJobs(journal,now,cfg.timeout);if(expired.length)saveJournal();
   const cap=effectiveCap(),plan=tailPlan(current,journal,targets,attempted,cfg,cap);
   if(!plan.candidate&&!plan.ownPending&&!plan.items.some(x=>x.reason==='unconfirmed'||x.reason==='busy')&&!plan.used){
    const summary=tailSummary(plan,seen);
    if(!summary.open){phase='done';finish('補翻完成：本次 '+targets.size+' 本已全部翻完。');return}
    const blocked=plan.ready>0?'｜目前更新名額或章節數上限已滿':'';
    finish('補翻本輪結束：已送出 '+attempted.size+' 本，'+summary.open+' 本仍未完成，已讀到剩 '+summary.remaining+' 章。'+summary.reasons+blocked+'。');return
   }
   if(document.hidden&&!cfg.background){state('分頁在背景，暫不送出補翻。');await pollSleep(cfg.poll*1000);continue}
   if(plan.candidate&&now>=nextAt&&still(g)){
    const fresh=tailPlan(parse(),journal,targets,attempted,cfg,cap),r=fresh.candidate;monitor();
    if(r&&r.key===plan.candidate.key&&!disabled(r.b)&&!error&&still(g)){
     const at=Date.now(),prior=journal[r.key];journal[r.key]={name:r.name,folder,initialDone:r.done,total:r.total,done:r.done,at,progressAt:at,status:'pending',dispatchTask:r.task||{state:'unknown',signature:''},attempts:(prior?.attempts||0)+1};
     saveJournal();attempted.add(r.key);dispatchBlockedAt=null;round++;nextAt=at+cfg.gap*1000;lastClicked=r.key;
     log('補翻 '+r.done+'/'+r.total+'，剩 '+Math.max(0,r.total-r.done)+' 章：'+r.name);r.b.click();
     state('已送出補翻 '+attempted.size+'/'+targets.size+' 本，等待原站完成。')
    }else{
     if(dispatchBlockedAt===null)dispatchBlockedAt=now;
     if(now-dispatchBlockedAt>=cfg.busyWait*1000){halt('原站按鈕狀態一直變動，已停止補翻；沒有重複點擊。');return}
     state('更新按鈕暫時無法使用，等待再確認。')
    }
   }else state('補翻中：已送出 '+attempted.size+'/'+targets.size+' 本；'+plan.ownPending+' 本等待完成。')
   await pollSleep(cfg.poll*1000)
  }
 }catch(e){if(still(g))halt('補翻已停止：'+e.message)}
}
$('retryEnded').onclick=retryEnded;
function verifiedReset(){finalCheck=null;coverage=false;scanNote='已解除舊任務，等待重新核對'}
$('recoverOld').onclick=recoverOld;$('recoverQuick').onclick=recoverOld;
$('retry').onclick=async()=>{
 if(running||scanning||!navigator.locks)return;
 const k=prompt('輸入要重新排程的小說名稱（須完全一致）。請先確認原站該任務已終止。');if(!k)return;
 await navigator.locks.request(K+'exclusive',{ifAvailable:true},lock=>{if(!lock){state('另一分頁正在執行');return}journal=Object.assign(Object.create(null),read(J,{}));const jobs=Object.entries(journal).filter(([,j])=>j.name===k&&['pending','uncertain'].includes(j.status));if(jobs.length!==1){state('找不到唯一未確認任務');return}const [key,j]=jobs[0];if(!retryAllowed(j,cfg)){state('已達重試上限');return}if(Date.now()<Math.max(coolUntil,read(K+'coolUntil',0))){state('冷卻時間尚未結束');return}if(!confirm('確定原站此任務已終止、沒有執行中的翻譯？'))return;j.status='released';try{saveJournal();log('已人工確認釋放：'+j.name);refreshSafe()}catch(e){state(e.message)}})
};
$('scan').onclick=scan;$('scroll').onclick=()=>scrollScan().catch(e=>halt('掃描中斷：'+e.message));$('start').onclick=start;$('pause').onclick=()=>halt('已暫停；原站已收到任務不會取消。');$('stop').onclick=()=>halt('已停止；保留未確認任務。');
$('fold').onclick=()=>{$('body').hidden=!$('body').hidden;$('fold').textContent=$('body').hidden?'+':'−'};
$('close').onclick=()=>{if(dirty&&!confirm('尚有未儲存設定，確定關閉？'))return;if(dirty)syncFields();halt('已關閉；原站已收到任務不會取消。');host.hidden=true};
$('head').onpointerdown=e=>{if(e.target.closest('button'))return;const r=host.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;$('head').setPointerCapture(e.pointerId);$('head').onpointermove=m=>{host.style.right='auto';host.style.bottom='auto';host.style.left=Math.max(0,Math.min(innerWidth-80,m.clientX-x))+'px';host.style.top=Math.max(0,Math.min(innerHeight-45,m.clientY-y))+'px'};$('head').onpointerup=$('head').onpointercancel=()=>{$('head').onpointermove=null}};
coolUntil=read(K+'coolUntil',0);syncFields();profileList();$('log').textContent=logs.join('\n');scan();renderFolders();
const timer=setInterval(()=>{if(location.href!==route||!allowed()||!host.isConnected){halt('頁面已切換');closed=true;clearInterval(timer);document.removeEventListener('visibilitychange',wakeScheduler);for(const event of ['focus','pageshow','online'])window.removeEventListener(event,wakeScheduler);host.remove()}else if(!running&&!scanning&&!host.hidden){journal=Object.assign(Object.create(null),read(J,{}));refreshSafe()}},2000);
})();
