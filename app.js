
(() => {
  const cfg = window.GAME_CONFIG || {};
  const $ = id => document.getElementById(id);
  const params = new URLSearchParams(location.search);

  const isHost = params.get('host') === '1';
  const isScreen = params.get('screen') === '1';

  $('guestView').classList.toggle('hidden', isHost || isScreen);
  $('hostView').classList.toggle('hidden', !isHost);
  $('screenView').classList.toggle('hidden', !isScreen);

  if (isScreen) document.body.classList.add('screen-mode');

  let sb = null;
  let hostPin = '';
  let guestName = localStorage.getItem('cash_guest_name') || '';
  let poller = null;
  let lastSeenRound = 0;
  let hostQrReady = false;
  let screenQrReady = false;
  let resetDetected = false;

  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, c => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[c]));
  }

  function rpc(name, args = {}) {
    return sb.rpc(name, args).then(({ data, error }) => {
      if (error) throw error;
      return data;
    });
  }

  function setConnection(message, ok = false) {
    $('connection').textContent = message;
    $('connection').style.color = ok ? '#4e9467' : '#b65a4d';
  }

  function resultCard(kind, title, detail, icon = '') {
    $('guestResult').className = `result ${kind}`;
    $('guestResult').innerHTML = `
      <div class="result-icon">${icon}</div>
      <div class="result-title">${title}</div>
      <div class="result-detail">${detail}</div>
    `;
    $('guestResult').classList.remove('hidden');
  }

  function renderGuest(st) {
    $('roundTag').textContent = st.round
      ? `第 ${st.round} 回合／共 3 回合`
      : '等待主持人開始';

    if (!guestName) return;

    // 偵測主持人已完整重置遊戲
    if (!st.me && st.round === 0) {
      guestName = '';
      localStorage.removeItem('cash_guest_name');
      lastSeenRound = 0;

      $('guestName').value = '';
      $('joinBox').classList.remove('hidden');
      $('guestWait').classList.add('hidden');
      $('rulesBox').classList.remove('hidden');

      $('guestStatus').textContent =
        '遊戲已重新開始，請重新輸入名稱加入。';

      $('roundTag').textContent = '等待賓客重新加入';
      return;
    }

    const me = st.me || {};

    $('welcome').textContent = `歡迎 ${guestName}！已成功加入遊戲`;
    $('joinBox').classList.add('hidden');
    $('guestWait').classList.remove('hidden');
    $('rulesBox').classList.add('hidden');

    if (st.round !== lastSeenRound) {
      lastSeenRound = st.round;
      $('submitGuess').disabled = false;
      $('guessInput').value = '';
    }

    // 顯示個人成績
    const history = me.history || [];
    const last = history.length ? history[history.length - 1] : null;

    $('guestScorePanel').classList.toggle('hidden', history.length === 0);

    if (last) {
      $('guestLastCorrect').textContent = `${last.correct} 張`;
      $('guestLastGuess').textContent = `${last.guess} 張`;
      $('guestLastDistance').textContent = `${last.distance} 張`;
    } else {
      $('guestLastCorrect').textContent = '尚未公布';
      $('guestLastGuess').textContent = '—';
      $('guestLastDistance').textContent = '—';
    }

    $('guestTotalDistance').textContent =
      me.total_distance == null ? '尚未排名' : `${me.total_distance} 張`;

    $('guestTemporaryRank').textContent =
      me.temporary_rank == null ? '尚未排名' : `第 ${me.temporary_rank} 名`;

    $('guestHistory').innerHTML = history.length
      ? `<table>
          <thead><tr><th>回合</th><th>我的猜測</th><th>實際答案</th><th>相差</th></tr></thead>
          <tbody>${history.map(h => `
            <tr>
              <td>第 ${h.round} 回合</td>
              <td>${h.guess}</td>
              <td>${h.correct}</td>
              <td>${h.distance}</td>
            </tr>
          `).join('')}</tbody>
        </table>`
      : '尚無已公布成績。';

    $('guestFinalEligibility').textContent = me.eligible_final
      ? '已完成三回合作答，符合最終排名資格。'
      : `目前已完成 ${history.length} 回合，三回合都作答才能參加最終排名。`;

    $('guestResult').classList.add('hidden');
    $('answerBox').classList.add('hidden');

    if (st.revealed) {
      const distance = me.distance;

      resultCard(
        'win',
        '本回合結果已公布',
        `實際答案：${st.correct_count} 張<br>
         你的答案：${me.guess ?? '未作答'}<br>
         本回合相差：${distance ?? '未作答'} 張`,
        '🎯'
      );

      $('guestStatus').textContent = '本回合答案已公布，等待下一回合。';
      return;
    }

    if (st.active) {
      if (me.guess !== null && me.guess !== undefined) {
        $('guestStatus').textContent =
          '答案已送出並鎖定，請等待主持人公布結果。';
      } else {
        $('guestStatus').textContent = `第 ${st.round} 回合開放作答。`;
        $('answerTitle').textContent = `第 ${st.round} 回合：請輸入答案`;
        $('answerBox').classList.remove('hidden');
      }
    } else {
      $('guestStatus').textContent = st.round
        ? '等待主持人操作或公布本回合答案。'
        : '等待主持人開始遊戲。';
    }
  }

  async function refreshGuest() {
    try {
      const st = await rpc('guest_game_state', {
        p_name: guestName || null
      });

      setConnection('連線正常', true);

      if (guestName) {
  renderGuest(st);
} else {
  if (st.round !== 0) {
    $('joinBox').classList.add('hidden');
    $('guestWait').classList.remove('hidden');
    $('welcome').textContent = '遊戲已開始';
    $('guestStatus').textContent = '目前停止開放加入，請洽詢主持人。';
  } else {
    $('roundTag').textContent = '等待主持人開始';
  }
}
    } catch (e) {
      setConnection('連線異常');
      console.error(e);
    }
  }

  let previousDisplayedRanks = new Map();

function renderTableRanking(rows, showRank = true, trackChanges = false) {
  if (!rows || !rows.length) return '尚無排名資料。';

  const currentNames = new Set(rows.map(p => p.name));

  const html = rows.map(p => {
    const rank = Number(p.rank);
    const medal = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : '';
    const oldRank = previousDisplayedRanks.get(p.name);

    let movement = '';

    if (trackChanges && oldRank !== undefined) {
      if (rank < oldRank) {
        movement = `<span class="rank-up">↑ 上升 ${oldRank - rank} 名</span>`;
      } else if (rank > oldRank) {
        movement = `<span class="rank-down">↓ 下降 ${rank - oldRank} 名</span>`;
      }
    } else if (trackChanges && oldRank === undefined && previousDisplayedRanks.size > 0) {
      movement = `<span class="rank-new">新進榜</span>`;
    }

    const rankDisplay = showRank
      ? `<td class="rank-cell">${medal || rank}</td>`
      : '';

    return `
      <tr class="${rank === 1 ? 'rank-first' : rank === 2 ? 'rank-second' : rank === 3 ? 'rank-third' : ''}">
        ${rankDisplay}
        <td class="rank-name">${esc(p.name)} ${movement}</td>
        <td>${p.total_distance} 張</td>
      </tr>
    `;
  }).join('');

  if (trackChanges) {
    previousDisplayedRanks.forEach((value, name) => {
      if (!currentNames.has(name)) previousDisplayedRanks.delete(name);
    });

    rows.forEach(p => {
      previousDisplayedRanks.set(p.name, Number(p.rank));
    });
  }

  return `<table>
    <thead>
      <tr>
        ${showRank ? '<th>排名</th>' : ''}
        <th>賓客</th>
        <th>累積差距數</th>
      </tr>
    </thead>
    <tbody>${html}</tbody>
  </table>`;
}

  async function refreshHost() {
    if (!hostPin) return;

    try {
      const st = await rpc('host_game_state', { p_pin: hostPin });

      setConnection('主持人已連線', true);

      $('hostRound').textContent = st.round
        ? `第 ${st.round} 回合`
        : '尚未開始';

      $('hostCount').textContent = st.players.length;

      $('hostMessage').textContent = st.active
        ? '正在收集答案'
        : st.revealed
          ? '本回合結果已公布'
          : '等待主持人操作';

      $('startRound').disabled = st.active || st.round >= 3;
      $('stopRound').disabled = !st.active;
      $('revealBtn').disabled = st.active || !st.round || st.revealed;

      $('ranking').innerHTML = renderTableRanking(st.ranking);

      $('players').innerHTML = st.players.length
        ? `<table>
            <thead><tr><th>賓客名稱</th><th>第一回合</th><th>第二回合</th><th>第三回合</th></tr></thead>
            <tbody>
              ${st.players.map(p => `
                <tr>
                  <td>${esc(p.name)}</td>
                  ${[1, 2, 3].map(r =>
                    `<td>${p.guesses?.[String(r)] ?? '未作答'}</td>`
                  ).join('')}
                </tr>
              `).join('')}
            </tbody>
          </table>`
        : '尚無參賽者。';

      const url = location.origin + location.pathname;
      $('publicUrl').textContent = url;

      if (!hostQrReady && window.QRCode) {
        new QRCode($('qrcode'), {
          text: url,
          width: 210,
          height: 210
        });
        hostQrReady = true;
      }
    } catch (e) {
      $('hostMessage').textContent = e.message || '後台讀取失敗';
      setConnection('後台連線失敗');
    }
  }

  function renderDistribution(rows) {
    if (!rows || !rows.length) {
      $('distributionBars').innerHTML = '<p>目前尚無人作答。</p>';
      return;
    }

    const max = Math.max(...rows.map(x => Number(x.count)));

    $('distributionBars').innerHTML = rows.map(x => `
      <div class="distribution-row">
        <div class="distribution-label">
          <span>${x.guess} 張</span>
          <b>${x.count} 人</b>
        </div>
        <div class="distribution-track">
          <div class="distribution-fill"
               style="width:${max ? Number(x.count) / max * 100 : 0}%"></div>
        </div>
      </div>
    `).join('');
  }

  function renderNames(names) {
    if (!names || !names.length) return '<p>無</p>';
    return names.map(n => `<span class="name-chip">${esc(n)}</span>`).join('');
  }
function renderFinalAwards(rows) {
  if (!rows || !rows.length) return '<p>尚無排名資料</p>';

  const medal = {
    1: { icon: '🥇', title: '冠軍', className: 'gold' },
    2: { icon: '🥈', title: '亞軍', className: 'silver' },
    3: { icon: '🥉', title: '季軍', className: 'bronze' }
  };

  // 依名次分組，同名次玩家放在同一張獎牌卡
  const podiumGroups = [1, 2, 3]
    .map(rank => ({
      rank,
      players: rows.filter(r => Number(r.rank) === rank)
    }))
    .filter(group => group.players.length > 0);

  const otherRows = rows.filter(r => Number(r.rank) > 3);

  const podiumHTML = podiumGroups.map(group => {
    const m = medal[group.rank];
    const distance = group.players[0].total_distance;

    const namesHTML = group.players
      .map(p => esc(p.name))
      .join('<br>');

    return `
      <div class="award-card ${m.className}">
        <div class="award-medal">${m.icon}</div>
        <div class="award-title">${m.title}</div>
        <div class="award-name">${namesHTML}</div>
        <div class="award-distance">總相差 ${distance} 張</div>
      </div>
    `;
  }).join('');

  const otherHTML = otherRows.length
    ? `<div class="award-others">
        <h3>其他得獎名次</h3>
        ${renderTableRanking(otherRows)}
      </div>`
    : '';

  return `
    <div class="award-stage">${podiumHTML}</div>
    ${otherHTML}
  `;
}
  let shownBalloonNames = new Set();
  let previousPlayerCount = 0;

function renderLobbyBalloons(names) {
  const container = $('balloonContainer');
  const count = $('balloonCount');
  const lobby = $('balloonLobby');

  if (!container || !count || !lobby) return;

  count.textContent = names.length;
  lobby.classList.toggle('hidden', names.length === 0);

  names.forEach((name, index) => {
    if (shownBalloonNames.has(name)) return;

    shownBalloonNames.add(name);

    const balloon = document.createElement('div');
    balloon.className = 'guest-balloon';
    balloon.textContent = name;

    const colors = ['yellow', 'green', 'blue', 'pink', 'purple'];
    balloon.classList.add(colors[index % colors.length]);

    container.appendChild(balloon);
  });
}
  async function refreshScreen() {
    try {
      const st = await rpc('screen_game_state');
if (st.round === 0 && st.player_count === 0 && shownBalloonNames.size > 0) {
    shownBalloonNames.clear();
  $('balloonContainer').innerHTML = '';
}
previousPlayerCount = st.player_count;
document.body.classList.toggle('final-mode', st.finalized);

      setConnection('大螢幕連線正常', true);

      $('screenRound').textContent = st.round
        ? `第 ${st.round} 回合／共 3 回合`
        : '等待賓客加入';

      $('screenPlayers').textContent = st.player_count;
      renderLobbyBalloons(st.player_names || []);
$('balloonLobby').classList.toggle(
  'hidden',
  st.round !== 0 || st.finalized
);
      $('screenPlayersLive').textContent = st.player_count;
      $('screenAnswered').textContent = st.answered_count;

      // QR Code
      const url = location.origin + location.pathname;

      if (!screenQrReady && window.QRCode) {
        new QRCode($('screenQr'), {
          text: url,
          width: 230,
          height: 230
        });
        screenQrReady = true;
      }

      $('screenWaiting').classList.toggle('hidden', st.round !== 0);
      $('screenLive').classList.toggle('hidden', st.round === 0);

      if (st.round === 0) return;

      $('screenStatus').textContent = st.active
        ? '賓客作答進行中'
        : st.revealed
          ? '本回合答案已公布'
          : '等待主持人操作';

      // 保留匿名作答分布
      $('distributionPanel').classList.toggle('hidden', st.active || st.revealed || st.finalized);
      renderDistribution(st.distribution);

      // 公布答案後顯示姓名與差距
      $('screenResults').classList.toggle('hidden', !st.revealed);

      if (st.revealed) {
        $('screenCorrect').textContent = st.correct_count;
        $('exactNames').innerHTML = renderNames(st.exact_names);
        $('closestNames').innerHTML = renderNames(st.closest_names);
      }


    // 前五名
    $('screenTopFivePanel').classList.toggle(
      'hidden',
      !st.top_five || st.top_five.length === 0 || st.finalized
    );
    $('screenTopFive').innerHTML = renderTableRanking(st.top_five, true, true);

    // 最終排名公布後，隱藏其他內容，讓頒獎台完整顯示
    $('distributionPanel').classList.toggle('hidden', st.active || st.revealed || st.finalized);
$('screenStatus').classList.toggle('hidden', st.finalized);
document.querySelector('.screen-stats').classList.toggle('hidden', st.finalized);
    $('screenResults').classList.toggle('hidden', st.finalized);
    $('screenFinalPanel').classList.toggle('hidden', !st.finalized);
    $('screenFinalRanking').innerHTML = renderFinalAwards(st.final_ranking);

    } catch (e) {
      setConnection('大螢幕連線異常');
      console.error(e);
    }
  }

  async function startPolling() {
    if (poller) clearInterval(poller);

    const refresh = isHost
      ? refreshHost
      : isScreen
        ? refreshScreen
        : refreshGuest;

    await refresh();
    poller = setInterval(refresh, 2000);
  }

  async function init() {
    try {
      if (
        !cfg.SUPABASE_URL ||
        !cfg.SUPABASE_PUBLISHABLE_KEY
      ) {
        throw new Error('尚未設定 Supabase 連線資料');
      }

      sb = window.supabase.createClient(
        cfg.SUPABASE_URL,
        cfg.SUPABASE_PUBLISHABLE_KEY
      );

      setConnection('連線正常', true);

      if (isHost) {
        $('hostLogin').classList.remove('hidden');
      } else if (isScreen) {
        await startPolling();
      } else {
        $('guestName').value = guestName;

        if (guestName) {
          await startPolling();
        } else {
          await refreshGuest();
        }
      }
    } catch (e) {
      setConnection('設定錯誤');
      console.error(e);
    }
  }

  // 賓客加入
$('joinBtn').onclick = async () => {
  const name = $('guestName').value.trim();

  if (!name) return alert('請輸入遊戲名稱');

  try {
    const state = await rpc('guest_game_state', { p_name: null });

    if (state.round !== 0) {
      $('guestStatus').textContent = '遊戲已開始，目前停止開放加入。';
      $('joinBox').classList.add('hidden');
      return;
    }

    await rpc('join_game', { p_name: name });

    guestName = name;
    localStorage.setItem('cash_guest_name', name);

    await startPolling();

  } catch (e) {
    alert(e.message || '加入失敗，請稍後再試。');
  }
};

  // 賓客送出答案
  $('submitGuess').onclick = async () => {
    const value = $('guessInput').value;

    if (
      value === '' ||
      !Number.isInteger(Number(value)) ||
      Number(value) < 0
    ) {
      return alert('請輸入有效張數');
    }

    $('submitGuess').disabled = true;

    try {
      await rpc('submit_guess', {
        p_name: guestName,
        p_guess: Number(value)
      });

      $('answerBox').classList.add('hidden');
      $('guestStatus').textContent =
        '答案已送出並鎖定，請等待主持人公布結果。';

      await refreshGuest();
    } catch (e) {
      alert(e.message || '送出失敗');
      $('submitGuess').disabled = false;
    }
  };

  // 主持人登入
  $('hostLoginBtn').onclick = async () => {
    const pin = $('hostPin').value.trim();

    if (!pin) return alert('請輸入主持人密碼');

    hostPin = pin;

    try {
      await rpc('host_game_state', { p_pin: hostPin });

      $('hostLogin').classList.add('hidden');
      $('hostControls').classList.remove('hidden');

      await startPolling();
    } catch (e) {
      hostPin = '';
      alert(e.message || '主持人密碼錯誤');
    }
  };

  // 開始下一回合
  $('startRound').onclick = async () => {
    try {
      await rpc('host_start_round', { p_pin: hostPin });
      await refreshHost();
    } catch (e) {
      alert(e.message || '開始失敗');
    }
  };

  // 停止收集
  $('stopRound').onclick = async () => {
    try {
      await rpc('host_stop_round', { p_pin: hostPin });
      await refreshHost();
    } catch (e) {
      alert(e.message || '停止失敗');
    }
  };

  // 公布答案
  $('revealBtn').onclick = async () => {
    const value = $('correctCount').value;

    if (
      value === '' ||
      !Number.isInteger(Number(value)) ||
      Number(value) < 0
    ) {
      return alert('請輸入正確張數');
    }

    try {
      await rpc('host_reveal', {
        p_pin: hostPin,
        p_correct: Number(value)
      });

      await refreshHost();
    } catch (e) {
      alert(e.message || '公布失敗');
    }
  };

  // 完整重新開始
  $('resetGame').onclick = async () => {
    const first = confirm(
      '確定要重新開始整場遊戲嗎？\n\n所有賓客姓名、作答紀錄、答案及排名都會清空。'
    );

    if (!first) return;

    const second = confirm(
      '再次確認：確定清空全部參賽資料，重新開始一場新遊戲？'
    );

    if (!second) return;

    try {
      await rpc('host_reset_game', { p_pin: hostPin });

      $('correctCount').value = '';
      $('hostMessage').textContent =
        '遊戲已完整重置，等待賓客重新加入。';

      alert('遊戲已重新開始！請賓客重新掃描 QR Code 加入。');

      await refreshHost();
    } catch (e) {
      alert(e.message || '重新開始失敗');
    }
  };
  // 主持人公布最終排名
  const publishFinalBtn = $('publishFinalBtn');

  if (publishFinalBtn) {
    publishFinalBtn.onclick = async () => {
      const confirmed = confirm(
        '確定要公布三回合的最終排名嗎？公布後大螢幕將顯示冠軍、亞軍及季軍。'
      );

      if (!confirmed) return;

      publishFinalBtn.disabled = true;

      try {
        await rpc('host_publish_final', {
          p_pin: hostPin
        });

        alert('最終排名已公布！');

        await refreshHost();
      } catch (e) {
        alert(e.message || '公布最終排名失敗，請確認第三回合已完成。');
      } finally {
        publishFinalBtn.disabled = false;
      }
    };
  }
  init();
})();
