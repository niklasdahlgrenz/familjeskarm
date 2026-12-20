// Svensk kategorisering, CSV-tolkning (Swedbank + Avanza) och 10-årsprognos.

export function fnum(s) {
  if (s === null || s === undefined) return 0;
  const clean = String(s).trim().replace(/\u00a0/g, '').replace(/\s+/g, '').replace(',', '.');
  if (!clean) return 0;
  const n = Number(clean);
  return Number.isFinite(n) ? n : 0;
}

const hasAny = (str, list) => list.some(k => str.includes(k));

export function baseClassify(desc, amt, partnerContact = '') {
  const dl = String(desc || '').toLowerCase();
  const pContact = String(partnerContact || '').trim().toLowerCase();
  if (amt > 0) {
    if (amt >= 20000) return ['Income', 'Lön (Netto)'];
    if (dl.includes('överföring via internet')) return ['Transfer_In', 'Från Avanza / e-sparkonto'];
    if (pContact && dl.includes(pContact)) {
      return amt >= 1000 ? ['Income_Shared', 'Boendedel (Delat)'] : ['Reimbursement', 'Utgiftsdelning'];
    }
    if (hasAny(dl, ['amazon prime', 'eneba'])) return ['Refund', 'Återbetalning'];
    if (hasAny(dl, ['skatteverket', 'elstöd'])) return ['Income', 'Skatteåterbäring / Elstöd'];
    if (dl.includes('swish mottagen')) return ['Reimbursement', 'Swish Återbetalning'];
    return ['Income', 'Övrig inkomst'];
  }

  if (dl.includes('avanz')) return ['Savings_Investing', 'Överföring till Avanza'];
  if (dl.includes('överföring lån')) return ['Housing_Debt', 'Bolån'];
  if (dl.includes('bredablick')) return ['Housing_Debt', 'BRF-avgift'];
  if (dl.includes('m_lndal energi') || dl.includes('mölndal energi')) return ['Housing_Debt', 'El'];
  if (dl.includes('tre kronor') || dl.includes('länsförsäkringar')) return ['Housing_Debt', 'Hemförsäkring'];
  if (dl.includes('csn centrala')) return ['Housing_Debt', 'CSN Studielån'];
  if (dl.includes('boplats')) return ['Housing_Debt', 'Bostadskö'];
  if (dl.includes('tele2') || dl.includes('telia') || dl.includes('telenor') || dl.includes('comviq')) return ['Bills_Telecom', 'Telekom'];
  if (dl.includes('pris nyckelkund')) return ['Bills_Telecom', 'Swedbank Nyckelkund'];
  if (dl.includes('ropo ab') || dl.includes('visma amili')) return ['Bills_Telecom', 'Faktura / Admin'];
  if (hasAny(dl, ['spotify', 'amazon prime', 'hbomax', 'netflix', 'disney plus', 'openai', 'nvidia', 'apple.com/bill', 'f1.com', 'kindle', 'crunchyroll', 'google'])) {
    return ['Subscriptions_Digital', 'Digitala Abonnemang'];
  }
  if (hasAny(dl, ['playstation', 'blizzard', 'battle.net', 'eneba', 'steam'])) {
    return ['Entertainment_Gaming', 'Gaming'];
  }
  if (hasAny(dl, ['filmstaden', 'bio ', 'sf bio'])) {
    return ['Entertainment_Gaming', 'Bio & Nöje'];
  }
  if (hasAny(dl, ['ica ', 'maxi ica', 'coop ', 'hemkop', 'willys', 'lidl', 'netto', 'fiskhalen', 'salukott', 'saluhall', 'orienthuset', 'saigon city', 'krokslatts livs'])) {
    return ['Groceries', 'Matbutik'];
  }
  if (hasAny(dl, [
    'booking.com', 'hotel at boo', 'cars on booking', 'comune.fi.it', 'ryanair', 'aeroitalia', 'europcar', 'trenitalia', 'voi dk',
    'next house copen', 'taarnet', 'hallernes smørr', 'grønlandske', 'aaman', 'reffen', 'kødbyen', 'illum', 'døp -', 'bastard cafe',
    'dgh administrat', 'swm serv', 'antica cagliari', "made 'n sicilia", 'enoteca le petit', 'al solito posto', 'pv gan srl', 'svizzero 1901',
    'sogaerdyn', "tale' che", 'hic nu ra', 'mizar', 'la focac', 'le crepes', 'munnu arancinu', 'primo', 'rajmondi', 'sas durcuras', 'sluseporten',
    'marstrands hamn', 'rederiaktieb', 'isp 3057-c', 'hotel', 'airlines', "il caffe' letter", 'rno zingaro', 'cannoli', 'poseidon di cimi',
    'garibaldi', 'geogelato', 'si.pa srl', 'alimenti dal mon', 'tipicamente', 'l angolo delle d', 'molo 19', 'gourmet bordonar', 'cremeria srls',
    'la sirenetta', 'oasi della frutt', 'apt cagliari', 'riggeris.r.l.', 'camporosso srl', 'ipermercato cent', 'cafeina',
  ])) {
    return ['Travel', 'Resor'];
  }
  if (hasAny(dl, [
    'foodora', 'wolt', 'uber eats', 'besida ab', 'spisplattan', 'bastard burger', 'surfboard paymen', 'la gondola', 'lilla napoli',
    'hasselsson', 'pizza', 'pizzeria', 'royal indian', 'almedal restaura', 'olstugan tullen', 'wardshuset tulle', 'sol bage',
    'adams cafe', 'gyllene prag', 'sultan doner', 'silvis restauran', 'doner', 'donerbanken', 'camellia i gote', 'noodle master',
    'gourmetkorv', 'brogyllen', 'bramàs', 'bramas', 'kage baren', 'condeco', 'kaffe maja', 'snyt pilsner', 'laganini', 'maison caillard',
    'portens pizz', 'deshi kit', 'garda smoriga', 'piada mia', 'grace sports bar', 'vassen', 'meatonastick', 'posto kristinelu',
    'only cow', 'k bunsik', 'benne pasta', 'masala kitchen', 'deli and coffee', 'umas momo', 'nash village', 'berzelius bar', 'sushi',
    'seven spices', 'rasa sayang', 'egg and milk', 'bar italia', 'restaurang', 'restaurant', 'restaura', 'mackbaren', 'shemama',
    'kottbullekallare', 'maxburgers', 'max burgers', 'a.c. perchs', 'tonys kok', 'thai fasai', 'smokey dog', 'gotabergs kok',
    'mahogny', 'bun meat bun', 'bun gbg', 'mcd', 'burger king', 'ivans pilsner', 'bistro', 'coljap', 'malott kulinar', 'bombay street',
    'la pasta veloce', 'kassa avenyn', 'a43 coff', 'stork@ket', 'omami eklanda', 'systrarnabroms', 'ahlstroms kondit', 'le comptoir',
    'subway', 'ctr chicken', 'mr cake', 'bagdad cafe', 'komet cafe', 'mr churros', 'de tecla', '7 ans gatukok', 'baguetten',
    'mr greek', 'junggrens', 'fresca etc', 'nordstanskebab', 'gunnebo slott', 'lemon _ peppar', 'city kebab', 'kebabery', 'cafe ',
    'cafþ', 'espresso house', 'mouris gatukok', 'oskars hamburger', 'kastello ab', 'gelaterian', 'bergs konditori', 'bra.derna arvid',
    'manniny espresso', 'hallands bar', 'dahls ba', 'margaretas br', 'kebab', 'burger', 'thai', 'falafel', 'taco', 'ramen', 'wok',
    'poke', 'bageri', 'konditori', 'krog', 'gatukok', 'pilsner', 'pub', 'bar ', 'baren', 'kök', 'the malt house', 'jeppes familje',
    'cederleu', 'sjalagar', 's o larsson', 'circle k', '7-eleven', 'pressbyran', 'hemmakv', 'systembolaget', 'kamimura', 'ali ahme',
    'kerdos ab', 'wh goteborg', 'wrapped burritob', 'crunch m', 'beer n f', 'street food', 'pinch pantry', 'targaz', 'brasserie',
    'bryggeriet', 'pasta da qui', 'lofgrens brod', 'mr india', 'pralinbo', 'oh my coffee', 'kaffelabbet', 'coffee lab', 'delissimo',
    'selecta', 'qh the weaver', 'glunds k', 'a235 se got corn', 'nuts',
  ])) {
    if (hasAny(dl, ['circle k', '7-eleven', 'pressbyran', 'hemmakv', 'wh goteborg', 'selecta'])) {
      return ['Dining_FoodOut', 'Kiosk & Snacks'];
    }
    if (dl.includes('systembolaget')) return ['Dining_FoodOut', 'Systembolaget'];
    if (dl.includes('foodora') || dl.includes('wolt')) return ['Dining_FoodOut', 'Foodora / Delivery'];
    return ['Dining_FoodOut', 'Restaurang, Fika & Takeaway'];
  }
  if (hasAny(dl, ['västtrafik', 'vasttrafik', 'kinto sweden', 'voi se', 'ryde', 'bolt.eu', 'uber', 'parkeri', 'rankemacken', 'm@lndals parkeri', 'easypark', 'aimo'])) {
    return ['Transport', 'Lokaltrafik & Bilpool'];
  }
  if (hasAny(dl, ['matchi', 'göteborgsvarvet', 'goteborgsvarvet', 'sportson', 'all4cycling', 'fysiken', 'nw ', 'nwkrokslatt', 'nordic wellness', 'umara', 'cyclopath', 'performance r u', 'court 21'])) {
    return ['Sports_Fitness', 'Sport & Träning'];
  }
  if (hasAny(dl, ['elgiganten', 'netonnet', 'k*24 se', 'amazon', 'webhallen', 'inet', 'kjell', 'komplett', 'svea bank'])) {
    return ['Shopping_Electronics', 'Elektronik & Shopping'];
  }
  if (hasAny(dl, ['ikea', 'clas ohlson', 'clasohlson', 'bauhaus', 'hornbach', 'plantagen', 'blomsterlandet', 'brogatans blommo', 'biltema', 'nk details', 'gasoltuben', 'lekia'])) {
    return ['Home_Furnishing', 'Hem & Inredning'];
  }
  if (hasAny(dl, ['johanssons skor', 'tiger of sweden', 'suit suppl', 'uniqlo', 'a days march', 'a day´s march', 'nike', 'hm se', 'beyond retro', 'ln webshop', 'nikben', 'zalando', 'stadium', 'xxl', 'zara', 'arket'])) {
    return ['Clothing_Style', 'Kläder & Skor'];
  }
  if (hasAny(dl, ['synsam', 'apotek', 'distriktsla', 'iherb', 'barber', 'salong', 'bokadirekt', 'tz-shop', 'normal m@lndal'])) {
    return ['Health_PersonalCare', 'Hälsa & Apotek'];
  }
  if (pContact && dl.includes('swish skickad') && dl.includes(pContact)) return ['P2P_Shared', 'Swish Delat'];
  if (dl.includes('swish skickad') || dl.includes('revolut.me')) return ['P2P_Friends', 'Swish till Vänner'];
  return ['Other_Uncategorized', 'Övrigt'];
}

export function applyRulesToTx(tx, merchantRules = {}, partnerContact = '') {
  if (tx.src !== 'Swedbank' || tx.manual_override) return tx;
  let [c, s] = baseClassify(tx.m, tx.a, partnerContact);
  const ml = String(tx.m || '').toLowerCase();
  for (const [pat, rcat] of Object.entries(merchantRules)) {
    if (pat && ml.includes(pat.toLowerCase())) {
      c = rcat;
      s = `Egen regel (${pat})`;
    }
  }
  return { ...tx, c, s };
}

export function splitCsvLine(line, delim) {
  const out = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
      else inQ = !inQ;
      continue;
    }
    if (ch === delim && !inQ) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function parseCsvUpload(text, filename = 'import.csv', merchantRules = {}, partnerContact = '') {
  const lines = String(text || '').replace(/^\ufeff/, '').split(/\r?\n/).filter(l => l.trim());
  if (lines.length < 2) {
    return { type: 'Tom fil', filename, rows: [], avStatsDelta: null };
  }
  let hdrIdx = 0;
  for (let i = 0; i < Math.min(5, lines.length); i++) {
    if (/datum|bokföringsdag|transaktionsdag|description/i.test(lines[i])) {
      hdrIdx = i;
      break;
    }
  }
  const delim = (lines[hdrIdx].split(';').length > lines[hdrIdx].split(',').length) ? ';' : ',';
  const hdrs = splitCsvLine(lines[hdrIdx], delim).map(h => h.toLowerCase());
  const isAvanza = hdrs.includes('typ av transaktion') && hdrs.includes('konto');

  const seen = new Map();
  const nextId = base => {
    const n = (seen.get(base) || 0) + 1;
    seen.set(base, n);
    return n === 1 ? base : `${base}#${n}`;
  };

  if (isAvanza) {
    const idx = name => hdrs.indexOf(name);
    const iDate = idx('datum'), iType = idx('typ av transaktion'), iVp = idx('värdepapper/beskrivning');
    const iAmt = idx('belopp'), iCrt = idx('courtage'), iRes = idx('resultat'), iCcy = idx('instrumentvaluta'), iKonto = idx('konto');
    const avStats = { buys: 0, small_buys: 0, sells: 0, courtage: 0, fx_est: 0, realized: 0, deposits: 0, withdrawals: 0 };
    const rows = [];
    for (let i = hdrIdx + 1; i < lines.length; i++) {
      const c = splitCsvLine(lines[i], delim);
      const d = (c[iDate] || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
      const t = c[iType] || '';
      const amt = Math.round(fnum(c[iAmt]) * 100) / 100;
      const crt = fnum(c[iCrt]);
      const res = fnum(c[iRes]);
      const ccy = (c[iCcy] || '').trim();
      const konto = (c[iKonto] || '').trim();
      const vp = (c[iVp] || '').trim();
      avStats.courtage += crt;
      avStats.realized += res;
      if (t === 'Köp') {
        avStats.buys++;
        if (-amt < 3000) avStats.small_buys++;
        if (ccy === 'USD' || ccy === 'EUR') avStats.fx_est += (-amt) * 0.0025;
      } else if (t === 'Sälj') {
        avStats.sells++;
        if (ccy === 'USD' || ccy === 'EUR') avStats.fx_est += amt * 0.0025;
      } else if (t === 'Insättning') avStats.deposits += amt;
      else if (t === 'Uttag') avStats.withdrawals += amt;

      const desc = `${t}: ${vp} (${konto})`;
      const id = nextId(`Avanza|${d}|${amt.toFixed(2)}|${desc}`);
      rows.push({
        id,
        src: 'Avanza',
        d,
        m: desc,
        a: amt,
        c: `Avanza_${t}`,
        s: crt ? `Courtage ${Math.round(crt)} kr` : konto,
        manual_override: false,
      });
    }
    for (const k of ['courtage', 'fx_est', 'realized', 'deposits', 'withdrawals']) {
      avStats[k] = Math.round(avStats[k] * 100) / 100;
    }
    return { type: 'Avanza CSV', filename, rows, avStatsDelta: avStats };
  }

  // Swedbank CSV
  const dIdx = hdrs.findIndex(h => /transaktionsdag|bokföringsdag|^date$|^datum$/i.test(h));
  const descIdx = hdrs.findIndex(h => /beskrivning|description|text/i.test(h));
  const amtIdx = hdrs.findIndex(h => /belopp|amount/i.test(h));
  if (Math.min(dIdx, descIdx, amtIdx) < 0) {
    return { type: 'Okänt CSV-format', filename, rows: [], avStatsDelta: null };
  }
  const rows = [];
  for (let i = hdrIdx + 1; i < lines.length; i++) {
    const c = splitCsvLine(lines[i], delim);
    if (c.length <= Math.max(dIdx, descIdx, amtIdx)) continue;
    const d = (c[dIdx] || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
    const m = c[descIdx] || '';
    const a = Math.round(fnum(c[amtIdx]) * 100) / 100;
    const id = nextId(`Swedbank|${d}|${a.toFixed(2)}|${m}`);
    const baseTx = { id, src: 'Swedbank', d, m, a, c: 'Other_Uncategorized', s: '', manual_override: false };
    rows.push(applyRulesToTx(baseTx, merchantRules, partnerContact));
  }
  return { type: 'Swedbank CSV', filename, rows, avStatsDelta: null };
}

export function simForecastPath(snap, { monthlySurplus, annualRet, bufTarget, homeVal, paySafe }) {
  let cash = (snap.cash?.swedbank_privatkonto_available || 0) + (snap.cash?.avanza_savings_est || 0);
  let avSec = snap.avanza?.securities_value || 0;
  let avLoan = snap.loans?.avanza_margin?.balance || 0;
  let mort = snap.loans?.mortgage?.total || 0;
  let csn = snap.loans?.csn?.balance || 0;
  const mortAmort = snap.loans?.mortgage?.monthly_amortization || 3046;
  const rMo = annualRet / 100 / 12;
  const mNames = ['Jan', 'Feb', 'Mar', 'Apr', 'Maj', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dec'];
  const ms = { credit0: null, bufFull: null, av500k: null, nw1m: null };
  const series = [];
  const lbl = m => {
    const d = new Date(2027, m - 1, 1);
    return `${mNames[d.getMonth()]} ${d.getFullYear()}`;
  };

  for (let m = 0; m <= 120; m++) {
    const avEq = avSec - avLoan;
    const nw = homeVal + cash + avEq - mort - csn;
    series.push({ m, avEq, cash, avLoan, mort, csn, nw });
    if (m > 0) {
      if (!ms.credit0 && avLoan <= 1) ms.credit0 = lbl(m);
      if (!ms.bufFull && cash >= bufTarget) ms.bufFull = lbl(m);
      if (!ms.av500k && avEq >= 500000) ms.av500k = lbl(m);
      if (!ms.nw1m && nw >= 1000000) ms.nw1m = lbl(m);
    }
    avSec *= (1 + rMo);
    if (avLoan > 0) avLoan += avLoan * (0.04 / 12);
    mort = Math.max(0, mort - mortAmort);
    csn = Math.max(0, csn - 620);
    let rem = monthlySurplus;
    if (paySafe) {
      if (cash < 15000 && rem > 0) { const x = Math.min(rem, 15000 - cash); cash += x; rem -= x; }
      if (avLoan > 0 && rem > 0) { const x = Math.min(rem, avLoan); avLoan -= x; rem -= x; }
      if (cash < bufTarget && rem > 0) { const x = Math.min(rem, bufTarget - cash); cash += x; rem -= x; }
    }
    if (rem > 0) avSec += rem;
  }
  return { series, ms };
}
