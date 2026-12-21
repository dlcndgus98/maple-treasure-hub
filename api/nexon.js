// Vercel Serverless Function: /api/nexon
// 무료 배포 시 Vercel Project Settings > Environment Variables에 NEXON_API_KEY 등록

const NEXON_BASE = 'https://open.api.nexon.com/maplestory/v1';

async function nexonGet(path, apiKey) {
  const res = await fetch(`${NEXON_BASE}${path}`, {
    headers: { 'x-nxopen-api-key': apiKey },
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

module.exports = async function handler(req, res) {
  const action = req.query.action || 'character';
  const apiKey = process.env.NEXON_API_KEY || req.headers['x-local-nexon-key'] || '';

  if (action === 'status') {
    return res.status(200).json({ configured: Boolean(apiKey) });
  }

  if (!apiKey) {
    return res.status(200).json({ mode: 'demo', message: 'NEXON_API_KEY 미설정 (데모 모드)' });
  }

  if (action === 'character') {
    const name = String(req.query.name || '').trim();
    if (!name) return res.status(400).json({ mode: 'live', error: '캐릭터 닉네임을 입력해 주세요.' });

    const idRes = await nexonGet(`/id?character_name=${encodeURIComponent(name)}`, apiKey);
    if (!idRes.ok || !idRes.data.ocid) {
      const msg = idRes.status === 400
        ? `'${name}' 캐릭터를 찾을 수 없습니다.`
        : '넥슨 API 키 오류 또는 요청 한도 초과입니다.';
      return res.status(idRes.status || 400).json({ mode: 'live', error: msg });
    }

    const ocid = idRes.data.ocid;
    const [basicRes, statRes, unionRes] = await Promise.all([
      nexonGet(`/character/basic?ocid=${encodeURIComponent(ocid)}`, apiKey),
      nexonGet(`/character/stat?ocid=${encodeURIComponent(ocid)}`, apiKey),
      nexonGet(`/user/union?ocid=${encodeURIComponent(ocid)}`, apiKey),
    ]);

    const basic = basicRes.data || {};
    const finalStats = (statRes.data && statRes.data.final_stat) || [];
    const cpObj = finalStats.find((s) => s.stat_name === '전투력');
    const unionLevel = (unionRes.data && unionRes.data.union_level) || 0;

    res.setHeader('Cache-Control', 's-maxage=120, stale-while-revalidate=300');
    return res.status(200).json({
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
    });
  }

  return res.status(400).json({ error: '지원하지 않는 요청입니다.' });
}
