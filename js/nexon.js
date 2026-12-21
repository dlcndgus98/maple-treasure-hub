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

function isStaticGithubPages() {
  return typeof window !== 'undefined' && window.location.hostname.endsWith('github.io');
}

/**
 * 서버 프록시(/api/nexon)를 통해 넥슨 Open API 조회.
 * API 키가 미설정이거나 정적 데모 호스팅(GitHub Pages)에서는 자동으로 데모 데이터를 반환합니다.
 */
export async function fetchMapleCharacter(characterName, localApiKey = '') {
  const trimmed = characterName.trim();
  if (!trimmed) {
    throw new Error('캐릭터 닉네임을 입력해 주세요.');
  }

  if (!isStaticGithubPages()) {
    const headers = {};
    if (localApiKey && localApiKey.trim()) {
      headers['x-local-nexon-key'] = localApiKey.trim();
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
  if (isStaticGithubPages()) return 'demo';
  if (localApiKey && localApiKey.trim()) return 'live';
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
