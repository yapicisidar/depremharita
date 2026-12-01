// "GNSS" sekmesi: modelin gerçek günlük ölçümlerle doğrulanması
import { istasyonOku } from './kayma.js';
import { seriOku, karsilastir } from './seri.js';

// Sıçrama epokları Nevada Jeodezi Laboratuvarı steps.txt'ten (anten değişimi ve yakın depremler)
const A = 'anten', ISTASYON = {
  ISTA: ['İstanbul', 41.104, 29.019, [[2016.353, A], [2025.307, '6,2 deprem']]],
  TUBI: ['Gebze', 40.787, 29.451, [[2016.09, A], [2016.438, A]], 2003.5],
  ANKR: ['Ankara', 39.887, 32.759, [[2008.345, A], [2017.476, A]], 2000.5],
  IZMI: ['İzmir', 38.395, 27.082, [[2017.444, '6,3 deprem'], [2018.791, 'ayar'], [2020.83, '7,0 deprem'], [2022.797, A]]],
  AYVL: ['Ayvalık', 39.311, 26.686, [[2014.392, '6,9 deprem'], [2017.444, '6,3 deprem'], [2020.83, '7,0 deprem']]],
  DATC: ['Datça', 36.709, 27.692, [[2017.548, '6,6 deprem'], [2020.83, '7,0 deprem']]],
  ESKS: ['Eskişehir', 39.746, 30.464, [[2023.099, '7,8 deprem']]],
  ANTL: ['Antalya', 36.888, 30.666, [[2023.099, '7,8 deprem']]],
  ZONG: ['Zonguldak', 41.45, 31.778, [[2022.893, '6,1 deprem'], [2023.099, '7,8 deprem']]],
  AKSR: ['Aksaray', 38.37, 33.998, [[2023.099, '7,8 deprem']]],
  MERS: ['Mersin (Erdemli)', 36.566, 34.256, [[2011.832, A], [2015.78, A], [2016.879, A], [2023.099, '7,8 deprem']]],
  FEEK: ['Adana (Feke)', 37.815, 35.912, [[2023.099, '7,8 deprem']]],
  ONIY: ['Osmaniye', 37.102, 36.254, [[2023.099, '7,8 deprem']]],
  ANTP: ['Gaziantep', 37.065, 37.374, [[2023.099, '7,8 deprem']]],
  ERZR: ['Erzurum', 39.906, 41.256, [[2011.808, '7,1 deprem'], [2020.452, '5,9 deprem'], [2023.099, '7,8 deprem']]],
  KRS1: ['Kars', 40.589, 43.093, [[2011.808, '7,1 deprem'], [2018.791, 'ayar'], [2023.099, '7,8 deprem']]],
};
const NS = 'http://www.w3.org/2000/svg';
const bicim = (x, k = 1) => x.toLocaleString('tr-TR', { minimumFractionDigits: k, maximumFractionDigits: k });
const isaretli = (x) => { const y = Math.round(x * 10) / 10 || 0; return `${y > 0 ? '+' : y < 0 ? '−' : ''}${bicim(Math.abs(y))}`; };

export function dogrulaKur({ L, harita, css, el, $, bildir, dar, gitNokta }) {
  const katman = L.layerGroup();
  const bellek = new Map();
  let ist = null, acikKod = null, sonuc = null, istek = 0, sekmeAcik = false;

  for (const [kod, [ad]] of Object.entries(ISTASYON)) $('g-ist').append(el('option', { value: kod, textContent: `${ad} (${kod})` }));
  function durum(m, tur = '') { $('g-durum').className = tur; $('g-durum').querySelector('span').textContent = m; }

  async function hesap(kod) {
    if (bellek.has(kod)) return bellek.get(kod);
    if (!ist) {
      const y = await fetch('veri/gnss_kurt2023.csv');
      if (!y.ok) throw new Error(`HTTP ${y.status}`);
      ist = istasyonOku(await y.text());
    }
    const y = await fetch(`/api/gnss?ist=${kod}`, { signal: AbortSignal.timeout(40000) });
    if (!y.ok) throw new Error(`GNSS HTTP ${y.status}`);
    const [, , , adimlar, bas] = ISTASYON[kod];
    const seri = seriOku(await y.text(), bas);
    const k = karsilastir(seri, ist, adimlar.map((a) => a[0]));
    if (!k) throw new Error('Kestirim yapılamadı');
    const s = { kod, seri, ...k };
    bellek.set(kod, s);
    return s;
  }

  async function sec(kod, git) {
    const no = ++istek;
    acikKod = kod;
    $('g-ist').value = kod;
    $('g-sonuc').hidden = true;
    isaretCiz();
    durum('Günlük ölçümler alınıyor', 'bekle');
    if (git) gitNokta(ISTASYON[kod][1], ISTASYON[kod][2], 6.5);
    try {
      const s = await hesap(kod);
      if (no !== istek) return;
      sonuc = s;
      durum(`${s.seri.gunSayisi.toLocaleString('tr-TR')} günlük çözüm, ${bicim2(s.seri.ilk)}–${bicim2(s.seri.son)}`);
      ciz();
    } catch (h) {
      console.error(h);
      if (no !== istek) return;
      sonuc = null;
      durum('Ölçümler alınamadı. Başka istasyon seçin veya tekrar deneyin.', 'hata');
    }
  }
  const bicim2 = (t) => t.toFixed(1);

  /* ---------- Harita ---------- */
  function isaretCiz() {
    katman.clearLayers();
    for (const [kod, [ad, lat, lon]] of Object.entries(ISTASYON)) {
      const m = L.circleMarker([lat, lon], { pane: 'parsel', radius: kod === acikKod ? 9 : 6, color: css('--eski-h'), weight: kod === acikKod ? 3 : 1.5, fillColor: css('--parsel-h'), fillOpacity: 0.95 });
      m.bindTooltip(`${ad} (${kod})`).on('click', () => sec(kod));
      katman.addLayer(m);
    }
  }

  /* ---------- Grafik ---------- */
  function svg(ad, oz, ...c) { const e = document.createElementNS(NS, ad); for (const [k, v] of Object.entries(oz)) e.setAttribute(k, v); e.append(...c); return e; }
  function hosAdim(aralik, hedef) { const h = aralik / hedef, u = 10 ** Math.floor(Math.log10(h)); return [1, 2, 5, 10].map((x) => x * u).find((x) => x >= h); }
  function grafik(kutu, b, k, baslik) {
    const { hafta } = sonuc.seri, o = b.olcum, egimsiz = $('g-egim').checked;
    const G = 332, Y = 178, sol = 38, sag = 6, ust = 8, alt = 22;
    const t0 = hafta[0].t, t1 = hafta.at(-1).t;
    // Eğimi çıkar: ölçülen hız düşülür; model çizgisi yalnız hız farkı kadar eğik kalır.
    const dus = (t, y) => (egimsiz ? y - o.v * (t - o.tm) - o.taban(t) : y);
    const nokta = hafta.map((h, i) => ({ t: h.t, y: dus(h.t, h[k]), kullan: o.kullan[i] }));
    const egri = [], modelEgri = [];
    const ornek = [];
    for (let i = 0; i <= 400; i++) ornek.push(t0 + ((t1 - t0) * i) / 400);
    for (const a of o.adimlar) ornek.push(a.t - 1e-4, a.t);
    ornek.sort((a, c) => a - c);
    for (const t of ornek) { egri.push([t, dus(t, o.deger(t))]); modelEgri.push([t, dus(t, o.taban(t) + o.v * (t0 - o.tm) + b.model * (t - t0))]); }
    const tum = [...nokta.filter((p) => p.kullan).map((p) => p.y), ...modelEgri.map((p) => p[1])];
    let en = Math.min(...tum), cok = Math.max(...tum);
    const pay = (cok - en) * 0.06 || 1; en -= pay; cok += pay;
    const X = (t) => sol + ((t - t0) / (t1 - t0)) * (G - sol - sag), V = (y) => ust + ((cok - y) / (cok - en)) * (Y - ust - alt);
    const s = svg('svg', { viewBox: `0 0 ${G} ${Y}`, role: 'img', 'aria-label': `${baslik} bileşeni: ölçülen ${bicim(o.v)}, model ${bicim(b.model)} milimetre bölü yıl` });
    const ya = hosAdim(cok - en, 4), xa = Math.max(1, hosAdim(t1 - t0, 5));
    for (let y = Math.ceil(en / ya) * ya; y <= cok; y += ya) s.append(svg('line', { x1: sol, x2: G - sag, y1: V(y), y2: V(y), class: 'izgara' }), svg('text', { x: sol - 5, y: V(y) + 4, class: 'eksen son' }, String(Math.round(y * 10) / 10).replace('.', ',').replace('-', '−')));
    for (let t = Math.ceil(t0 / xa) * xa; t <= t1; t += xa) s.append(svg('text', { x: X(t), y: Y - 6, class: 'eksen orta' }, String(t)));
    for (const a of o.adimlar) {
      const c = svg('line', { x1: X(a.t), x2: X(a.t), y1: ust, y2: Y - alt, class: 'sicrama' });
      s.append(c);
    }
    s.append(svg('path', { d: nokta.filter((p) => p.kullan).map((p) => `M${X(p.t).toFixed(1)} ${V(p.y).toFixed(1)}h0`).join(''), class: 'olcum' }));
    const yol = (d) => d.map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)} ${V(p[1]).toFixed(1)}`).join('');
    s.append(svg('path', { d: yol(egri), class: 'kestirim' }), svg('path', { d: yol(modelEgri), class: 'model' }));
    const im = svg('line', { y1: ust, y2: Y - alt, class: 'imlec', visibility: 'hidden' });
    s.append(im);
    const ipucu = el('output', { className: 'ipucu' });
    s.addEventListener('pointermove', (e) => {
      const r = s.getBoundingClientRect(), t = t0 + ((((e.clientX - r.left) / r.width) * G - sol) / (G - sol - sag)) * (t1 - t0);
      const p = nokta.reduce((a, c) => (Math.abs(c.t - t) < Math.abs(a.t - t) ? c : a));
      im.setAttribute('x1', X(p.t)); im.setAttribute('x2', X(p.t)); im.setAttribute('visibility', 'visible');
      const m = dus(p.t, o.taban(p.t) + o.v * (t0 - o.tm) + b.model * (p.t - t0));
      ipucu.textContent = `${p.t.toFixed(2)}: ölçüm ${isaretli(p.y)} mm, model ${isaretli(m)} mm`;
    });
    s.addEventListener('pointerleave', () => { im.setAttribute('visibility', 'hidden'); ipucu.textContent = ''; });
    kutu.replaceChildren(el('h3', { textContent: `${baslik} (mm)` }), s, ipucu);
  }

  const yorum = (t) => (t < 2 ? ['uyumlu', 'Uyumlu'] : t < 3 ? ['sinir', 'Sınırda'] : ['uyumsuz', 'Uyumsuz']);
  function ciz() {
    $('g-sonuc').hidden = !sonuc;
    if (!sonuc) return;
    const s = sonuc;
    $('g-tablo').replaceChildren(...[['Doğu', s.e], ['Kuzey', s.n]].map(([ad, b]) => {
      const [sinif, metin] = yorum(b.test);
      return el('tr', {}, el('td', { textContent: ad }), el('td', { textContent: `${bicim(b.olcum.v)} ± ${bicim(b.olcum.s, 2)}` }), el('td', { textContent: `${bicim(b.model)} ± ${bicim(b.sModel, 2)}` }), el('td', { textContent: isaretli(b.fark) }), el('td', {}, el('span', { className: `karar ${sinif}`, textContent: metin })));
    }));
    const adlar = ISTASYON[s.kod][3];
    const sic = s.e.olcum.adimlar.map((a) => {
      const tur = adlar.find((x) => Math.abs(x[0] - a.t) < 0.16)?.[1] ?? '', n = s.n.olcum.adimlar.find((x) => x.t === a.t);
      return el('li', { textContent: `${a.t.toFixed(1)} ${tur}: doğu ${isaretli(a.d)} mm, kuzey ${isaretli(n?.d ?? 0)} mm` });
    });
    $('g-sicrama').replaceChildren(...sic);
    $('g-sicrama-bas').hidden = !sic.length;
    $('g-bilgi').textContent = `Yıllık dalgalanma genliği: doğu ${bicim(s.e.olcum.genlik)}, kuzey ${bicim(s.n.olcum.genlik)} mm. Haftalık artık: ${bicim(s.e.olcum.s0)} ve ${bicim(s.n.olcum.s0)} mm. Bu istasyon${s.m.cikarilan > 1 ? ` ve 1 km çevresindeki ${s.m.cikarilan - 1} istasyon` : ''} modelden çıkarıldı; kullanılan en yakın istasyon ${bicim(s.m.enYakin)} km uzakta.`;
    grafik($('g-e'), s.e, 'e', 'Doğu'); grafik($('g-n'), s.n, 'n', 'Kuzey');
  }
  $('g-ist').addEventListener('change', (e) => sec(e.target.value, true));
  $('g-egim').addEventListener('change', ciz);

  /* ---------- Tümü ---------- */
  let calisiyor = false;
  $('g-hepsi').addEventListener('click', async () => {
    if (calisiyor) return;
    calisiyor = true;
    const b = $('g-hepsi'), satir = [], fark = [], hatali = [];
    const kodlar = Object.keys(ISTASYON);
    b.disabled = true;
    for (const [i, kod] of kodlar.entries()) {
      b.textContent = `${i + 1}/${kodlar.length} hesaplanıyor`;
      try {
        const s = await hesap(kod);
        fark.push(s.e.fark, s.n.fark);
        const enKotu = Math.max(s.e.test, s.n.test), [sinif, metin] = yorum(enKotu);
        const d = el('button', { type: 'button', textContent: ISTASYON[kod][0] });
        d.addEventListener('click', () => sec(kod, true));
        satir.push({ s, enKotu, tr: el('tr', {}, el('td', {}, d), el('td', { textContent: isaretli(s.e.fark) }), el('td', { textContent: isaretli(s.n.fark) }), el('td', {}, el('span', { className: `karar ${sinif}`, textContent: metin }))) });
      } catch (h) { console.error(kod, h); hatali.push(kod); }
    }
    b.disabled = false; b.textContent = 'Tüm istasyonları karşılaştır';
    calisiyor = false;
    if (!satir.length) { bildir('Hiçbir istasyon alınamadı.'); return; }
    const rms = Math.sqrt(fark.reduce((a, x) => a + x * x, 0) / fark.length), uyum = satir.filter((x) => x.enKotu < 2).length;
    $('g-hepsi-ozet').textContent = `${satir.length} istasyonda model−ölçüm farkı ${bicim(rms, 2)} mm/yıl (RMS). ${uyum} istasyon 2σ içinde uyumlu.${hatali.length ? ` Alınamayan: ${hatali.join(', ')}.` : ''}`;
    $('g-hepsi-govde').replaceChildren(...satir.map((x) => x.tr));
    $('g-hepsi-sonuc').hidden = false;
  });

  return {
    sekme: (a) => { sekmeAcik = a; if (a) { isaretCiz(); katman.addTo(harita); if (!acikKod) sec('ISTA'); } else katman.remove(); },
    temaDegisti: () => { if (sekmeAcik) isaretCiz(); },
  };
}
