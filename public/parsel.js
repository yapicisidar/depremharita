// "Parselim ne kadar kaydı?" sekmesi
import { istasyonOku, parselKaydir, fayUzakligi, yilaBol, tmTers, otele } from './kayma.js';

const ORNEKLER = [
  ['İç Anadolu (Yozgat)', 39.75, 34.85], ['Ege (Manisa)', 38.66, 27.36],
  ['Kuzey Anadolu Fayı (Gerede)', 40.79, 32.2], ['Hatay (Antakya)', 36.23, 36.14],
];
// Hız modelinin kapsamadığı ani hareketler
const BUYUK = [
  ['1999 İzmit (7,6)', 1999.63, 40.75, 29.86, 150], ['1999 Düzce (7,2)', 1999.87, 40.76, 31.16, 80], ['2011 Van (7,1)', 2011.81, 38.72, 43.5, 80],
  ['2020 Elazığ (6,8)', 2020.07, 38.36, 39.06, 70], ['2020 Sisam (7,0)', 2020.83, 37.9, 26.79, 80],
  ['2023 Pazarcık (7,8)', 2023.1, 37.23, 37.02, 300], ['2023 Elbistan (7,5)', 2023.1, 38.01, 37.2, 250],
];
const YONLER = ['kuzey', 'kuzeydoğu', 'doğu', 'güneydoğu', 'güney', 'güneybatı', 'batı', 'kuzeybatı'];
const yil = () => { const d = new Date(), b = new Date(d.getFullYear(), 0, 1); return d.getFullYear() + (d - b) / (new Date(d.getFullYear() + 1, 0, 1) - b); };
const uzaklik = (a, b, c, d) => Math.hypot((a - c) * 111.2, (b - d) * 111.2 * Math.cos((a * Math.PI) / 180));
const bicim = (x, k) => x.toLocaleString('tr-TR', { minimumFractionDigits: k, maximumFractionDigits: k });
const boy = (m) => (m < 1 ? `${bicim(m * 100, 1)} cm` : `${bicim(m, 2)} m`);

export function parselKur({ L, harita, css, el, $, bildir, dar, azHareket, panelAc, faylar, uyduMu, zemin }) {
  const katman = L.layerGroup().addTo(harita);
  harita.createPane('parsel').style.zIndex = 460;
  harita.createPane('parsel-yazi').style.zIndex = 470;
  let ist = null, yukleme = null, koseler = [], ad = 'Çizilen parsel', ciziliyor = false, sonuc = null, kat = 1, sekmeAcik = false;
  let oran = 1, kare = 0, adimlar = [], oynayan = null, istek = 0;
  const kayitlar = [];
  $('p-bitis').value = yil().toFixed(1);

  const hazirla = () => (yukleme ??= fetch('veri/gnss_kurt2023.csv').then((y) => { if (!y.ok) throw new Error(`HTTP ${y.status}`); return y.text(); })
    .then((t) => { ist = istasyonOku(t); }).catch((h) => { yukleme = null; throw h; }));

  function mesaj(m) { $('p-mesaj').textContent = m; }

  /* ---------- Çizim ---------- */
  function cizimModu(a) {
    ciziliyor = a;
    if (a) istek++; // süren hesabı geçersiz kıl
    harita.getContainer().classList.toggle('cizim', a);
    harita.doubleClickZoom[a ? 'disable' : 'enable']();
    if (a) harita.closePopup();
    $('p-ciz').textContent = a ? 'Çizimi bitir' : 'Haritada çiz';
    $('p-ciz').setAttribute('aria-pressed', String(a));
    $('p-bant').hidden = !a;
    seritGoster();
  }
  function bitir() {
    if (koseler.length < 3) { mesaj('En az 3 köşe gerekli. Haritaya tıklayarak köşe ekleyin.'); return; }
    cizimModu(false); hesapla();
  }
  $('p-ciz').addEventListener('click', () => {
    if (ciziliyor) return bitir();
    koseler = []; sonuc = null; dur(); ad = 'Çizilen parsel'; $('p-koord').value = 'goruntu';
    goster(); cizimModu(true); panelAc(false);
    mesaj(harita.getZoom() < 14 ? 'Önce yakınlaşın, sonra köşelere sırayla tıklayın.' : 'Köşelere sırayla tıklayın.');
  });
  $('p-bant-bitir').addEventListener('click', bitir);
  $('p-bant-geri').addEventListener('click', () => { koseler.pop(); taslak(); });
  $('p-bant-iptal').addEventListener('click', () => { koseler = []; cizimModu(false); goster(); mesaj(''); });
  harita.on('click', (e) => { if (ciziliyor) { koseler.push([e.latlng.lat, e.latlng.lng]); taslak(); } });
  function taslak() {
    katman.clearLayers();
    const o = { pane: 'parsel', interactive: false, color: css('--parsel-h'), weight: 2 };
    if (koseler.length > 1) katman.addLayer(L.polyline(koseler, { ...o, dashArray: '5 4' }));
    for (const k of koseler) katman.addLayer(L.circleMarker(k, { ...o, radius: 4, fillOpacity: 1 }));
    $('p-bant-sayi').textContent = `${koseler.length} köşe`;
  }

  /* ---------- Koordinat girişi ---------- */
  $('p-uygula').addEventListener('click', () => {
    const d = $('p-sistem').value, yeni = [];
    for (const [i, s] of $('p-metin').value.trim().split(/\n/).entries()) {
      // Ondalık virgül: ayırıcı boşluk, noktalı virgül veya sekmeyse virgül ondalıktır.
      const ham = s.trim();
      const p = (/[\s;]/.test(ham) && !/,\s/.test(ham) ? ham.replace(/,/g, '.').split(/[\s;]+/) : ham.split(/[,;\s]+/)).filter(Boolean).map(Number);
      if (p.length !== 2 || !p.every(Number.isFinite)) { mesaj(`${i + 1}. satır okunamadı: her satıra iki sayı yazın.`); return; }
      const k = d === 'cog' ? p : tmTers(p[0], p[1], Number(d));
      if (!(k[0] > 35 && k[0] < 43 && k[1] > 25 && k[1] < 46)) { mesaj(`${i + 1}. satır Türkiye dışında. Sıra ve dilim seçimini kontrol edin.`); return; }
      yeni.push(k);
    }
    if (yeni.length < 3) { mesaj('En az 3 köşe gerekli.'); return; }
    cizimModu(false); koseler = yeni; ad = 'Girilen parsel'; $('p-koord').value = 'baslangic'; hesapla(true);
  });
  for (const [isim, lat, lon] of ORNEKLER) {
    const b = el('button', { type: 'button', textContent: isim });
    b.addEventListener('click', () => {
      cizimModu(false);
      koseler = [[-25, -18], [27, -20], [24, 19], [-23, 21]].map(([e, n]) => otele(lat, lon, e, n));
      ad = `${isim}, kurgusal`; $('p-koord').value = 'goruntu'; hesapla(true);
    });
    $('p-ornekler').append(b);
  }

  /* ---------- Görüntü tarihi (Esri üst verisi) ---------- */
  const goruntuBellek = new Map();
  async function goruntuBul(lat, lon) {
    const anahtar = `${lat.toFixed(3)},${lon.toFixed(3)}`;
    if (goruntuBellek.has(anahtar)) return goruntuBellek.get(anahtar);
    const d = 0.002;
    const y = await fetch(`https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/identify?f=json&geometryType=esriGeometryPoint&sr=4326&geometry=${lon.toFixed(5)},${lat.toFixed(5)}&mapExtent=${lon - d},${lat - d},${lon + d},${lat + d}&imageDisplay=800,800,96&tolerance=0&layers=all:0&returnGeometry=false`, { signal: AbortSignal.timeout(7000) });
    if (!y.ok) throw new Error(`Esri HTTP ${y.status}`);
    const a = (await y.json()).results?.find((r) => r.layerId === 0)?.attributes, m = /^(\d{4})(\d{2})(\d{2})$/.exec(a?.['DATE (YYYYMMDD)'] ?? '');
    if (!m) return null;
    const bas = Date.UTC(+m[1], 0, 1), t = +m[1] + (Date.UTC(+m[1], m[2] - 1, +m[3]) - bas) / (Date.UTC(+m[1] + 1, 0, 1) - bas);
    const g = { t, tarih: `${m[3]}.${m[2]}.${m[1]}`, hata: Number(a['ACCURACY (M)']) || null };
    goruntuBellek.set(anahtar, g);
    return g;
  }

  /* ---------- Hesap ---------- */
  async function hesapla(yakinlas) {
    if (koseler.length < 3) return;
    const t0 = Number($('p-baslangic').value.replace(',', '.')), t1 = Number($('p-bitis').value.replace(',', '.'));
    if (!(t0 >= 1950 && t0 <= 2100 && t1 >= 1950 && t1 <= 2100) || t0 === t1) { mesaj('Epoklar 1950 ile 2100 arasında ve birbirinden farklı olmalı.'); return; }
    const no = ++istek;
    try { await hazirla(); } catch (h) { console.error(h); mesaj('GNSS hızları yüklenemedi. Yeniden deneyin.'); return; }
    if (no !== istek || koseler.length < 3) return;
    let g = null;
    if (uyduMu()) {
      try { g = await goruntuBul(...koseler[0]); } catch (h) { console.error(h); }
      if (no !== istek || koseler.length < 3) return;
    }
    // Uydu kapalıyken (veya tarih yoksa) zemin bitiş epoğunda kabul edilir.
    const tg = g?.t ?? t1, secim = $('p-koord').value;
    const tk = secim === 'baslangic' ? t0 : secim === 'bitis' ? t1 : tg;
    sonuc = parselKaydir(ist, koseler, t0, t1, $('p-itrf').checked, tk);
    if (!sonuc) { mesaj('Bu konum için hız hesaplanamadı.'); return; }
    Object.assign(sonuc, { ad, t0, t1, tg, goruntu: g, uydu: uyduMu(), itrf: $('p-itrf').checked });
    sonuc.fay = faylar() ? fayUzakligi(faylar(), ...sonuc.merkez) : null;
    mesaj('');
    dur();
    adimlar = yilaBol(t0, t1);
    oran = azHareket.matches ? 1 : 0;
    if (yakinlas) {
      harita.fitBounds(L.latLngBounds(sonuc.kose.map((k) => k.konum(tg))).pad(1.6), dar.matches
        ? { paddingTopLeft: [10, 10], paddingBottomRight: [10, 420], maxZoom: 18, animate: false }
        : { paddingTopLeft: [390, 10], paddingBottomRight: [20, 120], maxZoom: 18, animate: false });
    }
    oynayan = null; seritKur(); goster(); // önce çubuklar, sonra kare: sayıları aynı olmalı
    if (dar.matches) panelAc(false); // mobilde animasyon görünsün
    if (!azHareket.matches) oynat();
  }
  for (const id of ['p-baslangic', 'p-bitis', 'p-itrf', 'p-avrasya', 'p-koord']) $(id).addEventListener('change', () => hesapla());

  function uyarilar(s) {
    const u = [];
    const a = Math.min(s.t0, s.t1, s.tk), b = Math.max(s.t0, s.t1, s.tk);
    for (const [isim, t, lat, lon, r] of BUYUK) if (t > a && t < b && uzaklik(s.merkez[0], s.merkez[1], lat, lon) < r) u.push(`${isim} depremi bu aralıkta ve yakında. Ani kayması hesaba katılmadı, gerçek sonuç çok farklı olabilir.`);
    if (s.fay !== null && s.fay < 15) u.push(`En yakın fay ${bicim(s.fay, 1)} km uzakta. Fay çevresinde hız kısa mesafede değişebilir, belirsizlik yazılandan büyük olabilir.`);
    if (s.uydu && !s.goruntu) u.push('Görüntünün çekim tarihi alınamadı, bitiş epoğu kabul edildi.');
    if (s.goruntu?.hata && s.tk === s.tg && s.goruntu.hata > s.kayma) u.push(`Görüntünün konum hatası yaklaşık ${bicim(s.goruntu.hata, 1)} m, kaymadan büyük. Kayma miktarı bundan etkilenmez, ama uydudan çizilen köşe koordinatları yaklaşıktır.`);
    if (s.h.disDeger) u.push('İstasyonlar parselin tek yanında kalıyor (dış değerleme).');
    if (s.h.enYakin > 40) u.push(`En yakın istasyon ${Math.round(s.h.enYakin)} km uzakta.`);
    return u;
  }

  /* ---------- Gösterim ---------- */
  function goster() {
    katman.clearLayers(); oynayan = null;
    $('p-sonuc').hidden = !sonuc;
    seritGoster();
    if (!sonuc) return zeminSifirla();
    const s = sonuc;
    const kosegen = Math.max(1, L.latLngBounds(koseler).getSouthWest().distanceTo(L.latLngBounds(koseler).getNorthEast()));
    // Kayma, parsel köşegeninin yaklaşık %90'ı (en çok 200 piksel) kadar görünecek yuvarlak bir abartı
    const mPiksel = (40075016.7 * Math.cos((s.merkez[0] * Math.PI) / 180)) / 2 ** (harita.getZoom() + 8);
    const ham = s.kayma ? Math.min(0.9 * kosegen, 200 * mPiksel) / s.kayma : 1, us = 10 ** Math.floor(Math.log10(Math.max(1, ham)));
    kat = Math.max(1, Math.round(ham / us) * us);
    const o = { pane: 'parsel', interactive: false };
    const eski = s.kose.map((k) => abart(k, s.t0));
    // Sabit koordinat ızgarası: zemin kayarken yerinde durur
    const adim = kosegen / 2;
    for (let i = -6; i <= 6; i++) for (const [p, q] of [[[-6, i], [6, i]], [[i, -6], [i, 6]]]) {
      katman.addLayer(L.polyline([p, q].map(([e, n]) => otele(s.merkez[0], s.merkez[1], e * adim, n * adim)), { ...o, color: css('--eski-h'), weight: 1, opacity: 0.28 }));
    }
    katman.addLayer(L.polygon(eski, { ...o, color: css('--eski-h'), weight: 2, dashArray: '6 4', fillOpacity: 0.06 }));
    oynayan = {
      izler: s.kose.map((k) => L.polyline([k.verilen, k.verilen], { ...o, color: css('--parsel-h'), weight: 1.5, opacity: 0.8 }).addTo(katman)),
      noktalar: adimlar.map((a) => L.circleMarker(yer(a.son), { ...o, radius: 2.5, stroke: false, fillColor: css('--parsel-h'), fillOpacity: 0 }).addTo(katman)),
      sinir: L.polygon(koseler, { ...o, color: css('--parsel-h'), weight: 3, fillOpacity: 0.18 }).addTo(katman),
      etiket: L.marker(s.merkez, { ...o, pane: 'parsel-yazi', keyboard: false, icon: L.divIcon({ className: 'yil-etiket', iconSize: null, html: '<span></span>' }) }).addTo(katman),
    };
    s.kose.forEach((k, i) => {
      katman.addLayer(L.marker(eski[i], { ...o, keyboard: false, icon: L.divIcon({ className: 'kose-no', iconSize: [20, 20], html: String(i + 1) }) }));
    });

    kareCiz();
    $('p-hata').textContent = `± ${boy(s.sKayma)} (1σ)`;
    $('p-yon').textContent = `${YONLER[Math.round(s.semt / 45) % 8]} yönünde${s.dt < 0 ? ' (geriye hesap)' : ''}`;
    $('p-abarti').textContent = kat > 1 ? `Haritadaki kayma ${kat.toLocaleString('tr-TR')} kat abartılı. ` : '';
    $('p-abarti').textContent += `Izgara ve kesikli çizgi sabit koordinatlardır (${yilYaz(s.t0)}). Parsel, evler ve yollar birlikte kayar; zemin ${yilYaz(Number(s.tg.toFixed(1)))} yılında gerçek yerindedir.`;
    $('p-bilgi').replaceChildren(...[
      ['Hız', `${bicim(s.hiz, 1)} mm/yıl`], ['Doğu / kuzey', `${bicim(s.ve, 1)} / ${bicim(s.vn, 1)} mm/yıl`],
      ['Süre', `${bicim(s.dt, 1)} yıl`], ['Alan', `${bicim(s.alan, 2)} m²`],
      ['Alan farkı', `${bicim(s.alanFark * 1e4, 2)} cm²`], ['Şekil bozulması', `${bicim(s.bozulma, 3)} mm`],
      ['İstasyon', `${s.h.sayi}, en yakını ${bicim(s.h.enYakin, 1)} km`], ['Ağırlığı azaltılan', `${s.h.azaltilan}`],
      ['Köşe koordinatlarının epoğu', s.tk.toFixed(1)], ...(s.goruntu ? [['Görüntü tarihi', s.goruntu.tarih], ['Görüntü konum hatası', s.goruntu.hata ? `±${bicim(s.goruntu.hata, 1)} m` : 'bilinmiyor']] : []),
      ['En yakın fay', s.fay === null ? 'bilinmiyor' : `${bicim(s.fay, 1)} km`],
    ].flatMap(([a, b]) => [el('dt', { textContent: a }), el('dd', { textContent: b })]));
    $('p-yillar').replaceChildren(...adimlar.map((a) => el('tr', {}, ...[`${yilYaz(a.bas)} → ${yilYaz(a.son)}`, `${bicim(s.kayma * a.pay * 1000, 1)} mm`, `${bicim(s.kayma * a.oran * 100, 1)} cm`].map((t) => el('td', { textContent: t })))));
    $('p-uyari').replaceChildren(...uyarilar(s).map((t) => el('li', { textContent: t })));
    $('p-tablo-bas').textContent = `Köşeler, GRS80 TM 3°, DOM ${s.dom} (m)`;
    $('p-tablo').replaceChildren(...s.kose.map((k, i) => el('tr', {}, ...[i + 1, k.tmEski[0].toFixed(3), k.tmEski[1].toFixed(3), k.tmYeni[0].toFixed(3), k.tmYeni[1].toFixed(3)].map((t) => el('td', { textContent: t })))));
  }

  /* ---------- Yıl yıl animasyon ---------- */
  const yilYaz = (t) => (Math.abs(t - Math.round(t)) < 1e-6 ? String(Math.round(t)) : t.toFixed(1));
  // Abartılı konum: zemin görüntüsünün epoğunda (tg) gerçek yerinde, öncesi ve sonrası kat kadar büyütülmüş
  function abart(k, t) {
    const [lat, lon] = k.konum(sonuc.tg), c = (kat * (t - sonuc.tg)) / sonuc.dt;
    return otele(lat, lon, k.de * c, k.dn * c);
  }
  function yer(t) {
    const p = sonuc.kose.map((k) => abart(k, t));
    return [0, 1].map((j) => p.reduce((a, x) => a + x[j], 0) / p.length);
  }
  // Zemini (evler, yollar) parselle aynı abartılı miktarda kaydır
  function zeminKaydir(t) {
    if (!document.body.classList.contains('parsel-acik')) return zeminSifirla();
    const a = harita.latLngToLayerPoint(yer(sonuc.tg)), b = harita.latLngToLayerPoint(yer(t));
    zemin(b.x - a.x, b.y - a.y, true);
  }
  function zeminSifirla() { zemin(0, 0, false); }
  harita.on('zoomend', () => kareCiz());
  function kareCiz() {
    if (!sonuc || !oynayan) return;
    const s = sonuc, t = s.t0 + (s.t1 - s.t0) * oran;
    const kose = s.kose.map((k) => abart(k, t));
    oynayan.sinir.setLatLngs(kose);
    oynayan.izler.forEach((z, i) => z.setLatLngs([abart(s.kose[i], s.t0), kose[i]]));
    oynayan.noktalar.forEach((p, i) => p.setStyle({ fillOpacity: adimlar[i].oran <= oran + 1e-9 ? 1 : 0 }));
    oynayan.etiket.setLatLng(yer(t));
    zeminKaydir(t);
    const yilMetni = oran >= 1 ? yilYaz(s.t1) : oran <= 0 ? yilYaz(s.t0) : String(Math.floor(t + 1e-9)), miktar = boy(s.kayma * oran);
    const e = oynayan.etiket.getElement()?.firstElementChild;
    if (e) e.textContent = `${yilMetni}: ${miktar}`;
    $('p-kayma').textContent = miktar;
    $('p-serit-yil').textContent = yilMetni;
    $('p-serit-miktar').textContent = miktar;
    $('p-kaydir').value = String(Math.round(oran * 1000));
    $('p-kaydir').setAttribute('aria-valuetext', `${yilMetni}, ${miktar}`);
    [...$('p-cubuklar').children].forEach((c, i) => {
      const a = adimlar[i], bas = a.oran - a.pay;
      c.firstElementChild.style.transform = `scaleY(${Math.max(0, Math.min(1, (oran - bas) / a.pay))})`;
    });
  }
  function seritGoster() { document.body.classList.toggle('parsel-acik', Boolean(sekmeAcik && sonuc && !ciziliyor)); if (!document.body.classList.contains('parsel-acik')) zeminSifirla(); }
  function seritKur() {
    const s = sonuc, seyrek = Math.ceil(adimlar.length / (dar.matches ? 5 : 12));
    $('p-cubuklar').replaceChildren(...adimlar.map((a, i) => {
      const c = el('div', { title: `${yilYaz(a.bas)} → ${yilYaz(a.son)}: +${bicim(s.kayma * a.pay * 1000, 1)} mm, toplam ${bicim(s.kayma * a.oran * 100, 1)} cm` }, el('i'));
      // Genişlik yılın payı, yükseklik o yılın sonundaki toplam kayma
      c.style.flexGrow = String(a.pay); c.style.setProperty('--boy', `${Math.max(4, a.oran * 100)}%`);
      if (i % seyrek === 0) c.append(el('small', { textContent: yilYaz(a.bas) }));
      return c;
    }));
    const go = (s.tg - s.t0) / s.dt;
    $('p-goruntu').hidden = !s.goruntu || go < 0 || go > 1;
    $('p-goruntu').style.left = `${go * 100}%`;
    $('p-goruntu').title = s.goruntu ? `Uydu görüntüsü: ${s.goruntu.tarih}` : '';
    $('p-serit-hiz').textContent = `Her yıl ${bicim(s.hiz, 1)} mm`;
    oynatSimge();
  }
  function oynatSimge() {
    $('p-oynat').innerHTML = kare ? '<svg viewBox="0 0 20 20" fill="currentColor"><path d="M5 4h3.500v12H5zM11.500 4H15v12h-3.500z"/></svg>' : '<svg viewBox="0 0 20 20" fill="currentColor"><path d="M6 3.500v13l11-6.500z"/></svg>';
    $('p-oynat').setAttribute('aria-label', kare ? 'Duraklat' : 'Kaymayı yıl yıl oynat');
  }
  function dur() { cancelAnimationFrame(kare); kare = 0; oynatSimge(); }
  function oynat() {
    if (!sonuc) return;
    cancelAnimationFrame(kare);
    if (oran >= 1) oran = 0;
    let once = performance.now();
    const ileri = (an) => {
      // Saniye / yıl; çok uzun aralıklarda toplam süre 90 saniyeyi geçmez
      const toplam = Math.min(90, Math.max(3, Math.abs(sonuc.dt) * Number($('p-tempo').value))) * 1000;
      oran = Math.min(1, oran + Math.min(100, Math.max(0, an - once)) / toplam);
      once = an;
      kareCiz();
      if (oran >= 1) return dur();
      kare = requestAnimationFrame(ileri);
    };
    kare = requestAnimationFrame(ileri);
    oynatSimge();
  }
  $('p-oynat').addEventListener('click', () => (kare ? dur() : oynat()));
  $('p-kaydir').addEventListener('input', (e) => { dur(); oran = Number(e.target.value) / 1000; kareCiz(); });

  /* ---------- Karşılaştırma ve CSV ---------- */
  $('p-ekle').addEventListener('click', () => {
    if (!sonuc) return;
    kayitlar.push(sonuc);
    $('p-karsi').hidden = false;
    $('p-karsi-govde').append(el('tr', {}, ...[sonuc.ad, `${sonuc.t0}→${sonuc.t1}`, sonuc.itrf ? 'ITRF' : 'Avrasya', boy(sonuc.kayma), `± ${boy(sonuc.sKayma)}`].map((t) => el('td', { textContent: t }))));
    bildir('Karşılaştırmaya eklendi.');
  });
  $('p-csv').addEventListener('click', () => {
    if (!sonuc) return;
    const q = (x) => `"${String(x).replace(/"/g, '""')}"`;
    const satir = ['parsel;kose;epok0;epok1;koordinat_epogu;referans;dom;Y0;X0;Y1;X1;enlem0;boylam0;dE_m;dN_m;ve_mm_yil;vn_mm_yil;sigma_e;sigma_n;en_yakin_fay_km'];
    for (const s of kayitlar.includes(sonuc) ? kayitlar : [...kayitlar, sonuc]) s.kose.forEach((k, i) => satir.push([q(s.ad), i + 1, s.t0, s.t1, s.tk.toFixed(3), s.itrf ? 'ITRF2014' : 'Avrasya', s.dom, ...k.tmEski.map((x) => x.toFixed(4)), ...k.tmYeni.map((x) => x.toFixed(4)), k.eski[0].toFixed(9), k.eski[1].toFixed(9), k.de.toFixed(5), k.dn.toFixed(5), s.ve.toFixed(3), s.vn.toFixed(3), s.h.se.toFixed(3), s.h.sn.toFixed(3), s.fay === null ? '' : s.fay.toFixed(2)].join(';')));
    const u = URL.createObjectURL(new Blob(['﻿' + satir.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    el('a', { href: u, download: 'parsel-kayma.csv' }).click();
    setTimeout(() => URL.revokeObjectURL(u), 5000);
  });

  return { zeminDegisti: () => { if (sonuc && !ciziliyor) hesapla(); }, temaDegisti: () => (ciziliyor ? taslak() : goster()), sekme: (acik) => { sekmeAcik = acik; if (!acik) dur(); seritGoster(); kareCiz(); if (acik) hazirla().catch(() => {}); else if (ciziliyor) { koseler = []; cizimModu(false); goster(); } } };
}
