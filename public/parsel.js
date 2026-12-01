// "Parselim ne kadar kaydı?" sekmesi
import { istasyonOku, parselKaydir, fayUzakligi, tmTers, otele } from './kayma.js';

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

export function parselKur({ L, harita, css, el, $, bildir, dar, panelAc, faylar }) {
  const katman = L.layerGroup().addTo(harita);
  harita.createPane('parsel').style.zIndex = 460;
  let ist = null, yukleme = null, koseler = [], ad = 'Çizilen parsel', ciziliyor = false, sonuc = null, kat = 1;
  const kayitlar = [];
  $('p-bitis').value = yil().toFixed(1);

  const hazirla = () => (yukleme ??= fetch('veri/gnss_kurt2023.csv').then((y) => { if (!y.ok) throw new Error(`HTTP ${y.status}`); return y.text(); })
    .then((t) => { ist = istasyonOku(t); }).catch((h) => { yukleme = null; throw h; }));

  function mesaj(m) { $('p-mesaj').textContent = m; }

  /* ---------- Çizim ---------- */
  function cizimModu(a) {
    ciziliyor = a;
    harita.getContainer().classList.toggle('cizim', a);
    harita.doubleClickZoom[a ? 'disable' : 'enable']();
    if (a) harita.closePopup();
    $('p-ciz').textContent = a ? 'Çizimi bitir' : 'Haritada çiz';
    $('p-ciz').setAttribute('aria-pressed', String(a));
    $('p-bant').hidden = !a;
  }
  function bitir() {
    if (koseler.length < 3) { mesaj('En az 3 köşe gerekli. Haritaya tıklayarak köşe ekleyin.'); return; }
    cizimModu(false); panelAc(true); hesapla();
  }
  $('p-ciz').addEventListener('click', () => {
    if (ciziliyor) return bitir();
    koseler = []; sonuc = null; ad = 'Çizilen parsel';
    goster(); cizimModu(true); panelAc(false);
    mesaj(harita.getZoom() < 14 ? 'Önce yakınlaşın, sonra köşelere sırayla tıklayın.' : 'Köşelere sırayla tıklayın.');
  });
  $('p-bant-bitir').addEventListener('click', bitir);
  $('p-bant-geri').addEventListener('click', () => { koseler.pop(); taslak(); });
  $('p-bant-iptal').addEventListener('click', () => { koseler = []; cizimModu(false); goster(); mesaj(''); });
  harita.on('click', (e) => { if (ciziliyor) { koseler.push([e.latlng.lat, e.latlng.lng]); taslak(); } });
  function taslak() {
    katman.clearLayers();
    const o = { pane: 'parsel', interactive: false, color: css('--parsel'), weight: 2 };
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
    cizimModu(false); koseler = yeni; ad = 'Girilen parsel'; hesapla(true);
  });
  for (const [isim, lat, lon] of ORNEKLER) {
    const b = el('button', { type: 'button', textContent: isim });
    b.addEventListener('click', () => {
      cizimModu(false);
      koseler = [[-25, -18], [27, -20], [24, 19], [-23, 21]].map(([e, n]) => otele(lat, lon, e, n));
      ad = `${isim}, kurgusal`; hesapla(true);
    });
    $('p-ornekler').append(b);
  }

  /* ---------- Hesap ---------- */
  async function hesapla(yakinlas) {
    if (koseler.length < 3) return;
    const t0 = Number($('p-baslangic').value.replace(',', '.')), t1 = Number($('p-bitis').value.replace(',', '.'));
    if (!(t0 >= 1950 && t0 <= 2100 && t1 >= 1950 && t1 <= 2100) || t0 === t1) { mesaj('Epoklar 1950 ile 2100 arasında ve birbirinden farklı olmalı.'); return; }
    try { await hazirla(); } catch (h) { console.error(h); mesaj('GNSS hızları yüklenemedi. Yeniden deneyin.'); return; }
    sonuc = parselKaydir(ist, koseler, t0, t1, $('p-itrf').checked);
    if (!sonuc) { mesaj('Bu konum için hız hesaplanamadı.'); return; }
    Object.assign(sonuc, { ad, t0, t1, itrf: $('p-itrf').checked });
    sonuc.fay = faylar() ? fayUzakligi(faylar(), ...sonuc.merkez) : null;
    mesaj(''); goster();
    if (yakinlas) {
      harita.fitBounds(L.latLngBounds(koseler).pad(1.4), dar.matches
        ? { paddingTopLeft: [10, 10], paddingBottomRight: [10, 270], maxZoom: 18, animate: false }
        : { paddingTopLeft: [390, 10], paddingBottomRight: [20, 120], maxZoom: 18, animate: false });
    }
  }
  for (const id of ['p-baslangic', 'p-bitis', 'p-itrf', 'p-avrasya']) $(id).addEventListener('change', () => hesapla());

  function uyarilar(s) {
    const u = [];
    const [a, b] = [Math.min(s.t0, s.t1), Math.max(s.t0, s.t1)];
    for (const [isim, t, lat, lon, r] of BUYUK) if (t > a && t < b && uzaklik(s.merkez[0], s.merkez[1], lat, lon) < r) u.push(`${isim} depremi bu aralıkta ve yakında. Ani kayması hesaba katılmadı, gerçek sonuç çok farklı olabilir.`);
    if (s.fay !== null && s.fay < 15) u.push(`En yakın fay ${bicim(s.fay, 1)} km uzakta. Fay çevresinde hız kısa mesafede değişebilir, belirsizlik yazılandan büyük olabilir.`);
    if (s.h.disDeger) u.push('İstasyonlar parselin tek yanında kalıyor (dış değerleme).');
    if (s.h.enYakin > 40) u.push(`En yakın istasyon ${Math.round(s.h.enYakin)} km uzakta.`);
    return u;
  }

  /* ---------- Gösterim ---------- */
  function goster() {
    katman.clearLayers();
    $('p-sonuc').hidden = !sonuc;
    if (!sonuc) return;
    const s = sonuc;
    const kosegen = Math.max(1, L.latLngBounds(koseler).getSouthWest().distanceTo(L.latLngBounds(koseler).getNorthEast()));
    // Kayma, parsel köşegeninin en az %60'ı kadar görünecek yuvarlak bir abartı
    const ham = s.kayma ? (0.6 * kosegen) / s.kayma : 1, us = 10 ** Math.floor(Math.log10(Math.max(1, ham)));
    kat = Math.max(1, Math.round(ham / us) * us);
    const abartili = s.kose.map((k) => otele(k.eski[0], k.eski[1], k.de * kat, k.dn * kat));
    const o = { pane: 'parsel', interactive: false };
    katman.addLayer(L.polygon(koseler, { ...o, color: css('--yazi'), weight: 2, dashArray: '6 4', fillOpacity: 0.06 }));
    katman.addLayer(L.polygon(abartili, { ...o, color: css('--parsel'), weight: 3, fillOpacity: 0.18 }));
    s.kose.forEach((k, i) => {
      katman.addLayer(L.polyline([k.eski, abartili[i]], { ...o, color: css('--parsel'), weight: 1.5, opacity: 0.8 }));
      katman.addLayer(L.marker(k.eski, { ...o, keyboard: false, icon: L.divIcon({ className: 'kose-no', iconSize: [20, 20], html: String(i + 1) }) }));
    });

    $('p-kayma').textContent = boy(s.kayma);
    $('p-hata').textContent = `± ${boy(s.sKayma)} (1σ)`;
    $('p-yon').textContent = `${YONLER[Math.round(s.semt / 45) % 8]} yönünde${s.dt < 0 ? ' (geriye hesap)' : ''}`;
    $('p-abarti').textContent = kat > 1 ? `Haritadaki kayma ${kat.toLocaleString('tr-TR')} kat abartılı. Kesikli çizgi eski, dolu çizgi yeni sınır.` : 'Kesikli çizgi eski, dolu çizgi yeni sınır.';
    $('p-bilgi').replaceChildren(...[
      ['Hız', `${bicim(s.hiz, 1)} mm/yıl`], ['Doğu / kuzey', `${bicim(s.ve, 1)} / ${bicim(s.vn, 1)} mm/yıl`],
      ['Süre', `${bicim(s.dt, 1)} yıl`], ['Alan', `${bicim(s.alan, 2)} m²`],
      ['Alan farkı', `${bicim(s.alanFark * 1e4, 2)} cm²`], ['Şekil bozulması', `${bicim(s.bozulma, 3)} mm`],
      ['İstasyon', `${s.h.sayi}, en yakını ${bicim(s.h.enYakin, 1)} km`], ['Ağırlığı azaltılan', `${s.h.azaltilan}`],
      ['En yakın fay', s.fay === null ? 'bilinmiyor' : `${bicim(s.fay, 1)} km`],
    ].flatMap(([a, b]) => [el('dt', { textContent: a }), el('dd', { textContent: b })]));
    $('p-uyari').replaceChildren(...uyarilar(s).map((t) => el('li', { textContent: t })));
    $('p-tablo-bas').textContent = `Köşeler, GRS80 TM 3°, DOM ${s.dom} (m)`;
    $('p-tablo').replaceChildren(...s.kose.map((k, i) => el('tr', {}, ...[i + 1, k.tmEski[0].toFixed(3), k.tmEski[1].toFixed(3), k.tmYeni[0].toFixed(3), k.tmYeni[1].toFixed(3)].map((t) => el('td', { textContent: t })))));
  }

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
    const satir = ['parsel;kose;epok0;epok1;referans;dom;Y0;X0;Y1;X1;enlem0;boylam0;dE_m;dN_m;ve_mm_yil;vn_mm_yil;sigma_e;sigma_n;en_yakin_fay_km'];
    for (const s of kayitlar.includes(sonuc) ? kayitlar : [...kayitlar, sonuc]) s.kose.forEach((k, i) => satir.push([q(s.ad), i + 1, s.t0, s.t1, s.itrf ? 'ITRF2014' : 'Avrasya', s.dom, ...k.tmEski.map((x) => x.toFixed(4)), ...k.tmYeni.map((x) => x.toFixed(4)), k.eski[0].toFixed(9), k.eski[1].toFixed(9), k.de.toFixed(5), k.dn.toFixed(5), s.ve.toFixed(3), s.vn.toFixed(3), s.h.se.toFixed(3), s.h.sn.toFixed(3), s.fay === null ? '' : s.fay.toFixed(2)].join(';')));
    const u = URL.createObjectURL(new Blob(['﻿' + satir.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    el('a', { href: u, download: 'parsel-kayma.csv' }).click();
    setTimeout(() => URL.revokeObjectURL(u), 5000);
  });

  return { temaDegisti: () => (ciziliyor ? taslak() : goster()), sekme: (acik) => { if (acik) hazirla().catch(() => {}); else if (ciziliyor) { koseler = []; cizimModu(false); goster(); } } };
}
