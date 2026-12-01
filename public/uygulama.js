import { cozumle } from './kandilli.js';
import { havaKur } from './hava.js';
import { parselKur } from './parsel.js';
import { dogrulaKur } from './dogrula.js';

const $ = (id) => document.getElementById(id);
const SAAT = 3600e3;
const SINIFLAR = [
  { ad: '2 altı', alt: -Infinity, ust: 2 },
  { ad: '2–3', alt: 2, ust: 3 },
  { ad: '3–4', alt: 3, ust: 4 },
  { ad: '4–5', alt: 4, ust: 5 },
  { ad: '5+', alt: 5, ust: Infinity },
];
const sinif = (m) => SINIFLAR.findIndex((s) => m >= s.alt && m < s.ust);
const yaricap = (m) => Math.min(34, 2.5 + 1.5 * Math.max(m, 0.5) ** 1.35) * (dar.matches ? 0.75 : 1);
const renk = (m) => `var(--m${sinif(m)})`;
const css = (ad) => getComputedStyle(document.documentElement).getPropertyValue(ad).trim();
const dar = matchMedia('(max-width: 760px)');
const azHareket = matchMedia('(prefers-reduced-motion: reduce)');
const sayiYaz = (n) => n.toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const tarihBicim = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const kisaBicim = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function once(t) {
  const dk = Math.max(0, Math.floor((Date.now() - t) / 60000));
  if (dk < 1) return 'az önce';
  if (dk < 60) return `${dk} dk önce`;
  if (dk < 1440) return `${Math.floor(dk / 60)} sa önce`;
  return `${Math.floor(dk / 1440)} gün önce`;
}
function el(etiket, ozellik = {}, ...cocuklar) {
  const e = Object.assign(document.createElement(etiket), ozellik);
  e.append(...cocuklar);
  return e;
}

const durum = { hepsi: [], saat: 24, kapali: new Set(), sira: 'zaman', oynatT: null, secili: null, sonAlma: 0, hata: false };

/* ---------- Tema ---------- */
let tema = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
try { tema = localStorage.getItem('tema') || tema; } catch {}
document.documentElement.dataset.theme = tema;

/* ---------- Harita ---------- */
const harita = L.map('harita', { zoomControl: false, minZoom: 4, maxZoom: 19, zoomSnap: 0.25, maxBounds: [[2, 4], [58, 68]] });
harita.on('zoomend', () => harita.getContainer().classList.toggle('uzak', harita.getZoom() < 5.4));
L.control.zoom({ position: 'topright', zoomInTitle: 'Yakınlaştır', zoomOutTitle: 'Uzaklaştır' }).addTo(harita);
const sinir = [[35.7, 25.7], [42.2, 44.9]];
function turkiyeyeSig(canli = false) {
  harita.fitBounds(sinir, dar.matches
    ? { paddingTopLeft: [8, 20], paddingBottomRight: [8, 280], animate: canli }
    : { paddingTopLeft: [390, 20], paddingBottomRight: [20, 120], animate: canli });
}
turkiyeyeSig();
for (const [ad, z] of [['faylar', 350], ['etiketler', 420], ['depremler', 450]]) harita.createPane(ad).style.zIndex = z;
harita.getPane('etiketler').style.pointerEvents = 'none';

// Karolar temaya göre stil.css içinde renklendirilir.
const sokak = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> katkıcıları' });
/* Uydu: kendi bölmesinde, tema filtresinden etkilenmez. 18 üstünde kırsalda karo yok, büyütülür. */
harita.createPane('uydu').style.zIndex = 205;
const esri = (ad, ek) => L.tileLayer(`https://server.arcgisonline.com/ArcGIS/rest/services/${ad}/MapServer/tile/{z}/{y}/{x}`, { pane: 'uydu', maxZoom: 19, maxNativeZoom: 18, ...ek });
const uyduKatman = L.layerGroup([
  esri('World_Imagery', { zIndex: 1, attribution: 'Powered by <a href="https://www.esri.com">Esri</a> | Esri, Vantor, Earthstar Geographics' }),
  esri('Reference/World_Transportation', { zIndex: 2, opacity: 0.85 }),
  esri('Reference/World_Boundaries_and_Places', { zIndex: 3 }),
]);
let uyduAcik = false;
try { uyduAcik = localStorage.getItem('uydu') === '1'; } catch {}
function zeminSec() {
  document.documentElement.classList.toggle('uydu', uyduAcik);
  $('uydu').setAttribute('aria-pressed', String(uyduAcik));
  (uyduAcik ? sokak : uyduKatman).remove();
  (uyduAcik ? uyduKatman : sokak).addTo(harita);
}
/* Parsel animasyonunda zemin kayar; kenarda boşluk kalmasın diye o sırada çevreden fazladan karo yüklenir. */
let zeminPay = 0;
const zeminKatmanlari = [sokak, ...uyduKatman.getLayers()];
for (const k of zeminKatmanlari) {
  const asil = k._getTiledPixelBounds;
  k._getTiledPixelBounds = function (m) { const b = asil.call(this, m); return zeminPay ? L.bounds(b.min.subtract([zeminPay, zeminPay]), b.max.add([zeminPay, zeminPay])) : b; };
}
function zemin(x, y, acik) {
  for (const ad of ['tilePane', 'uydu']) harita.getPane(ad).style.transform = x || y ? `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)` : '';
  const pay = acik ? 256 : 0;
  if (pay === zeminPay) return;
  zeminPay = pay;
  for (const k of zeminKatmanlari) if (harita.hasLayer(k)) k._update();
}
zeminSec();

/* ---------- Faylar ---------- */
const HAREKET = { Dextral: 'Sağ yanal atımlı', Sinistral: 'Sol yanal atımlı', Normal: 'Normal', Reverse: 'Ters', 'Dextral-Normal': 'Sağ yanal, normal bileşenli', 'Sinistral-Normal': 'Sol yanal, normal bileşenli', 'Dextral-Reverse': 'Sağ yanal, ters bileşenli', 'Sinistral-Reverse': 'Sol yanal, ters bileşenli', Subduction_Thrust: 'Dalma-batma bindirmesi' };
const fayGrubu = L.layerGroup().addTo(harita);
let fayKatmani;
const fayStili = (f) => ({ color: css('--fay-h'), opacity: 0.8, weight: /^(Dextral|Sinistral)$/.test(f.properties.t) ? 2 : 1.2 });
async function faylariYukle() {
  try {
    const y = await fetch('veri/faylar.geojson');
    if (!y.ok) throw new Error(`HTTP ${y.status}`);
    fayKatmani = L.geoJSON(await y.json(), {
      pane: 'faylar', renderer: L.canvas({ pane: 'faylar', tolerance: 6 }), style: fayStili,
      onEachFeature: (f, k) => k.bindPopup(() => el('div', { className: 'kart' },
        el('b', { textContent: 'Aktif fay', style: 'margin-top:0' }),
        el('dl', {}, el('dt', { textContent: 'Hareket' }), el('dd', { textContent: HAREKET[f.properties.t] ?? 'Bilinmiyor' }),
          el('dt', { textContent: 'Katalog' }), el('dd', { textContent: f.properties.k })))),
    });
    fayGrubu.addLayer(fayKatmani);
  } catch (h) { console.error(h); bildir('Fay hatları yüklenemedi. Sayfayı yenileyerek tekrar deneyin.'); }
}
for (const [ad, enlem, boylam, aci] of [['Kuzey Anadolu Fayı', 41.28, 34.6, -5], ['Doğu Anadolu Fayı', 38.02, 38.2, -33], ['Ege Graben Sistemi', 38.1, 28.2, 0], ['Bitlis–Zagros Kuşağı', 38.05, 42.1, 6], ['Kıbrıs Yayı', 34.9, 31.6, 0]]) {
  const i = el('span', { textContent: ad }); i.style.setProperty('--aci', `${aci}deg`);
  fayGrubu.addLayer(L.marker([enlem, boylam], { pane: 'etiketler', interactive: false, keyboard: false, icon: L.divIcon({ className: 'fay-adi', html: i, iconSize: null }) }));
}
$('fay-ac').addEventListener('change', (e) => (e.target.checked ? fayGrubu.addTo(harita) : fayGrubu.remove()));

/* ---------- Depremler ---------- */
const cizici = L.svg({ pane: 'depremler', padding: 0.3 });
const isaretler = new Map();
const nabizlar = L.layerGroup().addTo(harita);

function kart(d) {
  const k = el('div', { className: 'kart' },
    el('strong', { textContent: sayiYaz(d.buyukluk) }), el('em', { textContent: d.tip }),
    el('b', { textContent: d.yer }),
    el('dl', {},
      ...[['Bölge', d.bolge || '—'], ['Zaman', tarihBicim.format(d.zaman)], ['Derinlik', `${sayiYaz(d.derinlik)} km`],
        ['Konum', `${d.enlem.toFixed(4)}, ${d.boylam.toFixed(4)}`], ['Çözüm', d.revize ? 'Revize' : 'İlksel']]
        .flatMap(([a, b]) => [el('dt', { textContent: a }), el('dd', { textContent: b })])));
  k.style.setProperty('--renk', renk(d.buyukluk));
  return k;
}
function isaret(d) {
  let i = isaretler.get(d.id);
  if (!i) {
    i = L.circleMarker([d.enlem, d.boylam], { pane: 'depremler', renderer: cizici, radius: yaricap(d.buyukluk), weight: 1, fillOpacity: 0.82 });
    i.bindPopup(() => kart(i.deprem), { autoPanPaddingTopLeft: dar.matches ? [10, 10] : [390, 10], autoPanPaddingBottomRight: dar.matches ? [10, 270] : [60, 120] });
    i.on('popupopen', () => sec(d.id)).on('popupclose', () => sec(null));
    isaretler.set(d.id, i);
  }
  i.deprem = d;
  const yeni = { radius: yaricap(d.buyukluk), color: css('--halka-h'), fillColor: css(`--m${sinif(d.buyukluk)}`) };
  if (i.options.radius !== yeni.radius || i.options.color !== yeni.color || i.options.fillColor !== yeni.fillColor) i.setStyle(yeni);
  return i;
}
function sec(id) {
  durum.secili = id;
  for (const li of $('liste').children) li.classList.toggle('secili', li.dataset.id === id);
}
function git(d) {
  durum.oynatT = null; oynatDur();
  // Filtre depremi gizliyorsa görünür hale getir.
  if (d.zaman < baslangic()) durum.saat = 0;
  durum.kapali.delete(sinif(d.buyukluk));
  ciz();
  gitNokta(d.enlem, d.boylam, 8);
  isaret(d).openPopup();
}
function gitNokta(enlem, boylam, enAzZoom) {
  if (dar.matches) panelAc(false);
  const z = Math.max(harita.getZoom(), enAzZoom);
  const kayma = dar.matches ? [0, 100] : [-186, 40];
  const hedef = harita.unproject(harita.project([enlem, boylam], z).add(kayma), z);
  harita.setView(hedef, z, { animate: !azHareket.matches });
}

const sonZaman = () => Date.now();
const enEski = () => durum.hepsi.at(-1)?.zaman ?? Date.now() - 24 * SAAT;
const baslangic = () => (durum.saat ? Math.max(sonZaman() - durum.saat * SAAT, durum.saat > 24 ? enEski() : -Infinity) : enEski());
const aralikta = () => { const b = baslangic(); return durum.hepsi.filter((d) => d.zaman >= b); };

function haritaCiz(liste) {
  const t = durum.oynatT;
  const gorunur = t === null ? liste : liste.filter((d) => d.zaman <= t);
  const kimlikler = new Set(gorunur.map((d) => d.id));
  for (const [id, i] of isaretler) if (!kimlikler.has(id) && harita.hasLayer(i)) i.remove();
  // Küçükler üstte kalsın diye büyükten küçüğe eklenir.
  for (const d of [...gorunur].sort((a, b) => b.buyukluk - a.buyukluk)) {
    const i = isaret(d);
    if (!harita.hasLayer(i)) i.addTo(harita);
  }
  nabizlar.clearLayers();
  const simdi = t ?? Date.now();
  const pencere = t === null ? SAAT : (Date.now() - baslangic()) / 40;
  for (const d of gorunur.filter((d) => simdi - d.zaman < pencere || (t === null && d === durum.hepsi[0]))) {
    const cap = yaricap(d.buyukluk) * 2 + 40;
    const m = L.marker([d.enlem, d.boylam], { pane: 'depremler', interactive: false, keyboard: false, icon: L.divIcon({ className: 'nabiz', iconSize: [cap, cap] }) });
    nabizlar.addLayer(m);
    m.getElement()?.style.setProperty('--renk', renk(d.buyukluk));
  }
}

/* ---------- Panel ---------- */
SINIFLAR.forEach((s, n) => {
  const b = el('button', { type: 'button' }, el('i'), el('b', { textContent: s.ad }), el('small', { textContent: '0' }));
  b.style.setProperty('--renk', `var(--m${n})`);
  b.style.setProperty('--cap', `${[7, 10, 14, 19, 24][n]}px`);
  b.setAttribute('aria-pressed', 'true');
  b.addEventListener('click', () => { durum.kapali.has(n) ? durum.kapali.delete(n) : durum.kapali.add(n); ciz(); });
  $('gosterge').append(b);
});

function listeCiz(liste) {
  $('sayac').textContent = `${liste.length} deprem`;
  const sirali = durum.sira === 'zaman' ? liste : [...liste].sort((a, b) => b.buyukluk - a.buyukluk || b.zaman - a.zaman);
  if (!sirali.length) {
    $('liste').replaceChildren(el('li', { className: 'bos', textContent: durum.hepsi.length ? 'Bu filtrelerle deprem yok. Daha geniş bir zaman aralığı seçin.' : durum.hata ? 'Veri alınamadı. Yenile ile tekrar deneyin.' : 'Yükleniyor' }));
    return;
  }
  $('liste').replaceChildren(...sirali.map((d) => {
    const b = el('button', { type: 'button', title: tarihBicim.format(d.zaman) },
      el('strong', { textContent: sayiYaz(d.buyukluk) }),
      el('span', {}, el('b', { textContent: d.yer }), el('small', { textContent: [d.bolge, once(d.zaman), `${sayiYaz(d.derinlik)} km`].filter(Boolean).join(' · ') })));
    b.style.setProperty('--renk', renk(d.buyukluk));
    b.addEventListener('click', () => git(d));
    const li = el('li', {}, b);
    li.dataset.id = d.id;
    li.classList.toggle('secili', d.id === durum.secili);
    return li;
  }));
}

function enBuyukCiz() {
  const d = durum.hepsi.filter((x) => Date.now() - x.zaman <= 24 * SAAT).sort((a, b) => b.buyukluk - a.buyukluk)[0];
  $('en-buyuk').hidden = !d;
  if (!d) return;
  $('en-buyuk').style.setProperty('--renk', renk(d.buyukluk));
  $('eb-m').textContent = sayiYaz(d.buyukluk);
  $('eb-yer').textContent = d.yer;
  $('eb-zaman').textContent = [d.bolge, once(d.zaman)].filter(Boolean).join(' · ');
  $('en-buyuk').onclick = () => git(d);
}

function durumCiz() {
  const p = $('durum');
  p.className = durum.hata ? 'hata' : durum.hepsi.length ? '' : 'bekle';
  const s = durum.sonAlma ? new Date(durum.sonAlma).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) : '';
  p.querySelector('span').textContent = durum.hata
    ? (s ? `Kandilli'ye ulaşılamadı, ${s} verisi gösteriliyor` : "Kandilli'ye ulaşılamadı")
    : s ? `Canlı, ${s} güncellendi` : 'Veriler alınıyor';
}

/* ---------- Zaman şeridi ---------- */
function seritCiz(liste) {
  const b = baslangic(), s = sonZaman(), NS = 'http://www.w3.org/2000/svg';
  const svg = $('serit-svg');
  svg.setAttribute('viewBox', '0 0 1000 54');
  const cizgi = (x1, y1, x2, y2) => { const l = document.createElementNS(NS, 'line'); for (const [k, v] of Object.entries({ x1, y1, x2, y2 })) l.setAttribute(k, v); return l; };
  const taban = cizgi(0, 53, 1000, 53); taban.setAttribute('class', 'taban');
  svg.replaceChildren(taban, ...[...liste].sort((a, c) => a.buyukluk - c.buyukluk).map((d) => {
    const x = ((d.zaman - b) / (s - b)) * 1000;
    const l = cizgi(x, 53, x, 53 - Math.min(52, 3 + d.buyukluk * 8));
    l.style.stroke = renk(d.buyukluk);
    return l;
  }));
  imlecCiz();
}
function imlecCiz() {
  const t = durum.oynatT;
  $('imlec').hidden = t === null;
  $('serit-zaman').textContent = t === null ? 'Şimdi' : kisaBicim.format(t);
  if (t !== null) $('imlec').style.left = `${Math.min(100, Math.max(0, ((t - baslangic()) / (sonZaman() - baslangic())) * 100))}%`;
}
let kare = 0;
function oynatSimge() {
  $('oynat').innerHTML = kare ? '<svg viewBox="0 0 20 20" fill="currentColor"><path d="M5 4h3.5v12H5zM11.5 4H15v12h-3.5z"/></svg>' : '<svg viewBox="0 0 20 20" fill="currentColor"><path d="M6 3.5v13l11-6.500z"/></svg>';
  $('oynat').setAttribute('aria-label', kare ? 'Duraklat' : 'Depremleri sırayla oynat');
}
function oynatDur() { cancelAnimationFrame(kare); kare = 0; oynatSimge(); }
let sonCizim = 0;
function zamanaGit(t) {
  durum.oynatT = t;
  imlecCiz();
  if (performance.now() - sonCizim > 120) { sonCizim = performance.now(); haritaCiz(suzulmus()); }
}
$('oynat').addEventListener('click', () => {
  if (kare) return oynatDur();
  const b = baslangic(), sure = sonZaman() - b;
  let bas = durum.oynatT ?? b, t0 = performance.now();
  const adim = (an) => {
    const t = bas + ((an - t0) / 20000) * sure;
    if (t >= sonZaman()) { durum.oynatT = null; oynatDur(); ciz(); return; }
    zamanaGit(t);
    kare = requestAnimationFrame(adim);
  };
  kare = requestAnimationFrame(adim);
  oynatSimge();
});
const alan = $('serit-alan');
function suruk(e) {
  const r = alan.getBoundingClientRect(), o = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
  if (o > 0.995) { durum.oynatT = null; ciz(); } else zamanaGit(baslangic() + o * (sonZaman() - baslangic()));
}
alan.addEventListener('pointerdown', (e) => { oynatDur(); alan.setPointerCapture(e.pointerId); suruk(e); });
alan.addEventListener('pointermove', (e) => alan.hasPointerCapture(e.pointerId) && suruk(e));
alan.addEventListener('pointerup', () => haritaCiz(suzulmus()));

/* ---------- Çizim ---------- */
const suzulmus = () => aralikta().filter((d) => !durum.kapali.has(sinif(d.buyukluk)));
function ciz() {
  const aralik = aralikta(), liste = suzulmus();
  [...$('gosterge').children].forEach((b, n) => {
    b.setAttribute('aria-pressed', String(!durum.kapali.has(n)));
    b.querySelector('small').textContent = aralik.filter((d) => sinif(d.buyukluk) === n).length;
  });
  for (const b of document.querySelectorAll('[data-saat]')) b.setAttribute('aria-pressed', String(Number(b.dataset.saat) === durum.saat));
  haritaCiz(liste); listeCiz(liste); enBuyukCiz(); durumCiz(); seritCiz(liste);
}

/* ---------- Veri ---------- */
let bildirimZ;
function bildir(metin, r) {
  const b = $('bildirim');
  b.textContent = metin;
  b.style.setProperty('--renk', r ?? 'var(--fay)');
  b.hidden = false;
  clearTimeout(bildirimZ);
  bildirimZ = setTimeout(() => (b.hidden = true), 7000);
}
let aliniyor = false;
async function al() {
  if (aliniyor) return;
  aliniyor = true;
  try {
    const y = await fetch('/api/depremler', { signal: AbortSignal.timeout(20000) });
    if (!y.ok) throw new Error(`HTTP ${y.status}`);
    const liste = cozumle(await y.text());
    if (!liste.length) throw new Error('Boş liste');
    const eski = new Set(durum.hepsi.map((d) => d.id)), enYeni = durum.hepsi[0]?.zaman ?? 0;
    const yeniler = eski.size ? liste.filter((d) => !eski.has(d.id) && d.zaman > enYeni) : [];
    Object.assign(durum, { hepsi: liste, hata: false, sonAlma: Date.now() });
    const simdiki = new Set(liste.map((d) => d.id));
    for (const [id, i] of isaretler) if (!simdiki.has(id)) { i.remove(); isaretler.delete(id); }
    if (yeniler.length) {
      const b = yeniler.reduce((a, c) => (c.buyukluk > a.buyukluk ? c : a));
      bildir(`Yeni deprem: ${sayiYaz(b.buyukluk)}, ${b.yer}${yeniler.length > 1 ? ` ve ${yeniler.length - 1} deprem daha` : ''}`, renk(b.buyukluk));
    }
  } catch (h) { console.error(h); durum.hata = true; }
  aliniyor = false;
  ciz();
}
setInterval(() => { if (!document.hidden && !kare) al(); }, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - durum.sonAlma > 60000) al(); });

/* ---------- Denetimler ---------- */
function panelAc(a) { $('panel').classList.toggle('acik', a); $('tutamak').setAttribute('aria-expanded', String(a)); if (!a) $('panel-ic').scrollTop = 0; }
$('tutamak').addEventListener('click', () => panelAc(!$('panel').classList.contains('acik')));
for (const b of document.querySelectorAll('[data-saat]')) b.addEventListener('click', () => { durum.saat = Number(b.dataset.saat); durum.oynatT = null; oynatDur(); ciz(); });
$('sirala').addEventListener('change', (e) => { durum.sira = e.target.value; listeCiz(suzulmus()); });
$('yenile').addEventListener('click', al);
$('tema').addEventListener('click', () => {
  tema = tema === 'light' ? 'dark' : 'light';
  document.documentElement.dataset.theme = tema;
  try { localStorage.setItem('tema', tema); } catch {}
  renkYenile();
});
function renkYenile() { fayKatmani?.setStyle(fayStili); ciz(); hava.temaDegisti(); parsel.temaDegisti(); dogrula.temaDegisti(); }
$('uydu').addEventListener('click', () => {
  uyduAcik = !uyduAcik;
  try { localStorage.setItem('uydu', uyduAcik ? '1' : '0'); } catch {}
  zeminSec(); renkYenile(); parsel.zeminDegisti();
});
dar.addEventListener('change', () => { panelAc(false); harita.invalidateSize(); turkiyeyeSig(); durum.oynatT = null; oynatDur(); ciz(); });

const sekmeler = [['s-deprem', 'p-deprem'], ['s-hava', 'p-hava'], ['s-parsel', 'p-parsel'], ['s-gnss', 'p-gnss']];
function sekmeSec(id) {
  for (const [s, p] of sekmeler) { $(s).setAttribute('aria-selected', String(s === id)); $(s).tabIndex = s === id ? 0 : -1; $(p).hidden = s !== id; }
  parsel.sekme(id === 's-parsel'); dogrula.sekme(id === 's-gnss');
}
for (const [n, [s]] of sekmeler.entries()) {
  $(s).addEventListener('click', () => sekmeSec(s));
  $(s).addEventListener('keydown', (e) => { if (/^Arrow(Left|Right)$/.test(e.key)) { const d = sekmeler[(n + (e.key === 'ArrowRight' ? 1 : sekmeler.length - 1)) % sekmeler.length][0]; sekmeSec(d); $(d).focus(); } });
}

oynatSimge(); ciz(); faylariYukle(); al();
const hava = havaKur({ L, harita, css, el, $, bildir, azHareket, dar, gitNokta });
const parsel = parselKur({ L, harita, css, el, $, bildir, dar, azHareket, panelAc, faylar: () => fayKatmani?.toGeoJSON().features, uyduMu: () => uyduAcik, zemin });
const dogrula = dogrulaKur({ L, harita, css, el, $, bildir, dar, gitNokta });
