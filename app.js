
(() => {
const cfg=window.GAME_CONFIG||{};
const $=id=>document.getElementById(id);
const params=new URLSearchParams(location.search);
const isHost=params.get('host')==='1';
$('guestView').classList.toggle('hidden',isHost);
$('hostView').classList.toggle('hidden',!isHost);
let sb=null,hostPin='',guestName='',poller=null,lastSeenRound=0;
const quotas=[100,50,20,10,2];

function esc(v){
 return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function rpc(name,args={}){
 return sb.rpc(name,args).then(({data,error})=>{
  if(error)throw error;
  return data;
 });
}
function setConnection(t,ok=false){
 $('connection').textContent=t;
 $('connection').style.color=ok?'#4e9467':'#b65a4d';
}
function resultCard(kind,title,detail,icon){
 $('guestResult').className='result '+kind;
 $('guestResult').innerHTML=`<div class="result-icon">${icon}</div><div class="result-title">${title}</div><div class="result-detail">${detail}</div>`;
 $('guestResult').classList.remove('hidden');
}
function renderGuest(st){
 $('roundTag').textContent=st.round?`第 ${st.round} 回合／共 5 回合`:'等待主持人開始';
if(st.round && st.round !== lastSeenRound){
  lastSeenRound = st.round;
  $('submitGuess').disabled = false;
  $('guessInput').value = '';
}
 if(!guestName)return;
 $('welcome').textContent=`歡迎 ${guestName}！已成功加入遊戲`;
 $('guestWait').classList.remove('hidden');
 $('joinBox').classList.add('hidden');
 $('answerBox').classList.add('hidden');
 $('guestResult').classList.add('hidden');
 const me=st.me||{};
 if(st.revealed){
  if(me.exact&&me.qualified){
   resultCard('win','恭喜答對！成功晉級',`正確答案：${st.correct_count} 張<br>你的答案：${me.guess} 張<br>已取得下一回合參賽資格！`,'🏆🎉');
  }else if(me.qualified){
   resultCard('win','恭喜晉級下一回合',`正確答案：${st.correct_count} 張<br>你的答案：${me.guess??'未作答'}<br>你的猜測差距符合晉級名額。`,'👏');
  }else{
   resultCard('out','本回合未晉級',`正確答案：${st.correct_count} 張<br>你的答案：${me.guess??'未作答'}<br>本回合已結束，不能參加後續回合。`,'✕');
  }
  $('guestStatus').textContent='主持人已公布結果。';
  return;
 }
 if(me.eliminated){
  resultCard('out','已遭淘汰','你不能再參加後續回合。','✕');
  return;
 }
 if(st.active&&me.eligible){
  if(me.guess!==null&&me.guess!==undefined){
   $('guestStatus').textContent='答案已送出並鎖定，請等待主持人公布結果。';
  }else{
   $('guestStatus').textContent=`第 ${st.round} 回合已開放作答。`;
   $('answerTitle').textContent=`第 ${st.round} 回合：請輸入答案`;
   $('answerBox').classList.remove('hidden');
  }
 }else if(st.round&&!me.eligible){
  $('guestStatus').textContent='目前沒有你的參賽資格，請等待主持人公布結果或確認是否已晉級。';
 }else{
  $('guestStatus').textContent='等待主持人開始遊戲，請先閱讀上方規則。';
 }
}
async function refreshGuest(){
 try{
  const st=await rpc('guest_game_state',{p_name:guestName||null});
  setConnection('連線正常',true);
  if(guestName)renderGuest(st);
  else $('roundTag').textContent=st.round?`第 ${st.round} 回合／共 5 回合`:'等待主持人開始';
 }catch(e){
  setConnection('連線異常');
  console.error(e);
 }
}
async function refreshHost(){
 if(!hostPin)return;
 try{
  const st=await rpc('host_game_state',{p_pin:hostPin});
  setConnection('主持人已連線',true);
  $('hostRound').textContent=st.round?`第 ${st.round} 回合`:'尚未開始';
  $('hostCount').textContent=st.players.length;
  $('hostMessage').textContent=st.active?'正在收集答案':st.revealed?'本回合結果已公布':'等待主持人操作';
  $('startRound').disabled=st.active||st.round>=5||!!st.pending_tie;
  $('stopRound').disabled=!st.active;
  $('revealBtn').disabled=st.active||!st.round||st.revealed||!!st.pending_tie;

  $('ranking').innerHTML=st.ranking?.length?
   `<table><thead><tr><th>排名</th><th>名稱</th><th>猜測</th><th>差距</th><th>狀態</th></tr></thead><tbody>${st.ranking.map((p,i)=>`<tr><td>${i+1}</td><td>${esc(p.name)}</td><td>${p.guess??'未作答'}</td><td>${p.distance??'—'}</td><td>${p.selected?'晉級':'未晉級'}</td></tr>`).join('')}</tbody></table>`:'尚未公布結果。';

  $('players').innerHTML=st.players.length?
   `<table><thead><tr><th>名稱</th><th>狀態</th><th>作答紀錄</th></tr></thead><tbody>${st.players.map(p=>`<tr><td>${esc(p.name)}</td><td>${p.eliminated?'已淘汰':p.qualified_round>st.round?'晉級資格':'參賽中'}</td><td>${Object.entries(p.guesses||{}).map(([r,g])=>`第${r}回合 ${g}張`).join('／')||'—'}</td></tr>`).join('')}</tbody></table>`:'尚無參賽者。';

  if(st.pending_tie){
   $('tieBox').classList.remove('hidden');
   $('tieChoices').innerHTML=st.pending_tie.names.map(n=>`<label><input type="checkbox" value="${esc(n)}" style="width:auto;margin-right:8px"> ${esc(n)}</label>`).join('');
   $('resolveTie').dataset.needed=st.pending_tie.needed;
  }else $('tieBox').classList.add('hidden');

  const url=location.origin+location.pathname;
  $('publicUrl').textContent=url;
  if(!$('qrcode').dataset.ready){
   new QRCode($('qrcode'),{text:url,width:210,height:210});
   $('qrcode').dataset.ready='1';
  }
 }catch(e){
  $('hostMessage').textContent=e.message||'登入失敗，請確認主持人密碼。';
  setConnection('後台連線失敗');
 }
}
async function startPolling(){
 if(poller)clearInterval(poller);
 poller=setInterval(()=>isHost?refreshHost():refreshGuest(),2000);
 await(isHost?refreshHost():refreshGuest());
}
async function init(){
 try{
  if(!cfg.SUPABASE_URL||!cfg.SUPABASE_PUBLISHABLE_KEY)throw new Error('尚未設定 Supabase 連線資料');
  sb=window.supabase.createClient(cfg.SUPABASE_URL,cfg.SUPABASE_PUBLISHABLE_KEY);
  setConnection('連線正常',true);
  if(isHost)$('hostLogin').classList.remove('hidden');
  else await refreshGuest();
 }catch(e){
  setConnection('設定錯誤');
  console.error(e);
 }
}
$('joinBtn').onclick=async()=>{
 const n=$('guestName').value.trim();
 if(!n)return alert('請輸入遊戲名稱');
 try{
  await rpc('join_game',{p_name:n});
  guestName=n;
  localStorage.setItem('cash_guest_name',n);
  await startPolling();
 }catch(e){
  alert(e.message||'加入失敗，請確認名稱或聯絡主持人。');
 }
};
$('submitGuess').onclick=async()=>{
 const v=$('guessInput').value;
 if(v===''||!Number.isInteger(Number(v))||Number(v)<0)return alert('請輸入有效張數');
 $('submitGuess').disabled=true;
 try{
  await rpc('submit_guess',{p_name:guestName,p_guess:Number(v)});
  $('answerBox').classList.add('hidden');
  $('guestStatus').textContent='答案已送出並鎖定，請等待主持人公布結果。';
  await refreshGuest();
 }catch(e){
  alert(e.message||'送出失敗');
  $('submitGuess').disabled=false;
 }
};
$('hostLoginBtn').onclick=async()=>{
 const pin=$('hostPin').value.trim();
 if(!pin)return alert('請輸入主持人密碼');
 hostPin=pin;
 try{
  await rpc('host_game_state',{p_pin:hostPin});
  $('hostLogin').classList.add('hidden');
  $('hostControls').classList.remove('hidden');
  await startPolling();
 }catch(e){
  hostPin='';
  alert('主持人密碼錯誤，或資料庫尚未完成設定。');
 }
};
$('startRound').onclick=async()=>{
 try{await rpc('host_start_round',{p_pin:hostPin});await refreshHost();}
 catch(e){alert(e.message);}
};
$('stopRound').onclick=async()=>{
 try{await rpc('host_stop_round',{p_pin:hostPin});await refreshHost();}
 catch(e){alert(e.message);}
};
$('revealBtn').onclick=async()=>{
 const v=$('correctCount').value;
 if(v===''||!Number.isInteger(Number(v))||Number(v)<0)return alert('請輸入正確張數');
 try{
  const r=await rpc('host_reveal',{p_pin:hostPin,p_correct:Number(v)});
  await refreshHost();
  if(r?.pending_tie)alert('晉級名額遇到同距離，請在加賽區勾選晉級者。');
 }catch(e){alert(e.message);}
};
$('resolveTie').onclick=async()=>{
 const chosen=[...$('tieChoices').querySelectorAll('input:checked')].map(x=>x.value);
 if(chosen.length!==Number($('resolveTie').dataset.needed))return alert(`請選出 ${$('resolveTie').dataset.needed} 位加賽晉級者`);
 try{
  await rpc('host_resolve_tie',{p_pin:hostPin,p_winners:chosen});
  await refreshHost();
 }catch(e){alert(e.message);}
};
init();
})();
