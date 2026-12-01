// Kandilli listesi CORS izni vermediği ve windows-1254 kodlu olduğu için
// bu fonksiyon listeyi alır, UTF-8 metne çevirir ve 60 sn önbellekler.
const KAYNAK = 'http://www.koeri.boun.edu.tr/scripts/lst0.asp';

export async function GET() {
  try {
    const yanit = await fetch(KAYNAK, { signal: AbortSignal.timeout(9000) });
    if (!yanit.ok) throw new Error(`Kandilli HTTP ${yanit.status}`);
    const html = new TextDecoder('windows-1254').decode(await yanit.arrayBuffer());
    const liste = /<pre>([\s\S]*?)<\/pre>/i.exec(html)?.[1];
    // Hata sayfası önbelleğe girmesin: en az bir deprem satırı olmalı.
    if (!liste || !/^\d{4}\.\d{2}\.\d{2}\s/m.test(liste)) throw new Error('Beklenmeyen liste biçimi');
    return new Response(liste, {
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'public, max-age=0, s-maxage=60, stale-while-revalidate=300',
      },
    });
  } catch (hata) {
    console.error(hata);
    return new Response('Kandilli verisi alınamadı', {
      status: 502,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }
}
