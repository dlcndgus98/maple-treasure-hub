import {
  DEMO_CHARACTERS,
  checkApiServerMode,
  fetchMapleCharacter,
  formatCombatPower,
} from './nexon.js';
import {
  DEFAULT_OCR_CONFIG,
  ScreenOcrEngine,
} from './ocr.js';
import {
  calculateTreasureExp,
  formatExpPercent,
  formatKoreanExp,
  getMobMultiplier,
  getPresetMobExp,
  getRequiredExpForLevel,
} from './expTable.js';

const STORAGE_KEY = 'maple_treasure_hub_state_v1';
const SETTINGS_KEY = 'maple_treasure_hub_settings_v1';

const GRADES = [
  { id: 'rare', label: '레어', short: 'R', mult: 1 },
  { id: 'epic', label: '에픽', short: 'E', mult: 2 },
  { id: 'unique', label: '유니크', short: 'U', mult: 4 },
  { id: 'legendary', label: '레전드리', short: 'L', mult: 8 },
];

const GRADE_MAP = Object.fromEntries(GRADES.map((g) => [g.id, g]));

function getGradeInfo(grade) {
  return GRADE_MAP[grade] || GRADE_MAP.rare;
}

function getEventMultiplier(ev) {
  return getMobMultiplier(ev.type, ev.grade);
}

function getEventExp(ev) {
  if (Number(ev.exp) > 0) return Number(ev.exp);
  const mobExp = Number(ev.mobExp) || getPresetMobExp(ev.map || state.selectedMap);
  return calculateTreasureExp(ev.type, ev.grade, mobExp);
}

// KST(UTC+9) 날짜 키 계산
function getKstDateKey(date = new Date()) {
  const kst = new Date(date.getTime() + 9 * 60 * 60 * 1000);
  return kst.toISOString().slice(0, 10);
}

function getKstPrettyDate(date = new Date()) {
  const kst = new Date(date.getTime() + 9 * 60 * 60 * 1000);
  const y = kst.getUTCFullYear();
  const m = kst.getUTCMonth() + 1;
  const d = kst.getUTCDate();
  const days = ['일', '월', '화', '수', '목', '금', '토'];
  return `${y}년 ${m}월 ${d}일 (${days[kst.getUTCDay()]}) · KST 자정 초기화`;
}

function formatKstTime(iso) {
  const dt = new Date(iso);
  const kst = new Date(dt.getTime() + 9 * 60 * 60 * 1000);
  const hh = String(kst.getUTCHours()).padStart(2, '0');
  const mm = String(kst.getUTCMinutes()).padStart(2, '0');
  const ss = String(kst.getUTCSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

function formatDurationMs(ms) {
  if (!Number.isFinite(ms) || ms < 0) return '-';
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}시간 ${m}분`;
  if (m > 0) return `${m}분 ${s}초`;
  return `${s}초`;
}

function formatHms(totalSec) {
  const safe = Math.max(0, Math.floor(totalSec));
  const h = String(Math.floor(safe / 3600)).padStart(2, '0');
  const m = String(Math.floor((safe % 3600) / 60)).padStart(2, '0');
  const s = String(safe % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

function createInitialState() {
  const today = getKstDateKey();
  const now = Date.now();
  const prevDay = (offsetDays) => {
    const d = new Date(now - offsetDays * 86400000);
    return getKstDateKey(d);
  };

  // 첫 방문 시 앱 기능을 바로 체감할 수 있는 현실적인 샘플 데이터
  const sampleEventsToday = [
    {
      id: 'seed-1',
      type: 'gold',
      grade: 'epic',
      time: new Date(now - 52 * 60000).toISOString(),
      map: '도원경',
      source: 'auto',
    },
    {
      id: 'seed-2',
      type: 'diamond',
      grade: 'unique',
      time: new Date(now - 31 * 60000).toISOString(),
      map: '도원경',
      source: 'auto',
    },
    {
      id: 'seed-3',
      type: 'gold',
      grade: 'legendary',
      time: new Date(now - 12 * 60000).toISOString(),
      map: '도원경',
      source: 'manual',
    },
  ];

  const sampleGrades = ['rare', 'rare', 'epic', 'epic', 'unique', 'rare', 'legendary', 'epic', 'rare', 'unique'];
  const mkPastEvents = (dayOffset, goldCnt, diaCnt, mapName) => {
    const list = [];
    const base = now - dayOffset * 86400000 - 3 * 3600000;
    let idx = 0;
    for (let i = 0; i < goldCnt; i += 1) {
      list.push({
        id: `p-${dayOffset}-g-${i}`,
        type: 'gold',
        grade: sampleGrades[(dayOffset + idx) % sampleGrades.length],
        time: new Date(base + idx * 14 * 60000).toISOString(),
        map: mapName,
        source: 'auto',
      });
      idx += 1;
    }
    for (let i = 0; i < diaCnt; i += 1) {
      list.push({
        id: `p-${dayOffset}-d-${i}`,
        type: 'diamond',
        grade: sampleGrades[(dayOffset + idx + 2) % sampleGrades.length],
        time: new Date(base + idx * 14 * 60000).toISOString(),
        map: mapName,
        source: 'auto',
      });
      idx += 1;
    }
    return list;
  };

  return {
    characters: [
      { ...DEMO_CHARACTERS['아델본캐'] },
      { ...DEMO_CHARACTERS['비숍부캐'] },
      { ...DEMO_CHARACTERS['하이퍼버닝'] },
    ],
    activeCharId: DEMO_CHARACTERS['아델본캐'].ocid,
    sundayMode: false,
    selectedMap: '도원경',
    records: {
      [DEMO_CHARACTERS['아델본캐'].ocid]: {
        [prevDay(4)]: mkPastEvents(4, 7, 2, '오디움'),
        [prevDay(3)]: mkPastEvents(3, 8, 2, '도원경'),
        [prevDay(2)]: mkPastEvents(2, 6, 1, '도원경'),
        [prevDay(1)]: mkPastEvents(1, 7, 3, '카르시온'),
        [today]: sampleEventsToday,
      },
      [DEMO_CHARACTERS['비숍부캐'].ocid]: {
        [prevDay(1)]: mkPastEvents(1, 5, 1, '세르니움'),
      },
      [DEMO_CHARACTERS['하이퍼버닝'].ocid]: {},
    },
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw);
    if (!parsed.characters || !parsed.characters.length) return createInitialState();
    return parsed;
  } catch {
    return createInitialState();
  }
}

function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) {
      return { nexonApiKey: '', ...DEFAULT_OCR_CONFIG };
    }
    const parsed = JSON.parse(raw);
    return {
      nexonApiKey: parsed.nexonApiKey || '',
      goldKeywords: Array.isArray(parsed.goldKeywords) && parsed.goldKeywords.length
        ? parsed.goldKeywords
        : [...DEFAULT_OCR_CONFIG.goldKeywords],
      diamondKeywords: Array.isArray(parsed.diamondKeywords) && parsed.diamondKeywords.length
        ? parsed.diamondKeywords
        : [...DEFAULT_OCR_CONFIG.diamondKeywords],
      cooldownSec: Number(parsed.cooldownSec) || DEFAULT_OCR_CONFIG.cooldownSec,
      threshold: Number(parsed.threshold) || DEFAULT_OCR_CONFIG.threshold,
    };
  } catch {
    return { nexonApiKey: '', ...DEFAULT_OCR_CONFIG };
  }
}

let state = loadState();
let settings = loadSettings();
let currentDateKey = getKstDateKey();
let activeHistoryTab = 'todayLog';
let pipWindow = null;

// 사냥 타이머 상태
const timerState = {
  presetMinutes: 120,
  remainingSec: 120 * 60,
  elapsedSec: 0,
  running: false,
  intervalId: null,
};

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore
  }
}

function saveSettings() {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

function getActiveChar() {
  return state.characters.find((c) => c.ocid === state.activeCharId) || state.characters[0];
}

function getCharRecords(ocid) {
  if (!state.records[ocid]) state.records[ocid] = {};
  return state.records[ocid];
}

function getTodayEvents(ocid = getActiveChar().ocid) {
  const charRec = getCharRecords(ocid);
  if (!charRec[currentDateKey]) charRec[currentDateKey] = [];
  return charRec[currentDateKey];
}

function getMaxDailyCount() {
  return state.sundayMode ? 15 : 10;
}

function getPriorCount(ocid = getActiveChar().ocid, dateKey = currentDateKey) {
  if (!state.priorCounts) state.priorCounts = {};
  if (!state.priorCounts[ocid]) state.priorCounts[ocid] = {};
  return Math.max(0, Number(state.priorCounts[ocid][dateKey]) || 0);
}

function setPriorCount(val, ocid = getActiveChar().ocid, dateKey = currentDateKey) {
  if (!state.priorCounts) state.priorCounts = {};
  if (!state.priorCounts[ocid]) state.priorCounts[ocid] = {};
  const maxCap = getMaxDailyCount();
  const clamped = Math.max(0, Math.min(maxCap, Math.floor(Number(val) || 0)));
  state.priorCounts[ocid][dateKey] = clamped;
  saveState();
  renderAll();
}

function getTodayTotalCount(ocid = getActiveChar().ocid) {
  return getPriorCount(ocid) + getTodayEvents(ocid).length;
}

// 토스트 알림
function showToast(message, variant = '') {
  const container = document.getElementById('toastContainer');
  const el = document.createElement('div');
  el.className = `toast ${variant}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.25s';
    setTimeout(() => el.remove(), 260);
  }, 2800);
}

// 이벤트 추가 / 등급 변경 / 경험치 수정 / 취소 / 초기화
function addTreasureEvent(type, grade = 'rare', source = 'manual', explicitExp = 0) {
  const ch = getActiveChar();
  const maxCap = getMaxDailyCount();
  const list = getTodayEvents(ch.ocid);
  const gInfo = getGradeInfo(grade);
  const mobExp = Number(state.baseMobExp) || getPresetMobExp(state.selectedMap);
  const gainedExp = Number(explicitExp) > 0
    ? Math.round(Number(explicitExp))
    : calculateTreasureExp(type, gInfo.id, mobExp);

  if (type === 'diamond' && ch.level < 230 && source === 'manual') {
    showToast(`참고: ${ch.name}(Lv.${ch.level})은 230레벨 미만입니다. 230+ 사냥터에서만 다이아 상자가 출현합니다.`);
  }

  const evt = {
    id: `ev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type,
    grade: gInfo.id,
    exp: gainedExp,
    mobExp,
    time: new Date().toISOString(),
    map: state.selectedMap || '도원경',
    source,
  };

  list.push(evt);
  saveState();
  renderAll();

  const reqExp = getRequiredExpForLevel(ch.level, ch);
  const label = type === 'diamond' ? '💎 다이아(에스페시아)' : '🏆 골드(폴로·프리토)';
  const tag = source === 'auto' ? '[자동 감지] ' : '';
  const totalNow = getTodayTotalCount(ch.ocid);
  const remain = Math.max(0, maxCap - totalNow);
  showToast(
    `${tag}${label} [${gInfo.label}] +${formatKoreanExp(gainedExp)} (+${formatExpPercent(gainedExp, reqExp)}) · ${totalNow}/${maxCap} (남은 ${remain}회)`,
    type
  );
}

function cycleEventGrade(id) {
  const list = getTodayEvents();
  const ev = list.find((e) => e.id === id);
  if (!ev) return;
  const order = ['rare', 'epic', 'unique', 'legendary'];
  const curIdx = order.indexOf(ev.grade || 'rare');
  const nextGrade = order[(curIdx + 1) % order.length];
  ev.grade = nextGrade;
  const mobExp = Number(ev.mobExp) || Number(state.baseMobExp) || getPresetMobExp(ev.map);
  ev.exp = calculateTreasureExp(ev.type, nextGrade, mobExp);
  saveState();
  renderAll();
  const ch = getActiveChar();
  const reqExp = getRequiredExpForLevel(ch.level, ch);
  const gInfo = getGradeInfo(nextGrade);
  showToast(`등급 변경: ${gInfo.label} → +${formatKoreanExp(ev.exp)} (+${formatExpPercent(ev.exp, reqExp)})`, ev.type);
}

function editEventExp(id) {
  const list = getTodayEvents();
  const ev = list.find((e) => e.id === id);
  if (!ev) return;
  const currentExp = getEventExp(ev);
  const input = window.prompt('실제로 획득한 경험치 숫자를 입력하세요 (예: 39000000000)', String(currentExp));
  if (input === null) return;
  const cleaned = Number(input.replace(/[^\d]/g, ''));
  if (!Number.isFinite(cleaned) || cleaned <= 0) {
    showToast('올바른 양의 숫자를 입력해 주세요.');
    return;
  }
  ev.exp = cleaned;
  saveState();
  renderAll();
  const ch = getActiveChar();
  const reqExp = getRequiredExpForLevel(ch.level, ch);
  showToast(`경험치 수정: +${formatKoreanExp(ev.exp)} (+${formatExpPercent(ev.exp, reqExp)})`);
}

function undoLastEvent() {
  const list = getTodayEvents();
  if (!list.length) {
    showToast('취소할 오늘 기록이 없습니다.');
    return;
  }
  const removed = list.pop();
  saveState();
  renderAll();
  showToast(`마지막 ${removed.type === 'diamond' ? '다이아' : '골드'} 기록을 취소했습니다.`);
}

function deleteEventById(id) {
  const list = getTodayEvents();
  const idx = list.findIndex((e) => e.id === id);
  if (idx === -1) return;
  list.splice(idx, 1);
  saveState();
  renderAll();
}

function resetTodayEvents() {
  const ch = getActiveChar();
  const list = getTodayEvents(ch.ocid);
  const prior = getPriorCount(ch.ocid);
  if (!list.length && prior === 0) {
    showToast('이미 오늘 기록이 비어 있습니다.');
    return;
  }
  if (!window.confirm(`${ch.name} 캐릭터의 오늘(${currentDateKey}) 트레져 기록(총 ${list.length + prior}회)을 모두 초기화할까요?`)) {
    return;
  }
  state.records[ch.ocid][currentDateKey] = [];
  if (state.priorCounts && state.priorCounts[ch.ocid]) {
    state.priorCounts[ch.ocid][currentDateKey] = 0;
  }
  saveState();
  renderAll();
  showToast('오늘 기록을 초기화했습니다.');
}

// 렌더링 함수들
function renderCharacterArea() {
  const tabsEl = document.getElementById('charTabs');
  const profileEl = document.getElementById('charProfile');
  const active = getActiveChar();
  const maxCap = getMaxDailyCount();

  tabsEl.innerHTML = '';
  state.characters.forEach((ch) => {
    const todayCnt = getTodayTotalCount(ch.ocid);
    const tab = document.createElement('div');
    tab.className = `char-tab ${ch.ocid === active.ocid ? 'active' : ''}`;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-selected', ch.ocid === active.ocid ? 'true' : 'false');

    const nameSpan = document.createElement('span');
    nameSpan.textContent = ch.name;
    tab.appendChild(nameSpan);

    const cntSpan = document.createElement('span');
    cntSpan.className = 'char-tab-count mono';
    cntSpan.textContent = `${todayCnt}/${maxCap}`;
    tab.appendChild(cntSpan);

    if (state.characters.length > 1) {
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'char-tab-del';
      delBtn.title = '캐릭터 제거';
      delBtn.textContent = '×';
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        state.characters = state.characters.filter((c) => c.ocid !== ch.ocid);
        if (state.activeCharId === ch.ocid) {
          state.activeCharId = state.characters[0].ocid;
        }
        saveState();
        renderAll();
      });
      tab.appendChild(delBtn);
    }

    tab.addEventListener('click', () => {
      state.activeCharId = ch.ocid;
      saveState();
      renderAll();
    });
    tabsEl.appendChild(tab);
  });

  const canDiamond = active.level >= 230;
  const avatarHtml = active.image
    ? `<img src="${active.image}" alt="${active.name}" />`
    : `<span aria-hidden="true">${canDiamond ? '⚔️' : '🌱'}</span>`;

  profileEl.innerHTML = `
    <div class="char-identity">
      <div class="char-avatar">${avatarHtml}</div>
      <div>
        <div class="char-name-row">
          <span class="char-name">${escapeHtml(active.name)}</span>
          <span class="world-pill">${escapeHtml(active.world || '월드')}</span>
          ${active.isDemo ? '<span class="badge badge-info">데모 캐릭터</span>' : '<span class="badge badge-done">넥슨 API 연동</span>'}
        </div>
        <div class="char-sub">
          Lv.${active.level} · ${escapeHtml(active.job || '직업')} ${active.guild ? `· 길드 ${escapeHtml(active.guild)}` : ''}
        </div>
      </div>
    </div>
    <div class="char-quick-stats">
      <div class="char-stat">
        <span>전투력</span>
        <strong class="mono">${formatCombatPower(active.combatPower)}</strong>
      </div>
      <div class="char-stat">
        <span>유니온</span>
        <strong class="mono">${active.unionLevel ? active.unionLevel.toLocaleString() : '-'}</strong>
      </div>
      <div class="char-stat">
        <span>다이아 상자 조건</span>
        <strong class="${canDiamond ? 'text-diamond' : 'text-gold'}">${canDiamond ? '출현 가능 (230+)' : '골드만 출현 (<230)'}</strong>
      </div>
    </div>
  `;
}

function renderTrackerCard() {
  const ch = getActiveChar();
  const list = getTodayEvents(ch.ocid);
  const prior = getPriorCount(ch.ocid);
  const maxCap = getMaxDailyCount();
  const goldCnt = list.filter((e) => e.type === 'gold').length;
  const diaCnt = list.filter((e) => e.type === 'diamond').length;
  const total = prior + list.length;
  const remain = Math.max(0, maxCap - total);

  document.getElementById('todayDateLabel').textContent = getKstPrettyDate();
  document.getElementById('priorCountVal').textContent = String(prior);
  document.getElementById('sundayModeToggle').checked = Boolean(state.sundayMode);
  document.getElementById('todayTotalCount').textContent = total;
  document.getElementById('todayMaxCount').textContent = maxCap;
  document.getElementById('todayGoldCount').textContent = goldCnt;
  document.getElementById('todayDiamondCount').textContent = diaCnt;

  const remBadge = document.getElementById('remainingBadge');
  if (remain === 0) {
    remBadge.className = 'badge badge-done';
    remBadge.textContent = prior > 0 ? `오늘 한도 완료! (접속 전 ${prior}회 포함)` : '오늘 일일 한도 완료!';
  } else {
    remBadge.className = 'badge badge-info';
    remBadge.textContent = prior > 0 ? `남은 횟수 ${remain}회 (접속 전 ${prior}회 포함)` : `남은 횟수 ${remain}회`;
  }

  const diaBadge = document.getElementById('diamondStatusBadge');
  if (ch.level >= 230) {
    diaBadge.className = 'badge badge-diamond';
    diaBadge.textContent = '다이아 출현 가능 (Lv.230+)';
  } else {
    diaBadge.className = 'badge badge-gold-only';
    diaBadge.textContent = 'Lv.230 미만 · 골드 상자만 출현';
  }

  // 세그먼트 슬롯 바 (앞쪽은 접속 전 완료 슬롯 '전', 뒤쪽은 오늘 기록된 골드/다이아 등급 슬롯)
  const slotBar = document.getElementById('slotBar');
  slotBar.className = `slot-bar ${state.sundayMode ? 'sunday' : ''}`;
  slotBar.innerHTML = '';
  for (let i = 0; i < maxCap; i += 1) {
    const cell = document.createElement('div');
    if (i < prior) {
      cell.className = 'slot-cell prior';
      cell.textContent = '전';
      cell.title = `#${i + 1} 사이트 접속 전 이미 획득한 횟수 (보정)`;
    } else {
      const ev = list[i - prior];
      if (ev) {
        const gInfo = getGradeInfo(ev.grade);
        cell.className = `slot-cell ${ev.type} g-${gInfo.id}`;
        cell.textContent = gInfo.short;
        cell.title = `#${i + 1} ${ev.type === 'diamond' ? '다이아(에스페시아)' : '골드(폴로·프리토)'} [${gInfo.label}] · ${formatKstTime(ev.time)} (${ev.map})`;
      } else {
        cell.className = 'slot-cell';
      }
    }
    slotBar.appendChild(cell);
  }

  // 오늘 획득 경험치 & 총 경험치 상승(%) 표시
  const reqExp = getRequiredExpForLevel(ch.level, ch);
  const todayExp = list.reduce((sum, ev) => sum + getEventExp(ev), 0);
  const gainedPctNum = reqExp > 0 ? (todayExp / reqExp) * 100 : 0;
  const basePct = Number(ch.expRate) || 0;
  const afterPct = basePct + gainedPctNum;

  const todayExpEl = document.getElementById('todayExpTotal');
  todayExpEl.textContent = `+${formatKoreanExp(todayExp)}`;
  todayExpEl.title = `정확한 수치: ${todayExp.toLocaleString()} EXP`;

  document.getElementById('todayExpPercent').textContent = `+${formatExpPercent(todayExp, reqExp)}`;
  document.getElementById('expLevelNote').textContent = `Lv.${ch.level} 필요 경험치 (${formatKoreanExp(reqExp)}) 기준`;
  document.getElementById('todayExpAfter').textContent = afterPct >= 100
    ? `${basePct.toFixed(2)}% → LEVEL UP! (+${(afterPct - 100).toFixed(2)}%)`
    : `${basePct.toFixed(2)}% → ${afterPct.toFixed(2)}%`;

  const clampedBase = Math.max(0, Math.min(100, basePct));
  const clampedGain = Math.max(0, Math.min(100 - clampedBase, gainedPctNum));
  document.getElementById('expBarBase').style.width = `${clampedBase}%`;
  document.getElementById('expBarGain').style.width = `${clampedGain}%`;

  // 사냥터 칩 & 몹 기본 경험치 동기화
  document.querySelectorAll('#mapChips .chip').forEach((chip) => {
    chip.classList.toggle('active', chip.dataset.map === state.selectedMap);
  });
  const mobExpInput = document.getElementById('baseMobExpInput');
  if (document.activeElement !== mobExpInput) {
    mobExpInput.value = String(Number(state.baseMobExp) || getPresetMobExp(state.selectedMap));
  }

  // PiP 미니 창 동기화
  syncPipWindow();
}

function renderTimelineAndHistory() {
  const ch = getActiveChar();
  const todayList = getTodayEvents(ch.ocid);
  const tlEl = document.getElementById('eventTimeline');

  if (!todayList.length) {
    tlEl.innerHTML = `
      <li class="timeline-empty">
        아직 오늘 기록된 트레져 헌터가 없습니다.<br />
        사냥 중 <strong>골드/다이아 버튼</strong>을 누르거나 <strong>화면 자동 인식</strong>을 켜 보세요!
      </li>
    `;
  } else {
    tlEl.innerHTML = '';
    // 최신순 표시
    for (let i = todayList.length - 1; i >= 0; i -= 1) {
      const ev = todayList[i];
      const prev = i > 0 ? todayList[i - 1] : null;
      const intervalStr = prev
        ? `+${formatDurationMs(new Date(ev.time) - new Date(prev.time))}`
        : '오늘 첫 출현';

      const gInfo = getGradeInfo(ev.grade);
      const evExp = getEventExp(ev);
      const reqExp = getRequiredExpForLevel(ch.level, ch);
      const evPctStr = formatExpPercent(evExp, reqExp);
      const li = document.createElement('li');
      li.className = 'timeline-item';
      li.innerHTML = `
        <div class="tl-left">
          <span class="tl-index mono">${i + 1}</span>
          <span class="tl-type ${ev.type}">${ev.type === 'diamond' ? '💎 다이아 (에스페시아)' : '🏆 골드 (폴로·프리토)'}</span>
          <button type="button" class="tl-grade grade-${gInfo.id}" title="클릭하여 등급 변경 (레어→에픽→유니크→레전드리)">${gInfo.label}</button>
          <button type="button" class="tl-exp-btn mono" title="클릭하여 실제 획득 경험치 직접 수정 (${evExp.toLocaleString()} EXP)">+${formatKoreanExp(evExp)} (+${evPctStr})</button>
          <span class="tl-map">${escapeHtml(ev.map || '도원경')}</span>
          <span class="tl-source ${ev.source === 'auto' ? 'auto' : ''}">${ev.source === 'auto' ? '자동 OCR' : '수동'}</span>
        </div>
        <div class="tl-right">
          <span class="tl-interval mono">${intervalStr}</span>
          <span class="tl-time mono">${formatKstTime(ev.time)}</span>
          <button type="button" class="tl-del" title="기록 삭제" data-del-id="${ev.id}">&times;</button>
        </div>
      `;
      li.querySelector('.tl-grade').addEventListener('click', () => cycleEventGrade(ev.id));
      li.querySelector('.tl-exp-btn').addEventListener('click', () => editEventExp(ev.id));
      li.querySelector('.tl-del').addEventListener('click', () => deleteEventById(ev.id));
      tlEl.appendChild(li);
    }
  }

  // 날짜별 누적 기록 (최근 14일)
  const charRec = getCharRecords(ch.ocid);
  const dates = Object.keys(charRec)
    .filter((d) => Array.isArray(charRec[d]) && charRec[d].length > 0)
    .sort()
    .reverse();

  const chartEl = document.getElementById('dailyBarChart');
  const tbodyEl = document.getElementById('dailyHistoryTableBody');
  const chartDates = [...dates].slice(0, 10).reverse();

  if (!dates.length) {
    chartEl.innerHTML = '<div style="margin:auto;color:var(--text-dim);font-size:13px;">누적 기록이 쌓이면 일별 그래프가 표시됩니다.</div>';
    tbodyEl.innerHTML = '<tr><td colspan="5" style="color:var(--text-dim);padding:20px;">기록 없음</td></tr>';
  } else {
    const maxInChart = Math.max(10, ...chartDates.map((d) => charRec[d].length));
    chartEl.innerHTML = '';
    chartDates.forEach((d) => {
      const items = charRec[d];
      const g = items.filter((e) => e.type === 'gold').length;
      const dia = items.filter((e) => e.type === 'diamond').length;
      const totalH = Math.max(8, Math.round((items.length / maxInChart) * 82));
      const gH = Math.round((g / items.length) * totalH);
      const dH = totalH - gH;

      const col = document.createElement('div');
      col.className = 'chart-col';
      col.innerHTML = `
        <span class="chart-val mono">${items.length}</span>
        <div class="chart-stack" style="height:${totalH}px" title="${d}: 골드 ${g} · 다이아 ${dia}">
          <div class="chart-seg-gold" style="height:${gH}px"></div>
          <div class="chart-seg-diamond" style="height:${dH}px"></div>
        </div>
        <span class="chart-day mono">${d.slice(5)}</span>
      `;
      chartEl.appendChild(col);
    });

    const reqExpForHistory = getRequiredExpForLevel(ch.level, ch);
    tbodyEl.innerHTML = dates
      .map((d) => {
        const items = charRec[d];
        const g = items.filter((e) => e.type === 'gold').length;
        const dia = items.filter((e) => e.type === 'diamond').length;
        const dayExp = items.reduce((acc, e) => acc + getEventExp(e), 0);
        return `
          <tr>
            <td class="mono">${d}${d === currentDateKey ? ' (오늘)' : ''}</td>
            <td class="mono"><strong>${items.length}회</strong></td>
            <td class="mono"><span class="text-gold">${g}</span> / <span class="text-diamond">${dia}</span></td>
            <td class="mono text-exp">+${formatKoreanExp(dayExp)}</td>
            <td class="mono text-gold">+${formatExpPercent(dayExp, reqExpForHistory)}</td>
          </tr>
        `;
      })
      .join('');
  }
}

function renderStats() {
  const ch = getActiveChar();
  const charRec = getCharRecords(ch.ocid);
  const todayList = getTodayEvents(ch.ocid);

  // 오늘 평균 출현 간격
  let avgText = '-';
  if (todayList.length >= 2) {
    let sumMs = 0;
    for (let i = 1; i < todayList.length; i += 1) {
      sumMs += new Date(todayList[i].time) - new Date(todayList[i - 1].time);
    }
    avgText = formatDurationMs(sumMs / (todayList.length - 1));
  }
  document.getElementById('statAvgInterval').textContent = avgText;

  // 전체 누적 통계 + 누적 경험치 & 상승 % + 등급 분포
  let allTotal = 0;
  let allExp = 0;
  const gradeCounts = { rare: 0, epic: 0, unique: 0, legendary: 0 };
  Object.values(charRec).forEach((arr) => {
    if (!Array.isArray(arr)) return;
    allTotal += arr.length;
    arr.forEach((e) => {
      allExp += getEventExp(e);
      const gId = getGradeInfo(e.grade).id;
      gradeCounts[gId] += 1;
    });
  });

  const reqExp = getRequiredExpForLevel(ch.level, ch);
  document.getElementById('statAllExp').textContent = `+${formatKoreanExp(allExp)}`;
  document.getElementById('statAllPercent').textContent = `+${formatExpPercent(allExp, reqExp)}`;

  // 등급별 누적 분포 바
  const gbEl = document.getElementById('gradeBreakdown');
  gbEl.innerHTML = GRADES.map((g) => {
    const cnt = gradeCounts[g.id];
    const pct = allTotal ? Math.round((cnt / allTotal) * 100) : 0;
    return `
      <div class="gb-row">
        <span class="gb-label ${g.id}">${g.label}</span>
        <div class="gb-track"><div class="gb-fill ${g.id}" style="width:${pct}%"></div></div>
        <span class="gb-val mono">${cnt}회 (${pct}%)</span>
      </div>
    `;
  }).join('');

  // 마지막 출현 후 경과
  const sinceEl = document.getElementById('statSinceLast');
  if (todayList.length) {
    const lastTs = new Date(todayList[todayList.length - 1].time).getTime();
    sinceEl.textContent = formatDurationMs(Date.now() - lastTs);
  } else {
    sinceEl.textContent = '-';
  }
}

function renderAll() {
  renderCharacterArea();
  renderTrackerCard();
  renderTimelineAndHistory();
  renderStats();
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// 자정(00:00 KST) 카운트다운 및 자동 날짜 전환
function updateMidnightClock() {
  const now = new Date();
  const newKey = getKstDateKey(now);
  if (newKey !== currentDateKey) {
    currentDateKey = newKey;
    renderAll();
    showToast('자정(00:00 KST)이 되어 트레져 헌터 일일 횟수가 초기화되었습니다!');
  }

  const kstMs = now.getTime() + 9 * 3600 * 1000;
  const secInDay = Math.floor((kstMs / 1000) % 86400);
  const remainSec = 86400 - secInDay;
  document.getElementById('midnightCountdown').textContent = formatHms(remainSec);

  // 마지막 출현 후 경과 시간도 매초 갱신
  const todayList = getTodayEvents();
  if (todayList.length) {
    const lastTs = new Date(todayList[todayList.length - 1].time).getTime();
    document.getElementById('statSinceLast').textContent = formatDurationMs(Date.now() - lastTs);
  }
}

// Document Picture-in-Picture (항상 위 미니 창)
async function openMiniPip() {
  if (!('documentPictureInPicture' in window)) {
    showToast('현재 브라우저에서는 항상 위 미니 창(Document PiP)을 지원하지 않습니다. 최신 크롬/엣지를 이용해 주세요.');
    return;
  }

  if (pipWindow && !pipWindow.closed) {
    pipWindow.focus();
    return;
  }

  try {
    pipWindow = await window.documentPictureInPicture.requestWindow({
      width: 320,
      height: 226,
    });

    pipWindow.document.head.innerHTML = `
      <title>트레져 미니 카운터</title>
      <style>
        body {
          margin: 0; padding: 11px;
          font-family: "Pretendard Variable", "Malgun Gothic", sans-serif;
          background: #0b0f17; color: #f1f5f9;
          display: flex; flex-direction: column; gap: 8px;
          user-select: none;
        }
        .row { display: flex; justify-content: space-between; align-items: baseline; }
        .name { font-size: 12.5px; font-weight: 700; color: #cbd5e1; }
        .frac { font-size: 24px; font-weight: 800; font-variant-numeric: tabular-nums; }
        .split { font-size: 11.5px; color: #94a3b8; }
        .gold { color: #fbbf24; font-weight: 700; }
        .dia { color: #38bdf8; font-weight: 700; }
        .grp { display: flex; align-items: center; gap: 4px; }
        .grp-lbl { width: 44px; font-size: 11.5px; font-weight: 700; }
        .gbtns { flex: 1; display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; }
        button {
          padding: 6px 2px; border-radius: 6px; border: 1px solid;
          font-family: inherit; font-weight: 700; font-size: 11px; cursor: pointer;
        }
        .r { background: rgba(96,165,250,0.18); border-color: rgba(96,165,250,0.5); color: #93c5fd; }
        .e { background: rgba(192,132,252,0.18); border-color: rgba(192,132,252,0.5); color: #d8b4fe; }
        .u { background: rgba(250,204,21,0.18); border-color: rgba(250,204,21,0.5); color: #fde047; }
        .l { background: rgba(74,222,128,0.18); border-color: rgba(74,222,128,0.5); color: #86efac; }
      </style>
    `;

    pipWindow.document.body.innerHTML = `
      <div class="row">
        <span class="name" id="pipName"></span>
        <span class="split" id="pipSplit"></span>
      </div>
      <div class="row">
        <div class="frac" id="pipFrac"></div>
        <span class="split" id="pipRem"></span>
      </div>
      <div class="grp">
        <span class="grp-lbl gold">🏆 골드</span>
        <div class="gbtns">
          <button class="r" data-b="gold" data-g="rare">레어</button>
          <button class="e" data-b="gold" data-g="epic">에픽</button>
          <button class="u" data-b="gold" data-g="unique">유니크</button>
          <button class="l" data-b="gold" data-g="legendary">레전</button>
        </div>
      </div>
      <div class="grp">
        <span class="grp-lbl dia">💎 다이아</span>
        <div class="gbtns">
          <button class="r" data-b="diamond" data-g="rare">레어</button>
          <button class="e" data-b="diamond" data-g="epic">에픽</button>
          <button class="u" data-b="diamond" data-g="unique">유니크</button>
          <button class="l" data-b="diamond" data-g="legendary">레전</button>
        </div>
      </div>
    `;

    pipWindow.document.querySelectorAll('button[data-b]').forEach((b) => {
      b.addEventListener('click', () => addTreasureEvent(b.dataset.b, b.dataset.g, 'manual'));
    });
    pipWindow.addEventListener('pagehide', () => {
      pipWindow = null;
    });

    syncPipWindow();
  } catch (err) {
    showToast(`미니 창 열기 실패: ${err.message}`);
  }
}

function syncPipWindow() {
  if (!pipWindow || pipWindow.closed) return;
  const ch = getActiveChar();
  const list = getTodayEvents(ch.ocid);
  const maxCap = getMaxDailyCount();
  const g = list.filter((e) => e.type === 'gold').length;
  const d = list.filter((e) => e.type === 'diamond').length;
  const rem = Math.max(0, maxCap - list.length);

  const doc = pipWindow.document;
  const reqExp = getRequiredExpForLevel(ch.level, ch);
  const todayExp = list.reduce((sum, ev) => sum + getEventExp(ev), 0);
  const totalNow = getTodayTotalCount(ch.ocid);
  doc.getElementById('pipName').textContent = `${ch.name} (Lv.${ch.level})`;
  doc.getElementById('pipSplit').innerHTML = `<span class="gold">골드 ${g}</span> · <span class="dia">다이아 ${d}</span>`;
  doc.getElementById('pipFrac').textContent = `${totalNow} / ${maxCap}`;
  doc.getElementById('pipRem').textContent = `+${formatKoreanExp(todayExp)} (+${formatExpPercent(todayExp, reqExp)})`;
}

// 사냥 타이머
function renderGrindTimer() {
  const sec = timerState.presetMinutes > 0 ? timerState.remainingSec : timerState.elapsedSec;
  document.getElementById('grindTimerDisplay').textContent = formatHms(sec);
  document.getElementById('timerStartBtn').classList.toggle('hidden', timerState.running);
  document.getElementById('timerPauseBtn').classList.toggle('hidden', !timerState.running);
}

function startGrindTimer() {
  if (timerState.running) return;
  timerState.running = true;
  timerState.intervalId = window.setInterval(() => {
    if (timerState.presetMinutes > 0) {
      if (timerState.remainingSec > 0) {
        timerState.remainingSec -= 1;
      } else {
        pauseGrindTimer();
        showToast('사냥 타이머가 종료되었습니다!');
      }
    } else {
      timerState.elapsedSec += 1;
    }
    renderGrindTimer();
  }, 1000);
  renderGrindTimer();
}

function pauseGrindTimer() {
  timerState.running = false;
  if (timerState.intervalId) {
    clearInterval(timerState.intervalId);
    timerState.intervalId = null;
  }
  renderGrindTimer();
}

function resetGrindTimer() {
  pauseGrindTimer();
  timerState.remainingSec = timerState.presetMinutes * 60;
  timerState.elapsedSec = 0;
  renderGrindTimer();
}

// CSV 내보내기
function exportCsv() {
  const ch = getActiveChar();
  const charRec = getCharRecords(ch.ocid);
  const reqExp = getRequiredExpForLevel(ch.level, ch);
  const rows = [['캐릭터', '날짜', '출현시각(KST)', '상자종류', '등급', '획득경험치', '상승률(%)', '사냥터', '감지방식']];

  Object.keys(charRec)
    .sort()
    .forEach((dateKey) => {
      (charRec[dateKey] || []).forEach((ev) => {
        const gInfo = getGradeInfo(ev.grade);
        const evExp = getEventExp(ev);
        rows.push([
          ch.name,
          dateKey,
          formatKstTime(ev.time),
          ev.type === 'diamond' ? '다이아(에스페시아)' : '골드(폴로·프리토)',
          gInfo.label,
          evExp,
          formatExpPercent(evExp, reqExp),
          ev.map || '도원경',
          ev.source === 'auto' ? '자동 OCR' : '수동',
        ]);
      });
    });

  const csv = '\uFEFF' + rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `maple-treasure-${ch.name}-${currentDateKey}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('출현 기록을 CSV 파일로 저장했습니다.');
}

// API 배지 업데이트
async function refreshApiModeBadge() {
  const mode = await checkApiServerMode(settings.nexonApiKey);
  const badge = document.getElementById('apiModeBadge');
  if (mode === 'live') {
    badge.textContent = '넥슨 API 연동';
    badge.classList.add('live');
  } else {
    badge.textContent = '데모 모드';
    badge.classList.remove('live');
  }
}

// 초기화 및 이벤트 바인딩
function init() {
  // OCR 엔진 준비
  const ocrStatusPill = document.getElementById('ocrStatusPill');
  const startCaptureBtn = document.getElementById('startCaptureBtn');
  const stopCaptureBtn = document.getElementById('stopCaptureBtn');
  const resetRoiBtn = document.getElementById('resetRoiBtn');
  const ocrPreviewWrap = document.getElementById('ocrPreviewWrap');
  const ocrDebugWrap = document.getElementById('ocrDebugWrap');
  const ocrLastText = document.getElementById('ocrLastText');
  const ocrThresholdRange = document.getElementById('ocrThresholdRange');
  const ocrThresholdVal = document.getElementById('ocrThresholdVal');
  const ocrMatchBadge = document.getElementById('ocrMatchBadge');

  ocrThresholdRange.value = String(settings.threshold || 135);
  ocrThresholdVal.textContent = String(settings.threshold || 135);

  const setMatchBadge = (match, tested = false) => {
    if (match) {
      const gInfo = getGradeInfo(match.grade);
      ocrMatchBadge.className = match.type === 'diamond' ? 'badge badge-diamond' : 'badge badge-gold-only';
      ocrMatchBadge.textContent = `인식 성공! (${match.type === 'diamond' ? '다이아' : '골드'} · ${gInfo.label})`;
    } else if (tested) {
      ocrMatchBadge.className = 'badge badge-info';
      ocrMatchBadge.textContent = '키워드 미감지 (대비 기준값 또는 키워드 확인)';
    } else {
      ocrMatchBadge.className = 'badge badge-info';
      ocrMatchBadge.textContent = '대기 중';
    }
  };

  const ocrEngine = new ScreenOcrEngine({
    videoEl: document.getElementById('captureVideo'),
    overlayCanvas: document.getElementById('roiOverlayCanvas'),
    preprocessCanvas: document.getElementById('ocrPreprocessCanvas'),
    getConfig: () => settings,
    onStatus: (status, label) => {
      ocrStatusPill.className = `status-pill status-${status}`;
      ocrStatusPill.textContent = label;
      const streamActive = Boolean(ocrEngine && ocrEngine.isRunning);
      startCaptureBtn.classList.toggle('hidden', streamActive);
      stopCaptureBtn.classList.toggle('hidden', !streamActive);
      resetRoiBtn.classList.toggle('hidden', !streamActive);
      ocrPreviewWrap.classList.toggle('hidden', !streamActive);
      if (streamActive) {
        ocrDebugWrap.classList.remove('hidden');
      }
    },
    onText: (txt) => {
      ocrLastText.textContent = txt;
    },
    onDetect: (match) => {
      setMatchBadge(match, true);
      addTreasureEvent(match.type, match.grade || 'rare', 'auto', match.detectedExp || 0);

      // 채팅창에 남은 횟수 또는 현재 분수(예: 5/10)가 함께 인식되면 접속 전 미기록 횟수를 자동 보정
      const ch = getActiveChar();
      const maxCap = getMaxDailyCount();
      let impliedTotal = null;
      if (typeof match.remainingCount === 'number') {
        impliedTotal = Math.max(0, maxCap - match.remainingCount);
      } else if (match.fraction && typeof match.fraction.current === 'number') {
        impliedTotal = match.fraction.current;
      }
      if (impliedTotal !== null) {
        const loggedCnt = getTodayEvents(ch.ocid).length;
        const neededPrior = Math.max(0, impliedTotal - loggedCnt);
        if (neededPrior > getPriorCount(ch.ocid)) {
          setPriorCount(neededPrior, ch.ocid);
          showToast(`채팅창 잔여 횟수 감지 → 접속 전 먹은 ${neededPrior}회 자동 보정 (${impliedTotal}/${maxCap})`);
        }
      }
    },
  });

  let lastTestImage = null;

  ocrThresholdRange.addEventListener('input', () => {
    settings.threshold = Number(ocrThresholdRange.value);
    ocrThresholdVal.textContent = String(settings.threshold);
    saveSettings();
  });

  ocrThresholdRange.addEventListener('change', async () => {
    if (lastTestImage && !ocrEngine.isRunning) {
      const res = await ocrEngine.testImageSource(lastTestImage.el, lastTestImage.w, lastTestImage.h);
      setMatchBadge(res.match, true);
    }
  });

  startCaptureBtn.addEventListener('click', async () => {
    try {
      await ocrEngine.start();
      showToast('화면 연결 완료! 채팅창 영역을 드래그해 맞춰주세요.');
    } catch (err) {
      ocrEngine.stop();
      if (err.name !== 'NotAllowedError') {
        showToast(err.message);
      }
    }
  });

  stopCaptureBtn.addEventListener('click', () => {
    ocrEngine.stop();
    showToast('화면 자동 인식을 중지했습니다.');
  });

  resetRoiBtn.addEventListener('click', () => {
    ocrEngine.resetRoi();
    showToast('채팅창 인식 영역을 기본 위치로 되돌렸습니다.');
  });

  // 실제 메이플 채팅창 형태 이미지를 캔버스에 그려 Tesseract.js 한국어 OCR로 직접 판독 테스트
  let simToggle = 0;
  const realOcrTestBtn = document.getElementById('realOcrTestBtn');
  realOcrTestBtn.addEventListener('click', async () => {
    realOcrTestBtn.disabled = true;
    realOcrTestBtn.textContent = '실제 OCR 분석 중...';
    ocrDebugWrap.classList.remove('hidden');
    try {
      const ch = getActiveChar();
      const testScenarios = ch.level >= 230
        ? [
            { type: 'gold', line: '[시스템] 폴로와 프리토의 유니크 골드 트레져 박스가 출현했습니다!', expLine: '[시스템] 보석으로 경험치를 39,000,000,000 얻었습니다.', color: '#fde047' },
            { type: 'diamond', line: '[시스템] 에스페시아의 레전드리 다이아 트레져 박스가 출현했습니다!', expLine: '[시스템] 보석으로 경험치를 780,000,000,000 얻었습니다.', color: '#86efac' },
            { type: 'gold', line: '[시스템] 폴로와 프리토의 에픽 골드 트레져 박스가 출현했습니다!', expLine: '[시스템] 보석으로 경험치를 19,500,000,000 얻었습니다.', color: '#d8b4fe' },
            { type: 'diamond', line: '[시스템] 에스페시아의 유니크 다이아 트레져 박스가 출현했습니다!', expLine: '[시스템] 보석으로 경험치를 390,000,000,000 얻었습니다.', color: '#7dd3fc' },
          ]
        : [
            { type: 'gold', line: '[시스템] 폴로와 프리토의 에픽 골드 트레져 박스가 출현했습니다!', expLine: '[시스템] 보석으로 경험치를 3,720,000,000 얻었습니다.', color: '#d8b4fe' },
            { type: 'gold', line: '[시스템] 폴로와 프리토의 레전드리 골드 트레져 박스가 출현했습니다!', expLine: '[시스템] 보석으로 경험치를 14,880,000,000 얻었습니다.', color: '#86efac' },
          ];
      const sc = testScenarios[simToggle % testScenarios.length];
      simToggle += 1;

      const testCanvas = document.createElement('canvas');
      testCanvas.width = 620;
      testCanvas.height = 110;
      const ctx = testCanvas.getContext('2d');
      ctx.fillStyle = '#12151c';
      ctx.fillRect(0, 0, testCanvas.width, testCanvas.height);
      ctx.font = 'bold 18px "Malgun Gothic", Pretendard, sans-serif';
      ctx.fillStyle = '#d1d5db';
      ctx.fillText('[일반] 경험치를 12,480,210 얻었습니다.', 14, 34);
      ctx.fillStyle = sc.color;
      ctx.fillText(sc.line, 14, 68);
      ctx.fillStyle = '#bef264';
      ctx.fillText(sc.expLine, 14, 96);

      lastTestImage = { el: testCanvas, w: testCanvas.width, h: testCanvas.height };
      const res = await ocrEngine.testImageSource(testCanvas, testCanvas.width, testCanvas.height);
      setMatchBadge(res.match, true);
      if (!res.match) {
        showToast('OCR 판독은 완료되었으나 키워드가 매칭되지 않았습니다. 인식 텍스트를 확인해 주세요.');
      }
    } catch (err) {
      showToast(`OCR 테스트 오류: ${err.message}`);
    } finally {
      realOcrTestBtn.disabled = false;
      realOcrTestBtn.textContent = '실제 OCR 이미지 테스트';
    }
  });

  // 실제 메이플 스크린샷 파일 업로드 / Ctrl+V 붙여넣기 OCR 검증
  async function runOcrOnBlob(blob) {
    ocrDebugWrap.classList.remove('hidden');
    ocrLastText.textContent = '스크린샷 이미지 OCR 분석 중...';
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = () => reject(new Error('이미지를 불러오지 못했습니다.'));
        img.src = url;
      });
      lastTestImage = { el: img, w: img.naturalWidth, h: img.naturalHeight };
      const res = await ocrEngine.testImageSource(img, img.naturalWidth, img.naturalHeight);
      setMatchBadge(res.match, true);
      if (!res.match) {
        showToast('스크린샷을 읽었지만 트레져 키워드가 감지되지 않았습니다. 대비 기준값 슬라이더를 조절해 보세요!');
      }
    } catch (err) {
      showToast(`이미지 OCR 오류: ${err.message}`);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  document.getElementById('ocrImageFileInput').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) {
      await runOcrOnBlob(file);
      e.target.value = '';
    }
  });

  window.addEventListener('paste', async (e) => {
    const items = e.clipboardData && e.clipboardData.items;
    if (!items) return;
    for (const item of items) {
      if (item.type && item.type.startsWith('image/')) {
        const blob = item.getAsFile();
        if (blob) {
          e.preventDefault();
          showToast('붙여넣은 스크린샷으로 실제 OCR 테스트를 시작합니다...');
          await runOcrOnBlob(blob);
          break;
        }
      }
    }
  });

  // 캐릭터 검색/추가
  document.getElementById('charSearchForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = document.getElementById('charNameInput');
    const btn = document.getElementById('charSearchBtn');
    const name = input.value.trim();
    if (!name) return;

    btn.disabled = true;
    btn.textContent = '조회 중...';
    try {
      const { character, mode } = await fetchMapleCharacter(name, settings.nexonApiKey);
      const existingIdx = state.characters.findIndex(
        (c) => c.ocid === character.ocid || c.name === character.name
      );
      if (existingIdx >= 0) {
        state.characters[existingIdx] = character;
      } else {
        state.characters.push(character);
      }
      state.activeCharId = character.ocid;
      input.value = '';
      saveState();
      renderAll();
      showToast(
        mode === 'live'
          ? `${character.name} (Lv.${character.level}) 넥슨 API 조회 완료!`
          : `${character.name} 데모 캐릭터를 추가했습니다. (설정에서 API 키 등록 시 실연동)`
      );
    } catch (err) {
      showToast(err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = '캐릭터 추가';
    }
  });

  // 등급별 원클릭 카운터 버튼
  document.querySelectorAll('.btn-grade[data-box]').forEach((btn) => {
    btn.addEventListener('click', () => {
      addTreasureEvent(btn.dataset.box, btn.dataset.grade, 'manual');
    });
  });
  document.getElementById('undoBtn').addEventListener('click', undoLastEvent);
  document.getElementById('resetTodayBtn').addEventListener('click', resetTodayEvents);
  document.getElementById('pipBtn').addEventListener('click', openMiniPip);
  document.getElementById('exportCsvBtn').addEventListener('click', exportCsv);

  // 접속 전 먹은 횟수 보정 (- / +)
  document.getElementById('priorDecBtn').addEventListener('click', () => {
    setPriorCount(getPriorCount() - 1);
  });
  document.getElementById('priorIncBtn').addEventListener('click', () => {
    setPriorCount(getPriorCount() + 1);
  });

  // 썬데이 15회 토글
  document.getElementById('sundayModeToggle').addEventListener('change', (e) => {
    state.sundayMode = e.target.checked;
    saveState();
    renderAll();
    showToast(state.sundayMode ? '썬데이 메이플 모드(최대 15회)로 전환했습니다.' : '기본 일일 모드(최대 10회)로 전환했습니다.');
  });

  // 사냥터 선택 (몹 기본 경험치 프리셋 자동 반영)
  document.querySelectorAll('#mapChips .chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      state.selectedMap = chip.dataset.map;
      state.baseMobExp = getPresetMobExp(state.selectedMap);
      saveState();
      renderTrackerCard();
      showToast(`${state.selectedMap} 사냥터 선택 (몹 기본 경험치 ${state.baseMobExp.toLocaleString()})`);
    });
  });

  document.getElementById('baseMobExpInput').addEventListener('change', (e) => {
    const val = Math.max(1000, Math.round(Number(e.target.value) || 0));
    state.baseMobExp = val;
    saveState();
    renderTrackerCard();
  });

  // 기록 서브 탭
  document.querySelectorAll('.sub-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      activeHistoryTab = tab.dataset.view;
      document.querySelectorAll('.sub-tab').forEach((t) => t.classList.toggle('active', t === tab));
      document.getElementById('todayLogView').classList.toggle('hidden', activeHistoryTab !== 'todayLog');
      document.getElementById('dailyHistoryView').classList.toggle('hidden', activeHistoryTab !== 'dailyHistory');
    });
  });

  // 사냥 타이머
  document.querySelectorAll('.preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.preset-btn').forEach((b) => b.classList.toggle('active', b === btn));
      timerState.presetMinutes = Number(btn.dataset.minutes);
      resetGrindTimer();
    });
  });
  document.getElementById('timerStartBtn').addEventListener('click', startGrindTimer);
  document.getElementById('timerPauseBtn').addEventListener('click', pauseGrindTimer);
  document.getElementById('timerResetBtn').addEventListener('click', resetGrindTimer);

  // 키보드 단축키 (입력창 포커스 중엔 비활성)
  window.addEventListener('keydown', (e) => {
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || e.ctrlKey || e.metaKey || e.altKey) return;
    const key = e.key.toLowerCase();
    if (key === '1') addTreasureEvent('gold', 'rare', 'manual');
    else if (key === '2') addTreasureEvent('gold', 'epic', 'manual');
    else if (key === '3') addTreasureEvent('gold', 'unique', 'manual');
    else if (key === '4') addTreasureEvent('gold', 'legendary', 'manual');
    else if (key === 'q') addTreasureEvent('diamond', 'rare', 'manual');
    else if (key === 'w') addTreasureEvent('diamond', 'epic', 'manual');
    else if (key === 'e') addTreasureEvent('diamond', 'unique', 'manual');
    else if (key === 'r') addTreasureEvent('diamond', 'legendary', 'manual');
    else if (key === 'z') undoLastEvent();
  });

  // 모달 열기/닫기
  const openModal = (id) => document.getElementById(id).classList.remove('hidden');
  const closeModal = (id) => document.getElementById(id).classList.add('hidden');

  document.getElementById('openSettingsBtn').addEventListener('click', () => {
    document.getElementById('nexonApiKeyInput').value = settings.nexonApiKey || '';
    document.getElementById('goldKeywordsInput').value = settings.goldKeywords.join(', ');
    document.getElementById('diamondKeywordsInput').value = settings.diamondKeywords.join(', ');
    document.getElementById('cooldownSecInput').value = settings.cooldownSec;
    openModal('settingsModal');
  });

  document.getElementById('saveSettingsBtn').addEventListener('click', async () => {
    settings.nexonApiKey = document.getElementById('nexonApiKeyInput').value.trim();
    const gList = document.getElementById('goldKeywordsInput').value.split(',').map((s) => s.trim()).filter(Boolean);
    const dList = document.getElementById('diamondKeywordsInput').value.split(',').map((s) => s.trim()).filter(Boolean);
    if (gList.length) settings.goldKeywords = gList;
    if (dList.length) settings.diamondKeywords = dList;
    settings.cooldownSec = Math.max(5, Math.min(300, Number(document.getElementById('cooldownSecInput').value) || 45));
    saveSettings();
    closeModal('settingsModal');
    await refreshApiModeBadge();
    showToast('설정을 저장했습니다.');
  });

  document.getElementById('resetSettingsBtn').addEventListener('click', () => {
    settings = { nexonApiKey: '', ...DEFAULT_OCR_CONFIG };
    saveSettings();
    document.getElementById('nexonApiKeyInput').value = '';
    document.getElementById('goldKeywordsInput').value = settings.goldKeywords.join(', ');
    document.getElementById('diamondKeywordsInput').value = settings.diamondKeywords.join(', ');
    document.getElementById('cooldownSecInput').value = settings.cooldownSec;
    refreshApiModeBadge();
    showToast('설정을 기본값으로 복원했습니다.');
  });

  document.getElementById('openPrivacyBtn').addEventListener('click', () => openModal('privacyModal'));
  document.getElementById('openTermsBtn').addEventListener('click', () => openModal('privacyModal'));

  document.querySelectorAll('[data-close-modal]').forEach((el) => {
    el.addEventListener('click', () => closeModal(el.dataset.closeModal));
  });

  // 초기 렌더링
  renderAll();
  renderGrindTimer();
  updateMidnightClock();
  refreshApiModeBadge();
  window.setInterval(updateMidnightClock, 1000);
}

init();
