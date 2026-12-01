// Parsel kayması: hız ara değerleme (ağırlıklı en küçük kareler), plaka hareketi ve TM dönüşümleri.
const D = Math.PI / 180;
const EA = 6378137, F = 1 / 298.257222101; // GRS80
const E2 = F * (2 - F);

export function istasyonOku(csv) {
  return csv.trim().split(/\r?\n/).map((s) => {
    const p = s.split(',');
    return { lon: +p[0], lat: +p[1], ve: +p[2], vn: +p[3], se: +p[4], sn: +p[5], ad: p[9].trim() };
  }).filter((s) => [s.lon, s.lat, s.ve, s.vn, s.se, s.sn].every(Number.isFinite));
}

/* ---------- Elipsoit ---------- */
export function yaricaplar(lat) {
  const w = Math.sqrt(1 - E2 * Math.sin(lat * D) ** 2);
  return { M: (EA * (1 - E2)) / w ** 3, N: EA / w };
}
// Küçük yer değiştirme (m) → enlem/boylam
export function otele(lat, lon, de, dn) {
  const { M, N } = yaricaplar(lat);
  return [lat + dn / M / D, lon + de / (N * Math.cos(lat * D)) / D];
}
function yerelKm(lat0, lon0, lat, lon) {
  const { M, N } = yaricaplar(lat0);
  return [((lon - lon0) * D * N * Math.cos(lat0 * D)) / 1000, ((lat - lat0) * D * M) / 1000];
}

/* ---------- Avrasya plakası, ITRF2014 (Altamimi ve ark., 2017) ---------- */
const OMEGA = [-0.085, -0.531, 0.770].map((m) => (m / 3600000) * D); // mas/yıl → rad/yıl
export function avrasyaHizi(lat, lon) { // mm/yıl
  const { N } = yaricaplar(lat), f = lat * D, l = lon * D;
  const X = [N * Math.cos(f) * Math.cos(l), N * Math.cos(f) * Math.sin(l), N * (1 - E2) * Math.sin(f)];
  const [a, b, c] = OMEGA;
  const v = [b * X[2] - c * X[1], c * X[0] - a * X[2], a * X[1] - b * X[0]];
  return {
    ve: 1000 * (-Math.sin(l) * v[0] + Math.cos(l) * v[1]),
    vn: 1000 * (-Math.sin(f) * Math.cos(l) * v[0] - Math.sin(f) * Math.sin(l) * v[1] + Math.cos(f) * v[2]),
  };
}

/* ---------- Hız ara değerleme ----------
   v(x,y) = a + b·x + c·y düzlemi, en yakın istasyonlara ağırlıklı EKK ile uydurulur.
   Huber ağırlıklarıyla uyuşumsuz istasyonların etkisi azaltılır. */
// k: 836 istasyonda birini dışarıda bırakma sınamasıyla ayarlandı (1σ içinde ~%71).
export const AYAR = { n: 12, taban: 0.4, enAzL: 30, k: 1.5 };
function ters3(m) {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = c * h - b * i, C = b * f - c * e, det = a * A + d * B + g * C;
  if (Math.abs(det) < 1e-12) return null;
  return [A, B, C, f * g - d * i, a * i - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d].map((x) => x / det);
}
function uydur(kom, v, s) {
  let h = kom.map(() => 1), sonuc = null;
  for (let t = 0; t < 4; t++) {
    const N = new Array(9).fill(0), n = [0, 0, 0];
    kom.forEach((k, i) => {
      const w = (k.w * h[i]) / (s(k.i) ** 2 + AYAR.taban ** 2), A = [1, k.x, k.y];
      for (let r = 0; r < 3; r++) { n[r] += w * A[r] * v(k.i); for (let c = 0; c < 3; c++) N[r * 3 + c] += w * A[r] * A[c]; }
    });
    const Q = ters3(N);
    if (!Q) return null;
    const x = [0, 1, 2].map((r) => Q[r * 3] * n[0] + Q[r * 3 + 1] * n[1] + Q[r * 3 + 2] * n[2]);
    const e = kom.map((k) => v(k.i) - (x[0] + x[1] * k.x + x[2] * k.y));
    const p = kom.map((k) => k.w / (s(k.i) ** 2 + AYAR.taban ** 2));
    // Etkin serbestlik: uzaklık ağırlıklarının toplamı − bilinmeyen sayısı
    const f = Math.max(1, kom.reduce((a, k, i) => a + k.w * h[i], 0) - 3);
    const s02 = e.reduce((a, r, i) => a + p[i] * h[i] * r * r, 0) / f;
    sonuc = { v: x[0], dx: x[1], dy: x[2], s: Math.sqrt(Math.max(1, s02) * Q[0] + AYAR.taban ** 2) };
    const s0 = Math.sqrt(Math.max(1, s02));
    h = e.map((r, i) => { const z = Math.abs(r) / (Math.hypot(s(kom[i].i), AYAR.taban) * s0); return z > 1.5 ? 1.5 / z : 1; });
  }
  sonuc.azaltilan = h.filter((x) => x < 0.6).length;
  return sonuc;
}
export function hizBul(ist, lat, lon, haric = -1) {
  const kom = ist.map((s, i) => { const [x, y] = yerelKm(lat, lon, s.lat, s.lon); return { i, x, y, d: Math.hypot(x, y) }; })
    .filter((k) => k.i !== haric).sort((a, b) => a.d - b.d).slice(0, AYAR.n);
  const L = Math.max(AYAR.enAzL, kom[Math.min(6, kom.length - 1)].d);
  for (const k of kom) k.w = Math.exp(-0.5 * (k.d / L) ** 2);
  const e = uydur(kom, (i) => ist[i].ve, (i) => ist[i].se), n = uydur(kom, (i) => ist[i].vn, (i) => ist[i].sn);
  if (!e || !n) return null;
  // Komşular tek yanda kalıyorsa sonuç dış değerlemedir.
  const aci = kom.slice(0, 8).map((k) => Math.atan2(k.y, k.x)).sort((a, b) => a - b);
  const bosluk = Math.max(...aci.map((a, i) => (i ? a - aci[i - 1] : a + 2 * Math.PI - aci.at(-1))));
  return {
    ve: e.v, vn: n.v, se: e.s * AYAR.k, sn: n.s * AYAR.k,
    grad: [e.dx, e.dy, n.dx, n.dy], // mm/yıl/km
    sayi: kom.length, enYakin: kom[0].d, enUzak: kom.at(-1).d, azaltilan: Math.max(e.azaltilan, n.azaltilan),
    disDeger: bosluk > Math.PI,
  };
}

/* ---------- Transversal Merkator, 3°, GRS80, k0 = 1 (Krüger serisi) ---------- */
const n = F / (2 - F), AA = (EA / (1 + n)) * (1 + n ** 2 / 4 + n ** 4 / 64);
const al = [n / 2 - (2 * n ** 2) / 3 + (5 * n ** 3) / 16, (13 * n ** 2) / 48 - (3 * n ** 3) / 5, (61 * n ** 3) / 240];
const be = [n / 2 - (2 * n ** 2) / 3 + (37 * n ** 3) / 96, n ** 2 / 48 + n ** 3 / 15, (17 * n ** 3) / 480];
const de = [2 * n - (2 * n ** 2) / 3 - 2 * n ** 3, (7 * n ** 2) / 3 - (8 * n ** 3) / 5, (56 * n ** 3) / 15];
export const dom = (lon) => Math.min(45, Math.max(27, Math.round(lon / 3) * 3));
export function tm(lat, lon, d0) { // → [Y sağa, X yukarı]
  const f = lat * D, l = (lon - d0) * D, q = (2 * Math.sqrt(n)) / (1 + n);
  const t = Math.sinh(Math.atanh(Math.sin(f)) - q * Math.atanh(q * Math.sin(f)));
  const xi = Math.atan2(t, Math.cos(l)), eta = Math.atanh(Math.sin(l) / Math.sqrt(1 + t * t));
  let X = xi, Y = eta;
  al.forEach((a, j) => { const k = 2 * (j + 1); X += a * Math.sin(k * xi) * Math.cosh(k * eta); Y += a * Math.cos(k * xi) * Math.sinh(k * eta); });
  return [500000 + AA * Y, AA * X];
}
export function tmTers(Y, X, d0) { // → [enlem, boylam]
  const xi = X / AA, eta = (Y - 500000) / AA;
  let a = xi, b = eta;
  be.forEach((c, j) => { const k = 2 * (j + 1); a -= c * Math.sin(k * xi) * Math.cosh(k * eta); b -= c * Math.cos(k * xi) * Math.sinh(k * eta); });
  const ki = Math.asin(Math.sin(a) / Math.cosh(b));
  let f = ki;
  de.forEach((c, j) => { f += c * Math.sin(2 * (j + 1) * ki); });
  return [f / D, d0 + Math.atan2(Math.sinh(b), Math.cos(a)) / D];
}
export function duzlemAlan(p) {
  let t = 0;
  const [y0, x0] = p[0]; // yuvarlama kaybını önlemek için yerel başlangıç
  p.forEach(([y, x], i) => { const [y2, x2] = p[(i + 1) % p.length]; t += (y - y0) * (x2 - x0) - (y2 - y0) * (x - x0); });
  return Math.abs(t) / 2;
}

/* ---------- Parsel ---------- */
// tk: verilen köşe koordinatlarının ait olduğu epok. t0 ve t1 konumları buradan ileri/geri hesaplanır.
export function parselKaydir(ist, koseler, t0, t1, itrf, tk = t0) {
  const lat0 = koseler.reduce((a, k) => a + k[0], 0) / koseler.length, lon0 = koseler.reduce((a, k) => a + k[1], 0) / koseler.length;
  const h = hizBul(ist, lat0, lon0);
  if (!h) return null;
  const dt = t1 - t0, p0 = itrf ? avrasyaHizi(lat0, lon0) : { ve: 0, vn: 0 };
  const d0 = dom(lon0);
  const kose = koseler.map(([lat, lon]) => {
    const [x, y] = yerelKm(lat0, lon0, lat, lon);
    const p = itrf ? avrasyaHizi(lat, lon) : p0;
    const de = ((h.ve + h.grad[0] * x + h.grad[1] * y + p.ve) * dt) / 1000, dn = ((h.vn + h.grad[2] * x + h.grad[3] * y + p.vn) * dt) / 1000;
    const konum = (t) => otele(lat, lon, (de / dt) * (t - tk), (dn / dt) * (t - tk));
    const eski = konum(t0), yeni = konum(t1);
    return { verilen: [lat, lon], eski, yeni, de, dn, konum, tmEski: tm(...eski, d0), tmYeni: tm(...yeni, d0) };
  });
  const ve = h.ve + p0.ve, vn = h.vn + p0.vn, hiz = Math.hypot(ve, vn);
  const a0 = duzlemAlan(kose.map((k) => k.tmEski)), a1 = duzlemAlan(kose.map((k) => k.tmYeni));
  return {
    h, ve, vn, hiz, dt, tk, dom: d0, merkez: [lat0, lon0], kose,
    semt: (Math.atan2(ve, vn) / D + 360) % 360,
    kayma: (hiz * Math.abs(dt)) / 1000, // m
    sKayma: hiz ? (Math.hypot(ve * h.se, vn * h.sn) / hiz) * Math.abs(dt) / 1000 : 0,
    alan: a0, alanFark: a1 - a0,
    // Şekil bozulması: köşe yer değiştirmelerinin ortalamadan en büyük sapması (mm)
    bozulma: 1000 * Math.max(...kose.map((k) => Math.hypot(k.de - (ve * dt) / 1000, k.dn - (vn * dt) / 1000))),
  };
}

// Sabit hız: süre takvim yılı sınırlarından bölünür, her tam yıl eşit pay alır (uçlardaki kesirli yıllar oranlı).
export function yilaBol(t0, t1) {
  const yon = t1 > t0 ? 1 : -1, sinir = [t0];
  for (let y = yon > 0 ? Math.floor(t0 + 1e-9) + 1 : Math.ceil(t0 - 1e-9) - 1; (t1 - y) * yon > 1e-9; y += yon) sinir.push(y);
  sinir.push(t1);
  return sinir.slice(1).map((son, i) => ({ bas: sinir[i], son, pay: (son - sinir[i]) / (t1 - t0), oran: (son - t0) / (t1 - t0) }));
}

export function fayUzakligi(faylar, lat, lon) { // km
  let en = Infinity;
  for (const f of faylar) {
    const c = f.geometry.coordinates;
    for (let i = 1; i < c.length; i++) {
      const [x1, y1] = yerelKm(lat, lon, c[i - 1][1], c[i - 1][0]), [x2, y2] = yerelKm(lat, lon, c[i][1], c[i][0]);
      const dx = x2 - x1, dy = y2 - y1, t = Math.max(0, Math.min(1, -(x1 * dx + y1 * dy) / (dx * dx + dy * dy || 1)));
      en = Math.min(en, Math.hypot(x1 + t * dx, y1 + t * dy));
    }
  }
  return en;
}
