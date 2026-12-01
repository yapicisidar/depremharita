// GNSS zaman serisi: haftalık medyan, en küçük karelerle hız + mevsim + sıçrama kestirimi.
import { hizBul, avrasyaHizi } from './kayma.js';

export function seriOku(metin, bas = -Infinity) {
  const gun = metin.trim().split('\n').map((s) => s.trim().split(/\s+/).map(Number)).filter((p) => p.length === 9 && p.every(Number.isFinite) && p[0] >= bas);
  if (gun.length < 100) throw new Error('Seri çok kısa');
  const son = gun.at(-1);
  let lon = son[8];
  while (lon < -180) lon += 360;
  const e0 = gun[0][1] + gun[0][2], n0 = gun[0][3] + gun[0][4];
  const kutu = new Map();
  for (const p of gun) {
    const h = Math.floor(p[0] * 52.1775);
    if (!kutu.has(h)) kutu.set(h, []);
    // mm, ilk güne göre (tam ve kesir kısmı ayrı verilir, tam kısım değişebilir)
    kutu.get(h).push([p[0], (p[1] + p[2] - e0) * 1000, (p[3] + p[4] - n0) * 1000]);
  }
  const med = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const hafta = [...kutu.entries()].sort((a, b) => a[0] - b[0]).map(([, g]) => ({ t: med(g.map((x) => x[0])), e: med(g.map((x) => x[1])), n: med(g.map((x) => x[2])) }));
  return { lat: son[7], lon, hafta, gunSayisi: gun.length, ilk: gun[0][0], son: son[0] };
}

function coz(A, b) { // Gauss-Jordan; [x, ters]
  const n = b.length, M = A.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r;
    if (Math.abs(M[p][i]) < 1e-10) return null;
    [M[i], M[p]] = [M[p], M[i]];
    const d = M[i][i];
    for (let c = 0; c < 2 * n; c++) M[i][c] /= d;
    for (let r = 0; r < n; r++) if (r !== i) { const f = M[r][i]; if (f) for (let c = 0; c < 2 * n; c++) M[r][c] -= f * M[i][c]; }
  }
  const Q = M.map((r) => r.slice(n));
  return { x: Q.map((r) => r.reduce((a, q, j) => a + q * b[j], 0)), Q };
}

// y(t) = a + v·t + yıllık + altı aylık + sıçramalar; kaba hatalar 3σ ile elenir.
export function kestir(hafta, anahtar, adimlar) {
  const tm = hafta.reduce((a, h) => a + h.t, 0) / hafta.length;
  // Yakın sıçramalar birleştirilir; iki yanında en az 8 hafta veri olmayan sıçrama kestirilemez.
  const ad = [];
  for (const s of [...adimlar].sort((a, b) => a - b)) if (!ad.length || s - ad.at(-1) > 0.15) ad.push(s);
  const gecerli = ad.filter((s, i) => {
    const onceki = ad[i - 1] ?? -Infinity, sonraki = ad[i + 1] ?? Infinity;
    return hafta.filter((h) => h.t < s && h.t >= onceki).length >= 8 && hafta.filter((h) => h.t >= s && h.t < sonraki).length >= 8;
  });
  const w = 2 * Math.PI;
  const satir = (t) => [1, t - tm, Math.sin(w * t), Math.cos(w * t), Math.sin(2 * w * t), Math.cos(2 * w * t), ...gecerli.map((s) => (t >= s ? 1 : 0))];
  let kullan = hafta.map(() => true), c, artik, s0;
  for (let tur = 0; tur < 6; tur++) {
    const u = satir(tm).length, N = Array.from({ length: u }, () => new Array(u).fill(0)), n = new Array(u).fill(0);
    hafta.forEach((h, i) => { if (!kullan[i]) return; const a = satir(h.t); for (let r = 0; r < u; r++) { n[r] += a[r] * h[anahtar]; for (let k = 0; k < u; k++) N[r][k] += a[r] * a[k]; } });
    c = coz(N, n);
    if (!c) return null;
    artik = hafta.map((h) => h[anahtar] - satir(h.t).reduce((a, q, j) => a + q * c.x[j], 0));
    const sec = artik.filter((_, i) => kullan[i]);
    s0 = Math.sqrt(sec.reduce((a, r) => a + r * r, 0) / (sec.length - u));
    const yeni = artik.map((r) => Math.abs(r) <= 3 * s0);
    const ayni = yeni.every((x, i) => x === kullan[i]);
    kullan = yeni;
    if (ayni) break;
  }
  // Artıklar zamanla ilişkili: beyaz gürültü sigması AR(1) çarpanıyla büyütülür.
  const r = artik.filter((_, i) => kullan[i]);
  let pay = 0, payda = 0;
  for (let i = 0; i < r.length; i++) { payda += r[i] * r[i]; if (i) pay += r[i] * r[i - 1]; }
  const fi = Math.max(0, Math.min(0.98, pay / payda));
  return {
    v: c.x[1], s: s0 * Math.sqrt(c.Q[1][1]) * Math.sqrt((1 + fi) / (1 - fi)), s0, fi, tm, a: c.x[0],
    genlik: Math.hypot(c.x[2], c.x[3]), adimlar: gecerli.map((t, i) => ({ t, d: c.x[6 + i] })), elenen: kullan.filter((k) => !k).length,
    deger: (t) => satir(t).reduce((a, q, j) => a + q * c.x[j], 0),
    // Yalnız hız dışı kısım (sabit + sıçrama): model çizgisi aynı yerden başlasın diye
    taban: (t) => c.x[0] + gecerli.reduce((a, s, i) => a + (t >= s ? c.x[6 + i] : 0), 0),
    artik, kullan,
  };
}

// İstasyonun kendisi ve 1 km çevresindekiler hesaptan çıkarılarak model hızı (ITRF2014)
export function modelHizi(ist, lat, lon) {
  const uzak = ist.filter((s) => Math.hypot((s.lat - lat) * 111.2, (s.lon - lon) * 111.2 * Math.cos((lat * Math.PI) / 180)) > 1);
  const h = hizBul(uzak, lat, lon), p = avrasyaHizi(lat, lon);
  return h && { e: h.ve + p.ve, n: h.vn + p.vn, se: h.se, sn: h.sn, cikarilan: ist.length - uzak.length, enYakin: h.enYakin };
}

export function karsilastir(seri, ist, adimlar) {
  const m = modelHizi(ist, seri.lat, seri.lon);
  const bilesen = (k) => {
    const o = kestir(seri.hafta, k, adimlar);
    if (!o || !m) return null;
    const fark = m[k] - o.v, s = Math.hypot(m[`s${k}`], o.s);
    return { olcum: o, model: m[k], sModel: m[`s${k}`], fark, s, test: Math.abs(fark) / s };
  };
  const e = bilesen('e'), n = bilesen('n');
  return e && n ? { m, e, n } : null;
}
