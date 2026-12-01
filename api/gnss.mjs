// Nevada Jeodezi Laboratuvarı günlük çözümleri CORS izni vermez ve ~1,5 MB'tır.
// Bu fonksiyon yalnız gereken sütunları, hiç hesap yapmadan geçirir.
const ISTASYONLAR = new Set(['ISTA', 'TUBI', 'ANKR', 'MERS', 'KRS1', 'IZMI', 'ZONG', 'FEEK', 'ONIY', 'ANTL', 'ESKS', 'AKSR', 'DATC', 'AYVL', 'ERZR', 'ANTP']);
// yıl, doğu(tam+kesir), kuzey(tam+kesir), sigma doğu, sigma kuzey, enlem, boylam
const SUTUN = [2, 7, 8, 9, 10, 14, 15, 20, 21];
const duz = { 'Content-Type': 'text/plain; charset=utf-8' };

export async function GET(istek) {
  const ist = new URL(istek.url).searchParams.get('ist') ?? '';
  if (!ISTASYONLAR.has(ist)) return new Response('Bilinmeyen istasyon', { status: 400, headers: duz });
  try {
    const yanit = await fetch(`https://geodesy.unr.edu/gps_timeseries/IGS20/tenv3/IGS20/${ist}.tenv3`, { signal: AbortSignal.timeout(25000) });
    if (!yanit.ok) throw new Error(`NGL HTTP ${yanit.status}`);
    const satirlar = (await yanit.text()).split('\n').slice(1).map((s) => s.trim().split(/\s+/)).filter((p) => p[0] === ist && p.length > 21);
    if (!satirlar.length) throw new Error('Beklenmeyen biçim');
    return new Response(satirlar.map((p) => SUTUN.map((i) => p[i]).join(' ')).join('\n'), {
      headers: { ...duz, 'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800' },
    });
  } catch (hata) {
    console.error(hata);
    return new Response('GNSS verisi alınamadı', { status: 502, headers: { ...duz, 'Cache-Control': 'no-store' } });
  }
}
