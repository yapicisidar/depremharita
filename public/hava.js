// Open-Meteo'dan anlık hava: rüzgâr ve yağış ızgarası + şehirler, haritada animasyon.
const X0 = 25.5, Y0 = 35.5, ADIM = 0.75, NX = 27, NY = 10;
const GECERLI = 20 * 60e3;
const ESIK = 0.1; // mm/sa
const SEHIRLER = [
  ['İstanbul', 41.01, 28.98, 1], ['Ankara', 39.93, 32.86, 1], ['İzmir', 38.42, 27.14, 1], ['Antalya', 36.9, 30.7, 1],
  ['Trabzon', 41.0, 39.72, 1], ['Diyarbakır', 37.91, 40.23, 1], ['Adana', 37.0, 35.32, 1], ['Van', 38.5, 43.38, 1],
  ['Bursa', 40.19, 29.06], ['Edirne', 41.68, 26.56], ['Çanakkale', 40.15, 26.41], ['Muğla', 37.22, 28.36], ['Konya', 37.87, 32.48],
  ['Eskişehir', 39.78, 30.52], ['Kastamonu', 41.38, 33.78], ['Samsun', 41.29, 36.33], ['Kayseri', 38.73, 35.48], ['Sivas', 39.75, 37.02],
  ['Malatya', 38.35, 38.31], ['Gaziantep', 37.07, 37.38], ['Şanlıurfa', 37.16, 38.79], ['Erzurum', 39.9, 41.27], ['Kars', 40.6, 43.1], ['Hatay', 36.2, 36.16],
];
const ALANLAR = 'temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,snowfall,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m';
const YONLER = ['kuzey', 'kuzeydoğu', 'doğu', 'güneydoğu', 'güney', 'güneybatı', 'batı', 'kuzeybatı'];
const yon = (d) => YONLER[Math.round(d / 45) % 8];

function hal(kod) {
  if (kod === 0) return ['Açık', 'gunes'];
  if (kod <= 2) return ['Parçalı bulutlu', 'parcali'];
  if (kod === 3) return ['Kapalı', 'bulut'];
  if (kod <= 48) return ['Sisli', 'sis'];
  if (kod <= 57) return ['Çisenti', 'yagmur'];
  if (kod <= 67) return ['Yağmurlu', 'yagmur'];
  if (kod <= 77) return ['Karlı', 'kar'];
  if (kod <= 82) return ['Sağanak yağışlı', 'yagmur'];
  if (kod <= 86) return ['Kar sağanağı', 'kar'];
  return ['Gök gürültülü', 'firtina'];
}
const BULUT = '<path d="M6 14a3.500 3.500 0 0 1 .4-7 4.500 4.500 0 0 1 8.600 1.300A2.900 2.900 0 0 1 14.800 14z" fill="currentColor"/>';
const SIMGE = {
  gunes: '<circle cx="10" cy="10" r="4" fill="currentColor"/><path d="M10 1.500v2.500M10 16v2.500M1.500 10H4M16 10h2.500M4 4l1.800 1.800M14.200 14.200 16 16M4 16l1.800-1.800M14.200 5.800 16 4"/>',
  parcali: `<circle cx="14" cy="6" r="3.500" fill="none"/>${BULUT}`,
  bulut: BULUT,
  sis: '<path d="M3 6h14M5 10h12M3 14h11"/>',
  yagmur: `${BULUT}<path d="M7 16l-1 2.500M11 16l-1 2.500M15 16l-1 2.500"/>`,
  kar: `${BULUT}<path d="M6.500 17.500h.01M10.500 18.500h.01M14.500 17.500h.01" stroke-width="2.600"/>`,
  firtina: `${BULUT}<path d="M11 13l-2.500 3h3L9 19"/>`,
};
const simge = (ad) => `<svg class="hava-simge" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true">${SIMGE[ad]}</svg>`;

export function havaKur({ L, harita, css, el, $, bildir, azHareket, dar, gitNokta }) {
  const acik = { ruzgar: true, yagis: true, sehir: true };
  let izgara = null, sehirler = [], zaman = 0, hata = false, aliniyor = false;

  /* ---------- Veri ---------- */
  async function getir() {
    try {
      const k = JSON.parse(localStorage.getItem('hava-v1'));
      if (k && Date.now() - k.zaman < GECERLI) return k;
    } catch {}
    const en = [], bo = [];
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { en.push(Y0 + j * ADIM); bo.push(X0 + i * ADIM); }
    for (const [, e, b] of SEHIRLER) { en.push(e); bo.push(b); }
    const y = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${en}&longitude=${bo}&current=${ALANLAR}&wind_speed_unit=kmh&timezone=Europe%2FIstanbul`, { signal: AbortSignal.timeout(20000) });
    if (!y.ok) throw new Error(`Open-Meteo HTTP ${y.status}`);
    const j = await y.json();
    if (!Array.isArray(j) || j.length !== en.length) throw new Error('Beklenmeyen hava verisi');
    const noktalar = j.map(({ current: c }) => {
      const kat = 3600 / c.interval; // toplam → saatlik şiddet
      return { t: c.temperature_2m, h: c.apparent_temperature, n: c.relative_humidity_2m, y: c.precipitation * kat, k: c.snowfall > 0 ? 1 : 0, kod: c.weather_code, r: c.wind_speed_10m, d: c.wind_direction_10m, g: c.wind_gusts_10m };
    });
    const sonuc = { zaman: Date.now(), noktalar };
    try { localStorage.setItem('hava-v1', JSON.stringify(sonuc)); } catch {}
    return sonuc;
  }
  async function al() {
    if (aliniyor) return;
    aliniyor = true;
    try {
      const s = await getir();
      const g = s.noktalar.slice(0, NX * NY);
      izgara = {
        u: g.map((p) => -p.r * Math.sin((p.d * Math.PI) / 180)), // rüzgârın gittiği yön
        v: g.map((p) => -p.r * Math.cos((p.d * Math.PI) / 180)),
        y: g.map((p) => p.y), k: g.map((p) => p.k),
      };
      sehirler = SEHIRLER.map(([ad, enlem, boylam, buyuk], n) => ({ ad, enlem, boylam, buyuk, ...s.noktalar[NX * NY + n] }));
      zaman = s.zaman; hata = false;
    } catch (h) { console.error(h); hata = true; if (!izgara) bildir('Hava durumu alınamadı. Deprem haritası çalışmaya devam ediyor.'); }
    aliniyor = false;
    panelCiz(); sehirCiz(); yerlestir();
  }

  /* ---------- Tuvaller ---------- */
  const bolme = harita.createPane('hava');
  bolme.style.zIndex = 340; bolme.style.pointerEvents = 'none';
  const [tBoya, tRuzgar, tYagis] = ['boya', 'ruzgar', 'yagis'].map((a) => { const c = el('canvas', { className: `hava-tuval ${a}` }); bolme.append(c); return c; });
  const cBoya = tBoya.getContext('2d'), cRuzgar = tRuzgar.getContext('2d'), cYagis = tYagis.getContext('2d');
  const HUCRE = 14;
  let G = 0, Y = 0, kol = 0, alan = null, ruzgarlar = [], damlalar = [], yagisli = [], kare = 0, sonKare = 0, gizli = false, renkR = '#fff', renkY = '#3fd0a8', renkK = '#fff';

  // Ekranı hücrelere bölüp ızgarayı bir kez ara değerler; kareler yalnızca bu tabloyu okur.
  function alanKur() {
    kol = Math.ceil(G / HUCRE) + 1;
    const sat = Math.ceil(Y / HUCRE) + 1;
    alan = new Float32Array(kol * sat * 4);
    yagisli = [];
    for (let s = 0; s < sat; s++) for (let c = 0; c < kol; c++) {
      const ll = harita.containerPointToLatLng([c * HUCRE, s * HUCRE]);
      const fx = (ll.lng - X0) / ADIM, fy = (ll.lat - Y0) / ADIM, o = (s * kol + c) * 4;
      if (fx < 0 || fy < 0 || fx > NX - 1 || fy > NY - 1) { alan[o] = NaN; continue; }
      const i = Math.min(NX - 2, Math.floor(fx)), j = Math.min(NY - 2, Math.floor(fy)), a = fx - i, b = fy - j, n = j * NX + i;
      const ara = (d) => (d[n] * (1 - a) + d[n + 1] * a) * (1 - b) + (d[n + NX] * (1 - a) + d[n + NX + 1] * a) * b;
      alan[o] = ara(izgara.u); alan[o + 1] = ara(izgara.v); alan[o + 2] = ara(izgara.y) * Math.min(1, Math.min(fx, fy, NX - 1 - fx, NY - 1 - fy) / 0.8); // veri sınırında yumuşat
 alan[o + 3] = ara(izgara.k);
      if (alan[o + 2] >= ESIK) yagisli.push([c, s, alan[o + 2], alan[o + 3]]);
    }
  }
  const oku = (x, y) => (x < 0 || y < 0 || x >= G || y >= Y ? -1 : (Math.floor(y / HUCRE) * kol + Math.floor(x / HUCRE)) * 4);

  function boya() {
    cBoya.clearRect(0, 0, G, Y);
    if (!acik.yagis) return;
    // Yumuşak kenar için hücreler küçük bir tuvale çizilip büyütülür.
    const k = document.createElement('canvas');
    k.width = kol; k.height = alan.length / 4 / kol;
    const kc = k.getContext('2d');
    for (const [c, s, mm, kar] of yagisli) {
      kc.globalAlpha = Math.min(0.5, 0.34 * Math.log10(1 + (mm - ESIK) * 10));
      kc.fillStyle = kar > 0.5 ? renkK : renkY;
      kc.fillRect(c, s, 1, 1);
    }
    cBoya.imageSmoothingEnabled = true; cBoya.imageSmoothingQuality = 'high';
    cBoya.drawImage(k, -HUCRE / 2, -HUCRE / 2, k.width * HUCRE, k.height * HUCRE);
  }
  function yeniRuzgar(p = {}) { p.x = Math.random() * G; p.y = Math.random() * Y; p.omur = 30 + Math.random() * 70; return p; }
  function yeniDamla(p = {}) {
    const h = yagisli[Math.floor(Math.random() * yagisli.length)];
    if (!h) return p;
    p.x = (h[0] + Math.random() - 0.5) * HUCRE; p.y = (h[1] + Math.random() - 0.5) * HUCRE;
    p.kar = Math.random() < h[3]; p.omur = p.kar ? 30 + Math.random() * 30 : 8 + Math.random() * 10;
    p.hiz = p.kar ? 0.7 + Math.random() * 0.5 : 3.2 + Math.random() * 1.8; p.faz = Math.random() * 6;
    return p;
  }
  function yerlestir() {
    if (!izgara) return;
    // Izgara ~75 km aralıklı: parsel ölçeğinde animasyon anlamsız ve çizimi örter.
    gizli = harita.getZoom() >= 12;
    bolme.style.display = gizli ? 'none' : '';
    if (gizli) { cancelAnimationFrame(kare); return; }
    const b = harita.getSize(), oran = Math.min(devicePixelRatio || 1, 1.5);
    G = b.x; Y = b.y;
    for (const [t, c] of [[tBoya, cBoya], [tRuzgar, cRuzgar], [tYagis, cYagis]]) {
      t.width = G * oran; t.height = Y * oran; t.style.width = `${G}px`; t.style.height = `${Y}px`;
      c.setTransform(oran, 0, 0, oran, 0, 0);
      L.DomUtil.setPosition(t, harita.containerPointToLayerPoint([0, 0]));
    }
    renkR = css('--ruzgar-h'); renkY = css('--yagis-h'); renkK = css('--kar-h');
    alanKur(); boya();
    ruzgarlar = Array.from({ length: Math.round(Math.min(850, (G * Y) / 1250)) }, () => yeniRuzgar());
    damlalar = yagisli.length ? Array.from({ length: Math.min(700, Math.round(yagisli.length * 0.9) + 20) }, () => yeniDamla()) : [];
    cancelAnimationFrame(kare);
    if (azHareket.matches) return duragan();
    kare = requestAnimationFrame(adim);
  }
  // Hareket azaltma açıksa: animasyon yerine oklar ve yalnız renkli yağış alanı.
  function duragan() {
    if (!acik.ruzgar) return;
    cRuzgar.strokeStyle = renkR; cRuzgar.lineWidth = 1.4;
    for (let y = 24; y < Y; y += 46) for (let x = 24; x < G; x += 46) {
      const o = oku(x, y);
      if (o < 0 || !Number.isFinite(alan[o])) continue;
      const u = alan[o], v = -alan[o + 1], h = Math.hypot(u, v), uz = 5 + Math.min(14, h / 4), a = Math.atan2(v, u);
      const x2 = x + Math.cos(a) * uz, y2 = y + Math.sin(a) * uz;
      cRuzgar.globalAlpha = Math.min(0.9, 0.3 + h / 80);
      cRuzgar.beginPath(); cRuzgar.moveTo(x, y); cRuzgar.lineTo(x2, y2);
      for (const s of [2.6, -2.6]) { cRuzgar.moveTo(x2, y2); cRuzgar.lineTo(x2 + Math.cos(a + s) * 5, y2 + Math.sin(a + s) * 5); }
      cRuzgar.stroke();
    }
  }
  const KATMAN = [[0, 15, 0.5, 1.2], [15, 35, 0.7, 1.6], [35, 55, 0.88, 2], [55, Infinity, 1, 2.7]];
  function adim(an) {
    kare = requestAnimationFrame(adim);
    if (an - sonKare < 30) return;
    sonKare = an;
    if (acik.ruzgar) {
      cRuzgar.globalCompositeOperation = 'destination-out';
      cRuzgar.globalAlpha = 0.06; cRuzgar.fillStyle = '#000'; cRuzgar.fillRect(0, 0, G, Y);
      cRuzgar.globalCompositeOperation = 'source-over';
      cRuzgar.strokeStyle = renkR; cRuzgar.lineCap = 'round';
      const yollar = KATMAN.map(() => []);
      for (const p of ruzgarlar) {
        const o = oku(p.x, p.y);
        if (p.omur-- < 0 || o < 0 || !Number.isFinite(alan[o])) { yeniRuzgar(p); continue; }
        const u = alan[o], v = alan[o + 1], h = Math.hypot(u, v), x = p.x, y = p.y;
        p.x += u * 0.09; p.y -= v * 0.09;
        yollar[KATMAN.findIndex((k) => h < k[1])].push(x, y, p.x, p.y);
      }
      yollar.forEach((d, n) => {
        if (!d.length) return;
        cRuzgar.globalAlpha = KATMAN[n][2]; cRuzgar.lineWidth = KATMAN[n][3];
        cRuzgar.beginPath();
        for (let i = 0; i < d.length; i += 4) { cRuzgar.moveTo(d[i], d[i + 1]); cRuzgar.lineTo(d[i + 2], d[i + 3]); }
        cRuzgar.stroke();
      });
    }
    if (acik.yagis && damlalar.length) {
      cYagis.clearRect(0, 0, G, Y);
      cYagis.globalAlpha = 0.9; cYagis.strokeStyle = renkY; cYagis.fillStyle = renkK; cYagis.lineWidth = 1.3;
      cYagis.beginPath();
      for (const p of damlalar) {
        if (p.omur-- < 0) yeniDamla(p);
        const o = oku(p.x, p.y), e = o < 0 || !Number.isFinite(alan[o]) ? 0 : alan[o] * 0.035;
        if (p.kar) { p.y += p.hiz; p.x += e * 0.5 + Math.sin(p.omur * 0.2 + p.faz) * 0.4; cYagis.fillRect(p.x - 1.2, p.y - 1.2, 2.4, 2.4); }
        else { p.y += p.hiz; p.x += e; cYagis.moveTo(p.x, p.y); cYagis.lineTo(p.x - e * 1.6, p.y - 7); }
      }
      cYagis.stroke();
    }
  }
  harita.on('moveend resize', yerlestir);
  harita.on('zoomstart', () => { bolme.style.visibility = 'hidden'; });
  harita.on('zoomend', () => { bolme.style.visibility = ''; });
  azHareket.addEventListener('change', yerlestir);

  /* ---------- Şehirler ---------- */
  const sehirBolme = harita.createPane('sehirler');
  sehirBolme.style.zIndex = 430;
  const sehirGrubu = L.layerGroup().addTo(harita);
  function kart(s) {
    return el('div', { className: 'kart hava-kart' },
      el('strong', { textContent: `${Math.round(s.t)}°` }), el('em', { textContent: hal(s.kod)[0] }),
      el('b', { textContent: s.ad }),
      el('dl', {}, ...[['Hissedilen', `${Math.round(s.h)}°`], ['Rüzgâr', `${Math.round(s.r)} km/sa, ${yon(s.d)}`], ['Hamle', `${Math.round(s.g)} km/sa`],
        ['Yağış', s.y >= ESIK ? `${s.y.toLocaleString('tr-TR', { maximumFractionDigits: 1 })} mm/sa` : 'Yok'], ['Nem', `%${s.n}`]]
        .flatMap(([a, b]) => [el('dt', { textContent: a }), el('dd', { textContent: b })])));
  }
  function sehirCiz() {
    sehirGrubu.clearLayers();
    if (!acik.sehir) return;
    for (const s of sehirler) {
      const m = L.marker([s.enlem, s.boylam], { pane: 'sehirler', title: `${s.ad}: ${Math.round(s.t)}°, ${hal(s.kod)[0]}`, icon: L.divIcon({ className: `sehir${s.buyuk ? ' buyuk' : ''}`, iconSize: [52, 24], html: `${simge(hal(s.kod)[1])}<span>${Math.round(s.t)}°</span>` }) });
      m.bindPopup(() => kart(s), { autoPanPaddingTopLeft: dar.matches ? [10, 10] : [390, 10], autoPanPaddingBottomRight: dar.matches ? [10, 270] : [60, 120] });
      s.isaret = m;
      sehirGrubu.addLayer(m);
    }
  }

  /* ---------- Panel ---------- */
  function panelCiz() {
    const d = $('hava-durum');
    d.className = hata ? 'hata' : zaman ? '' : 'bekle';
    d.querySelector('span').textContent = zaman
      ? `${hata ? 'Yenilenemedi, ' : ''}${new Date(zaman).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })} verisi`
      : hata ? 'Hava durumu alınamadı' : 'Hava durumu alınıyor';
    if (!sehirler.length) return;
    const en = (f) => sehirler.reduce((a, b) => (f(b) > f(a) ? b : a));
    const r = en((s) => s.r), s1 = en((s) => s.t), s2 = en((s) => -s.t);
    const yagan = sehirler.filter((s) => s.y >= ESIK);
    $('hava-ozet').replaceChildren(...[['En rüzgârlı', r.ad, `${Math.round(r.r)} km/sa`], ['En sıcak', s1.ad, `${Math.round(s1.t)}°`], ['En soğuk', s2.ad, `${Math.round(s2.t)}°`]]
      .map(([b, ad, d2]) => el('div', {}, el('dt', { textContent: b }), el('dd', {}, el('b', { textContent: d2 }), ad))));
    $('hava-yagan').textContent = yagan.length ? `Yağış görülen şehirler: ${yagan.map((s) => s.ad).join(', ')}` : 'Listelenen şehirlerde şu an yağış yok.';
    $('hava-liste').replaceChildren(...[...sehirler].sort((a, b) => a.ad.localeCompare(b.ad, 'tr')).map((s) => {
      const b = el('button', { type: 'button' });
      b.innerHTML = simge(hal(s.kod)[1]);
      b.append(el('span', {}, el('b', { textContent: s.ad }), el('small', { textContent: `${hal(s.kod)[0]} · ${Math.round(s.r)} km/sa ${yon(s.d)}` })), el('strong', { textContent: `${Math.round(s.t)}°` }));
      b.addEventListener('click', () => {
        if (!acik.sehir) { acik.sehir = true; $('sehir-ac').checked = true; sehirCiz(); }
        gitNokta(s.enlem, s.boylam, 7);
        s.isaret.openPopup();
      });
      return el('li', {}, b);
    }));
  }
  for (const [id, ad] of [['ruzgar-ac', 'ruzgar'], ['yagis-ac', 'yagis'], ['sehir-ac', 'sehir']]) {
    $(id).addEventListener('change', (e) => { acik[ad] = e.target.checked; if (ad === 'sehir') sehirCiz(); else yerlestir(); });
  }
  $('hava-yenile').addEventListener('click', al);
  setInterval(() => { if (!document.hidden && Date.now() - zaman > GECERLI) al(); }, 60000);

  panelCiz();
  al();
  return { temaDegisti: yerlestir };
}
