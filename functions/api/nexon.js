// Cloudflare Pages Function: /api/nexon
// 무료 배포 시 Cloudflare Pages 대시보드 > Settings > Environment variables에 NEXON_API_KEY 등록

const NEXON_BASE = 'https://open.api.nexon.com/maplestory/v1';

async function nexonGet(path, apiKey) {
  const res = await fetch(`${NEXON_BASE}${path}`, {
    headers: { 'x-nxopen-api-key': apiKey },
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const action = url.searchParams.get('action') || 'character';
  const apiKey = (env && env.NEXON_API_KEY) || request.headers.get('x-local-nexon-key') || '';

  const json = (body, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=120',
      },
    });

  if (action === 'status') {
    return json({ configured: Boolean(apiKey) });
  }

  if (!apiKey) {
    return json({ mode: 'demo', message: 'NEXON_API_KEY가 설정되지 않아 데모 모드로 동작합니다.' });
  }

  if (action === 'character') {
    const name = (url.searchParams.get('name') || '').trim();
    if (!name) return json({ mode: 'live', error: '캐릭터 닉네임을 입력해 주세요.' }, 400);

    const idRes = await nexonGet(`/id?character_name=${encodeURIComponent(name)}`, apiKey);
    if (!idRes.ok || !idRes.data.ocid) {
      const msg = idRes.status === 400
        ? `'${name}' 캐릭터를 찾을 수 없습니다. (최근 접속 기록이 없거나 닉네임이 다릅니다)`
        : '넥슨 API 키가 유효하지 않거나 요청 한도를 초과했습니다.';
      return json({ mode: 'live', error: msg }, idRes.status || 400);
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

    return json({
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

  return json({ error: '지원하지 않는 요청입니다.' }, 400);
}
