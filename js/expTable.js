// 메이플스토리 레벨별 필요 경험치 테이블 & 트레져 헌터 보석 경험치 계산 모듈

// 주요 사냥터별 대표 몬스터 기본 경험치 프리셋 (도핑·레벨차 미적용 기준)
export const HUNTING_MAP_PRESETS = [
  { name: '아르카나', baseMobExp: 270000 },
  { name: '리멘', baseMobExp: 620000 },
  { name: '세르니움', baseMobExp: 1850000 },
  { name: '아르크스', baseMobExp: 2350000 },
  { name: '오디움', baseMobExp: 2850000 },
  { name: '도원경', baseMobExp: 3250000 },
  { name: '아르테리아', baseMobExp: 3750000 },
  { name: '카르시온', baseMobExp: 4350000 },
  { name: '탈라하트', baseMobExp: 5100000 },
];

// 트레져 박스 등급별 몬스터 마릿수 배수 (실제 메이플 공식: 골드 3,000~24,000배 / 다이아 30,000~240,000배)
export const TREASURE_MOB_MULTIPLIERS = {
  gold: {
    rare: 3000,
    epic: 6000,
    unique: 12000,
    legendary: 24000,
  },
  diamond: {
    rare: 30000,
    epic: 60000,
    unique: 120000,
    legendary: 240000,
  },
};

// 메이플스토리 공식 레벨별 필요 경험치 앵커 (Lv.200 ~ Lv.300)
// 넥슨 API의 character_exp / character_exp_rate가 있으면 실측 값을 우선 사용합니다.
const LEVEL_EXP_ANCHORS = [
  [200, 2207026470],
  [205, 5600000000],
  [210, 14800000000],
  [215, 29000000000],
  [220, 53500000000],
  [225, 92000000000],
  [230, 145000000000],
  [235, 220000000000],
  [240, 325000000000],
  [245, 470000000000],
  [250, 670000000000],
  [255, 1080000000000],
  [260, 1731919984062],
  [265, 3060000000000],
  [270, 5412465491853],
  [275, 13480000000000],
  [280, 33647601750165],
  [285, 99512176519276],
  [290, 294305470836577],
  [295, 870000000000000],
  [300, 2500000000000000],
];

export function getRequiredExpForLevel(level, character = null) {
  // 넥슨 Open API에서 현재 경험치와 경험치율(%)이 내려왔다면 100% 정확한 필요 경험치 역산
  if (
    character &&
    Number(character.exp) > 0 &&
    Number(character.expRate) >= 1
  ) {
    return Math.round(Number(character.exp) / (Number(character.expRate) / 100));
  }

  const lv = Math.max(200, Math.min(300, Math.floor(Number(level) || 260)));

  for (let i = 0; i < LEVEL_EXP_ANCHORS.length; i += 1) {
    if (LEVEL_EXP_ANCHORS[i][0] === lv) {
      return LEVEL_EXP_ANCHORS[i][1];
    }
    if (i < LEVEL_EXP_ANCHORS.length - 1) {
      const [l1, e1] = LEVEL_EXP_ANCHORS[i];
      const [l2, e2] = LEVEL_EXP_ANCHORS[i + 1];
      if (lv > l1 && lv < l2) {
        // 구간 내 지수 보간
        const ratio = (lv - l1) / (l2 - l1);
        return Math.round(e1 * Math.pow(e2 / e1, ratio));
      }
    }
  }
  return LEVEL_EXP_ANCHORS[LEVEL_EXP_ANCHORS.length - 1][1];
}

export function getMobMultiplier(type, grade = 'rare') {
  const table = TREASURE_MOB_MULTIPLIERS[type] || TREASURE_MOB_MULTIPLIERS.gold;
  return table[grade] || table.rare;
}

export function getPresetMobExp(mapName) {
  const found = HUNTING_MAP_PRESETS.find((m) => m.name === mapName);
  return found ? found.baseMobExp : 3250000;
}

export function calculateTreasureExp(type, grade, baseMobExp) {
  const mobExp = Math.max(0, Number(baseMobExp) || 0);
  return Math.round(mobExp * getMobMultiplier(type, grade));
}

export function formatKoreanExp(val) {
  const num = Math.round(Number(val) || 0);
  if (num <= 0) return '0';
  const jo = Math.floor(num / 1000000000000);
  const eok = Math.floor((num % 1000000000000) / 100000000);
  const man = Math.floor((num % 100000000) / 10000);

  if (jo > 0) {
    return eok > 0 ? `${jo.toLocaleString()}조 ${eok.toLocaleString()}억` : `${jo.toLocaleString()}조`;
  }
  if (eok > 0) {
    return man > 0 ? `${eok.toLocaleString()}억 ${man.toLocaleString()}만` : `${eok.toLocaleString()}억`;
  }
  if (man > 0) {
    return `${man.toLocaleString()}만`;
  }
  return num.toLocaleString();
}

export function formatExpPercent(expGain, reqExp) {
  if (!reqExp || reqExp <= 0 || !expGain) return '0.00%';
  const pct = (expGain / reqExp) * 100;
  if (pct > 0 && pct < 0.01) return `${pct.toFixed(4)}%`;
  if (pct < 1) return `${pct.toFixed(3)}%`;
  return `${pct.toFixed(2)}%`;
}
