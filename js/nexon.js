// 넥슨 Open API 연동 + 데모 모드 폴백 모듈

export const DEMO_CHARACTERS = {
  아델본캐: {
    ocid: 'demo-adel-282',
    name: '아델본캐',
    world: '스카니아',
    job: '아델',
    level: 282,
    guild: '트레져길드',
    combatPower: 248500000,
    unionLevel: 9120,
    exp: 0,
    expRate: 42.15,
    image: '',
    isDemo: true,
  },
  비숍부캐: {
    ocid: 'demo-bishop-261',
    name: '비숍부캐',
    world: '루나',
    job: '비숍',
    level: 261,
    guild: '성직자모임',
    combatPower: 61500000,
    unionLevel: 9120,
    exp: 0,
    expRate: 18.4,
    image: '',
    isDemo: true,
  },
  하이퍼버닝: {
    ocid: 'demo-burning-218',
    name: '하이퍼버닝',
    world: '엘리시움',
    job: '렌',
    level: 218,
    guild: '버닝길드',
    combatPower: 14200000,
    unionLevel: 6450,
    exp: 0,
    expRate: 63.2,
    image: '',
    isDemo: true,
  },
};

export function formatCombatPower(val) {
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return '-';
  const eok = Math.floor(num / 100000000);
  const man = Math.floor((num % 100000000) / 10000);
  if (eok > 0 && man > 0) return `${eok.toLocaleString()}억 ${man.toLocaleString()}만`;
  if (eok > 0) return `${eok.toLocaleString()}억`;
  if (man > 0) return `${man.toLocaleString()}만`;
  return num.toLocaleString();
}

function buildDeterministicDemo(name) {
  if (DEMO_CHARACTERS[name]) {
    return { ...DEMO_CHARACTERS[name] };
  }
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  const worlds = ['스카니아', '베라', '루나', '제니스', '크로아', '유니온', '엘리시움', '에오스'];
  const jobs = ['아델', '나이트로드', '비숍', '듀얼블레이드', '아크메이지(불,독)', '윈드브레이커', '히어로', '섀도어', '소울마스터', '호영'];
  const level = 225 + (hash % 64); // 225 ~ 288
  return {
    ocid: `demo-${hash.toString(16)}`,
    name,
    world: worlds[hash % worlds.length],
    job: jobs[(hash >> 3) % jobs.length],
    level,
    guild: '데모길드',
    combatPower: (1500 + (hash % 24000)) * 10000,
    unionLevel: 6000 + (hash % 3500),
    exp: 0,
    expRate: Number(((hash % 8500) / 100).toFixed(2)),
    image: '',
    isDemo: true,
  };
}

const NEXON_BASE = 'https://open.api.nexon.com/maplestory/v1';

function isStaticGithubPages() {
  return typeof window !== 'undefined' && window.location.hostname.endsWith('github.io');
}

async function fetchDirectFromNexon(name, apiKey) {
  const nexonGet = async (path) => {
    const res = await fetch(`${NEXON_BASE}${path}`, {
      headers: { 'x-nxopen-api-key': apiKey },
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  };

  const idRes = await nexonGet(`/id?character_name=${encodeURIComponent(name)}`);
  if (!idRes.ok || !idRes.data.ocid) {
    const msg = idRes.status === 400
      ? `'${name}' 캐릭터를 찾을 수 없습니다. (닉네임 오타 또는 최근 접속 기록 없음)`
      : '넥슨 API 키가 유효하지 않거나 요청 한도를 초과했습니다.';
    throw new Error(msg);
  }

  const ocid = idRes.data.ocid;
  const [basicRes, statRes, unionRes] = await Promise.all([
    nexonGet(`/character/basic?ocid=${encodeURIComponent(ocid)}`),
    nexonGet(`/character/stat?ocid=${encodeURIComponent(ocid)}`),
    nexonGet(`/user/union?ocid=${encodeURIComponent(ocid)}`),
  ]);

  const basic = basicRes.data || {};
  const finalStats = (statRes.data && statRes.data.final_stat) || [];
  const cpObj = finalStats.find((s) => s.stat_name === '전투력');
  const unionLevel = (unionRes.data && unionRes.data.union_level) || 0;

  return {
    mode: 'live',
    character: {
      ocid,
      name: basic.character_name || name,
      world: basic.world_name || '',
      job: basic.character_class || '',
      level: Number(basic.character_level) || 0,
      guild: basic.character_guild_name || '',
      combatPower: cpObj ? Number(cpObj.stat_value) : 0,
      unionLevel: Number(unionLevel) || 0,
      exp: Number(basic.character_exp) || 0,
      expRate: Number(basic.character_exp_rate) || 0,
      image: basic.character_image || '',
      isDemo: false,
    },
  };
}

/**
 * 서버 프록시(/api/nexon) 또는 브라우저 설정 API 키로 넥슨 Open API 조회.
 * API 키가 미설정이면 데모 데이터를 반환합니다.
 */
export async function fetchMapleCharacter(characterName, localApiKey = '') {
  const trimmed = characterName.trim();
  if (!trimmed) {
    throw new Error('캐릭터 닉네임을 입력해 주세요.');
  }

  const cleanKey = (localApiKey || '').trim();

  // GitHub Pages 정적 환경에서 사용자가 설정에 API 키를 직접 입력한 경우 넥슨 공식 CORS API 직접 호출
  if (isStaticGithubPages() && cleanKey) {
    return fetchDirectFromNexon(trimmed, cleanKey);
  }

  if (!isStaticGithubPages()) {
    const headers = {};
    if (cleanKey) {
      headers['x-local-nexon-key'] = cleanKey;
    }

    try {
      const res = await fetch(`/api/nexon?action=character&name=${encodeURIComponent(trimmed)}`, {
        headers,
      });

      if (res.ok) {
        const data = await res.json();
        if (data && data.mode === 'live' && data.character) {
          return { character: data.character, mode: 'live' };
        }
        if (data && data.error && data.mode === 'live') {
          throw new Error(data.error);
        }
      } else if (res.status === 400 || res.status === 404) {
        const errJson = await res.json().catch(() => null);
        if (errJson && errJson.mode === 'live' && errJson.error) {
          throw new Error(errJson.error);
        }
      }
    } catch (err) {
      if (err.message && (err.message.includes('찾을 수 없') || err.message.includes('API 키'))) {
        throw err;
      }
    }
  }

  return {
    character: buildDeterministicDemo(trimmed),
    mode: 'demo',
  };
}

export async function checkApiServerMode(localApiKey = '') {
  if (localApiKey && localApiKey.trim()) return 'live';
  if (isStaticGithubPages()) return 'demo';
  try {
    const res = await fetch('/api/nexon?action=status');
    if (res.ok) {
      const data = await res.json();
      return data.configured ? 'live' : 'demo';
    }
  } catch {
    // 정적 호스팅이거나 로컬 파일 열기
  }
  return 'demo';
}
