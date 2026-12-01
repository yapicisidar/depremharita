// Kandilli "Son Depremler" metnini çözümler.
const SATIR = /^(\d{4})\.(\d{2})\.(\d{2})\s+(\d{2}:\d{2}:\d{2})\s+(-?[\d.]+)\s+(-?[\d.]+)\s+([\d.]+)\s+(-\.-|[\d.]+)\s+(-\.-|[\d.]+)\s+(-\.-|[\d.]+)\s+(.+?)\s+(İlksel|REV.*)$/i;

const ILLER = 'Adana,Adıyaman,Afyonkarahisar,Ağrı,Aksaray,Amasya,Ankara,Antalya,Ardahan,Artvin,Aydın,Balıkesir,Bartın,Batman,Bayburt,Bilecik,Bingöl,Bitlis,Bolu,Burdur,Bursa,Çanakkale,Çankırı,Çorum,Denizli,Diyarbakır,Düzce,Edirne,Elazığ,Erzincan,Erzurum,Eskişehir,Gaziantep,Giresun,Gümüşhane,Hakkari,Hatay,Iğdır,Isparta,İstanbul,İzmir,Kahramanmaraş,Karabük,Karaman,Kars,Kastamonu,Kayseri,Kilis,Kırıkkale,Kırklareli,Kırşehir,Kocaeli,Konya,Kütahya,Malatya,Manisa,Mardin,Mersin,Muğla,Muş,Nevşehir,Niğde,Ordu,Osmaniye,Rize,Sakarya,Samsun,Siirt,Sinop,Sivas,Şanlıurfa,Şırnak,Tekirdağ,Tokat,Trabzon,Tunceli,Uşak,Van,Yalova,Yozgat,Zonguldak,Ege Denizi,Marmara Denizi,Akdeniz,Karadeniz,Yunanistan,Suriye,Irak,İran,Gürcistan,Ermenistan,Azerbaycan,Bulgaristan,Kıbrıs'.split(',');
const HARF = { ı: 'I', İ: 'I', ğ: 'G', ü: 'U', ş: 'S', ö: 'O', ç: 'C', Ç: 'C', Ş: 'S', Ğ: 'G', Ü: 'U', Ö: 'O' };
const sade = (s) => s.replace(/[ıİğüşöçÇŞĞÜÖ]/g, (h) => HARF[h]).toUpperCase();
const IL_SOZLUGU = new Map(ILLER.map((i) => [sade(i), i]));
IL_SOZLUGU.set('AFYON', 'Afyonkarahisar').set('KAHRAMANMARAS', 'Kahramanmaraş');

const sayi = (s) => (s === '-.-' ? null : Number(s));

export function cozumle(metin) {
  const liste = [];
  for (const ham of metin.split(/\r?\n/)) {
    const m = SATIR.exec(ham.trim());
    if (!m) continue;
    const [, yil, ay, gun, saat, enlem, boylam, derinlik, md, ml, mw, yerHam, nitelik] = m;
    // Mw varsa en güveniliri odur; yoksa ML, o da yoksa MD.
    const tip = mw !== '-.-' ? 'Mw' : ml !== '-.-' ? 'ML' : 'MD';
    const buyukluk = sayi(mw) ?? sayi(ml) ?? sayi(md);
    const zaman = Date.parse(`${yil}-${ay}-${gun}T${saat}+03:00`); // Türkiye saati
    if (buyukluk === null || !Number.isFinite(zaman)) continue;
    const parantez = /\(([^)]+)\)\s*$/.exec(yerHam);
    const bolgeHam = parantez ? parantez[1].trim() : '';
    const yer = (parantez ? yerHam.slice(0, parantez.index) : yerHam).replace(/[-\s]+$/, '') || yerHam;
    liste.push({
      id: `${zaman}|${yerHam}`,
      zaman, buyukluk, tip,
      enlem: Number(enlem), boylam: Number(boylam), derinlik: Number(derinlik),
      yer,
      bolge: IL_SOZLUGU.get(sade(bolgeHam)) ?? bolgeHam,
      revize: /^REV/i.test(nitelik),
    });
  }
  return liste.sort((a, b) => b.zaman - a.zaman);
}
