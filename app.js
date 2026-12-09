
(() => {
const cfg=window.GAME_CONFIG||{};
const $=id=>document.getElementById(id);
const params=new URLSearchParams(location.search);
const isHost=params.get('host')==='1';
const isScreen=params.get('screen')==='1';

$('guestView').classList.toggle('hidden',isHost||isScreen);
$('hostView').classList.toggle('hidden',!isHost);
$('screenView').classList.toggle('hidden',!isScreen);

if(isScreen)document.body.classList.add('screen-mode');

let sb=null,hostPin='',guestName='',poller=null,lastSeenRound=0,screenQrReady=false;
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
 const el=$('connection');
 if(el){
  el.textContent=t;
  el.style.color=ok?'#25834a':'#b65a4d';
 }
}

function resultCard(kind,title,detail,icon){
 $('guestResult').className='result '+kind;
 $('guestResult').innerHTML=`<div class="result-icon">${icon}</div><div class="result-title">${title}</div><div class="result-detail">${detail}</div>`;
 $('guestResult').classList.remove('hidden');
}

function renderGuest(st){
 $('roundTag').textContent=st.round?`第 ${st.round} 回合／共 5 回合`:'等待主持人開始';

 if(st.round&&st.round!==lastSeenRound){
  lastSeenRound=st.round;
  $('submitGuess').disabled=false;
  $('guessInput').value='';
 }

 if(!guestName)return;

 $('welcome').textContent=`歡迎 ${guestName}！已成功加入遊戲`;
 $('guestWait').classList.remove('hidden');
 $('joinBox').classList.add('hidden');
 $('guestResult').classList.add('hidden');

 const me=st.me||{};

 if(st.revealed){
  $('rulesBox').classList.add('hidden');
  $('answerBox').classList.add('hidden');

  if(me.exact&&me.qualified){
   resultCard('win','恭喜答對！成功晉級',`正確答案：${st.correct_count} 張<br>你的答案：${me.guess} 張<br>已取得下一回合參賽資格！`,'🏆🎉');
  }
  else if(me.qualified){
   resultCard('win','恭喜晉級下一回合',`正確答案：${st.correct_count} 張<br>你的答案：${me.guess??'未作答'}<br>你的猜測差距符合晉級名額。`,'👏');
  }
  else{
   resultCard('out','本回合未晉級',`正確答案：${st.correct_count} 張<br>你的答案：${me.guess??'未作答'}<br>本回合已結束，不能參加後續回合。`,'✕');
  }

  $('guestStatus').textContent='主持人已公布結果。';
  return;
 }

 if(me.eliminated){
  $('rulesBox').classList.add('hidden');
  $('answerBox').classList.add('hidden');
  resultCard('out','已遭淘汰','你不能再參加後續回合。','✕');
  return;
 }

 if(st.active&&me.eligible){
  $('rulesBox').classList.add('hidden');

  if(me.guess!==null&&me.guess!==undefined){
   $('answerBox').classList.add('hidden');
   $('guestStatus').textContent='答案已送出並鎖定，請等待主持人公布結果。';
  }
  else{
   $('guestStatus').textContent=`第 ${st.round} 回合已開放作答。`;
   $('answerTitle').textContent=`第 ${st.round} 回合：請輸入答案`;
   $('answerBox').classList.remove('hidden');
  }
 }
 else if(st.round&&!me.eligible){
  $('rulesBox').classList.add('hidden');
  $('answerBox').classList.add('hidden');
  $('guestStatus').textContent='目前沒有你的參賽資格，請等待主持人公布結果或確認是否已晉級。';
 }
 else{
  $('rulesBox').classList.remove('hidden');
  $('answerBox').classList.add('hidden');
  $('guestStatus').textContent='等待主持人開始遊戲，請先閱讀上方規則。';
 }
}

async function refreshGuest(){
 try{
  const st=await rpc('guest_game_state',{p_name:guestName||null});
  setConnection('連線正常',true);

  if(guestName&&!st.me){
   guestName='';
   localStorage.removeItem('cash_guest_name');
   $('joinBox').classList.remove('hidden');
   $('guestWait').classList.add('hidden');
   $('rulesBox').classList.remove('hidden');
   $('guestIntroText').textContent='參賽資料已不存在，請重新輸入遊戲名稱。';
  }

  if(guestName)renderGuest(st);
  else $('roundTag').textContent=st.round?`第 ${st.round} 回合／共 5 回合`:'等待主持人開始';
 }
 catch(e){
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
  }
  else{
   $('tieBox').classList.add('hidden');
  }

  const url=location.origin+location.pathname;
  $('publicUrl').textContent=url;
  $('screenLink').href=url+'?screen=1';

  if(!$('qrcode').dataset.ready){
   new QRCode($('qrcode'),{text:url,width:210,height:210});
   $('qrcode').dataset.ready='1';
  }
 }
 catch(e){
  $('hostMessage').textContent=e.message||'登入失敗，請確認主持人密碼。';
  setConnection('後台連線失敗');
 }
}

function renderNames(el,names,cls=''){
 el.innerHTML=names&&names.length?
  names.map(n=>`<span class="name-chip ${cls}">${esc(n)}</span>`).join(''):
  '<span class="muted">無</span>';
}

function renderDistribution(items){
 const box=$('distributionBars');

 if(!items||!items.length){
  box.innerHTML='<p class="muted center">目前尚無人完成作答。</p>';
  return;
 }

 const max=Math.max(...items.map(x=>Number(x.count)||0),1);

 box.innerHTML=items.map(x=>`
  <div class="dist-row">
   <span>${esc(x.guess)} 張</span>
   <div class="dist-track">
    <div class="dist-fill" style="width:${Math.max(2,(Number(x.count)/max)*100)}%"></div>
   </div>
   <span class="dist-count">${Number(x.count)} 人</span>
  </div>`).join('');
}

async function refreshScreen(){
 try{
  const st=await rpc('screen_game_state');

  setConnection('直播連線正常',true);

  $('screenRound').textContent=st.round?`第 ${st.round} 回合／共 5 回合`:'等待賓客加入';
  $('screenPlayers').textContent=st.player_count??0;
  $('screenPlayersLive').textContent=st.player_count??0;
  $('screenAnswered').textContent=st.answered_count??0;

  if(!screenQrReady){
   const joinUrl=location.origin+location.pathname;
   new QRCode($('screenQr'),{text:joinUrl,width:280,height:280});
   screenQrReady=true;
  }

  const waiting=st.round===0;
  $('screenWaiting').classList.toggle('hidden',!waiting);
  $('screenLive').classList.toggle('hidden',waiting);

  if(waiting)return;

  if(st.active){
   $('screenStatus').textContent='作答進行中｜請賓客完成作答';
   $('distributionPanel').classList.add('hidden');
   $('screenResults').classList.add('hidden');
  }
  else if(st.correct_count===null||st.correct_count===undefined){
   $('screenStatus').textContent='停止收集｜公布答案前猜測分布';
   $('distributionPanel').classList.remove('hidden');
   $('screenResults').classList.add('hidden');
   renderDistribution(st.distribution);
  }
  else{
   $('screenStatus').textContent=st.finalized?'本回合結果已公布':'答案已揭曉｜主持人正在確認晉級名單';
   $('distributionPanel').classList.add('hidden');
   $('screenResults').classList.remove('hidden');

   $('screenCorrect').textContent=st.correct_count;
   renderNames($('exactNames'),st.exact_names,'exact');
   renderNames($('closestNames'),st.closest_names,'closest');

   $('screenTieNote').classList.toggle('hidden',!st.pending_tie);
   $('qualifiedPanel').classList.toggle('hidden',!st.finalized);

   if(st.finalized)renderNames($('qualifiedNames'),st.qualified_names,'exact');
  }
 }
 catch(e){
  setConnection('直播連線異常');
  console.error(e);
  $('screenStatus').textContent='連線中，請稍候…';
 }
}

async function startPolling(){
 if(poller)clearInterval(poller);

 const refresh=isHost?refreshHost:isScreen?refreshScreen:refreshGuest;
 poller=setInterval(refresh,2000);

 await refresh();
}

async function init(){
 try{
  if(!cfg.SUPABASE_URL||!cfg.SUPABASE_PUBLISHABLE_KEY){
   throw new Error('尚未設定 Supabase 連線資料');
  }

  sb=window.supabase.createClient(cfg.SUPABASE_URL,cfg.SUPABASE_PUBLISHABLE_KEY);
  setConnection('連線正常',true);

  if(isHost){
   $('hostLogin').classList.remove('hidden');
  }
  else if(isScreen){
   await startPolling();
  }
  else{
   guestName=localStorage.getItem('cash_guest_name')||'';

   if(guestName){
    $('guestName').value=guestName;
    await startPolling();
   }
   else{
    await refreshGuest();
   }
  }
 }
 catch(e){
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
 }
 catch(e){
  alert(e.message||'加入失敗，請確認名稱或聯絡主持人。');
 }
};

$('submitGuess').onclick=async()=>{
 const v=$('guessInput').value;

 if(v===''||!Number.isInteger(Number(v))||Number(v)<0){
  return alert('請輸入有效張數');
 }

 $('submitGuess').disabled=true;

 try{
  await rpc('submit_guess',{p_name:guestName,p_guess:Number(v)});
  $('answerBox').classList.add('hidden');
  $('guestStatus').textContent='答案已送出並鎖定，請等待主持人公布結果。';
  await refreshGuest();
 }
 catch(e){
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
 }
 catch(e){
  hostPin='';
  alert('主持人密碼錯誤，或資料庫尚未完成設定。');
 }
};

$('startRound').onclick=async()=>{
 try{
  await rpc('host_start_round',{p_pin:hostPin});
  await refreshHost();
 }
 catch(e){
  alert(e.message);
 }
};

$('stopRound').onclick=async()=>{
 try{
  await rpc('host_stop_round',{p_pin:hostPin});
  await refreshHost();
 }
 catch(e){
  alert(e.message);
 }
};

$('revealBtn').onclick=async()=>{
 const v=$('correctCount').value;

 if(v===''||!Number.isInteger(Number(v))||Number(v)<0){
  return alert('請輸入正確張數');
 }

 try{
  const r=await rpc('host_reveal',{p_pin:hostPin,p_correct:Number(v)});
  await refreshHost();

  if(r?.pending_tie){
   alert('晉級名額遇到同距離，請在加賽區勾選晉級者。');
  }
 }
 catch(e){
  alert(e.message);
 }
};

$('resolveTie').onclick=async()=>{
 const chosen=[...$('tieChoices').querySelectorAll('input:checked')].map(x=>x.value);

 if(chosen.length!==Number($('resolveTie').dataset.needed)){
  return alert(`請選出 ${$('resolveTie').dataset.needed} 位加賽晉級者`);
 }

 try{
  await rpc('host_resolve_tie',{p_pin:hostPin,p_winners:chosen});
  await refreshHost();
 }
 catch(e){
  alert(e.message);
 }
};
$('resetGame').onclick = async () => {
  const confirmed = confirm(
    '確定要重新開始整場遊戲嗎？\n\n這會清空所有賓客姓名、三回合答案、分數及排名，且無法復原。\n\n所有賓客都必須重新掃描 QR Code 加入。'
  );

  if (!confirmed) return;

  const doubleConfirm = confirm('再次確認：確定清空全部參賽資料，重新開始一場新遊戲？');
  if (!doubleConfirm) return;

  try {
    await rpc('host_reset_game', { p_pin: hostPin });

    guestName = '';
    localStorage.removeItem('cash_guest_name');

    $('hostMessage').textContent = '遊戲已完整重置，等待賓客重新加入。';
    $('correctCount').value = '';

    alert('遊戲已重新開始！請賓客重新掃描 QR Code 加入。');

    await refreshHost();
  } catch (e) {
    alert(e.message || '重新開始失敗，請稍後再試。');
  }
};
init();
})();
