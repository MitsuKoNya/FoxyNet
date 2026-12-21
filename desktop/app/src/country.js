'use strict';

// Страна сервера: по флагу/названию в имени профиля, иначе по IP через GeoIP.dat (runetfreedom / v2ray).

const fs = require('fs');
const net = require('net');

// ---------- по названию ----------
const NAMES = {
  RU: ['россия', 'russia', 'москва', 'moscow', 'санкт-петербург', 'spb'], NL: ['нидерланды', 'голландия', 'netherlands', 'holland', 'amsterdam', 'амстердам'],
  DE: ['германия', 'germany', 'frankfurt', 'франкфурт', 'berlin', 'берлин'], FI: ['финляндия', 'finland', 'helsinki', 'хельсинки'],
  SE: ['швеция', 'sweden', 'stockholm', 'стокгольм'], NO: ['норвегия', 'norway', 'oslo'], PL: ['польша', 'poland', 'warsaw', 'варшава'],
  FR: ['франция', 'france', 'paris', 'париж'], GB: ['великобритания', 'англия', 'united kingdom', 'england', 'london', 'лондон', ' uk '],
  US: ['сша', 'америка', 'united states', 'usa', 'new york', 'нью-йорк', 'los angeles', 'chicago'], CA: ['канада', 'canada', 'toronto'],
  TR: ['турция', 'turkey', 'türkiye', 'istanbul', 'стамбул'], KZ: ['казахстан', 'kazakhstan', 'almaty', 'алматы', 'astana'],
  AM: ['армения', 'armenia', 'yerevan', 'ереван'], GE: ['грузия', 'georgia', 'tbilisi', 'тбилиси'], AE: ['оаэ', 'эмираты', 'uae', 'emirates', 'dubai', 'дубай'],
  JP: ['япония', 'japan', 'tokyo', 'токио'], SG: ['сингапур', 'singapore'], HK: ['гонконг', 'hong kong'], KR: ['корея', 'korea', 'seoul'],
  IN: ['индия', 'india'], CH: ['швейцария', 'switzerland', 'zurich'], AT: ['австрия', 'austria', 'vienna', 'вена'], CZ: ['чехия', 'czech', 'prague', 'прага'],
  IT: ['италия', 'italy', 'milan', 'милан'], ES: ['испания', 'spain', 'madrid'], PT: ['португалия', 'portugal', 'lisbon'], LV: ['латвия', 'latvia', 'riga', 'рига'],
  LT: ['литва', 'lithuania', 'vilnius'], EE: ['эстония', 'estonia', 'tallinn', 'таллин'], UA: ['украина', 'ukraine', 'kyiv', 'киев'], BY: ['беларусь', 'belarus', 'минск'],
  MD: ['молдова', 'moldova'], RO: ['румыния', 'romania', 'bucharest'], BG: ['болгария', 'bulgaria', 'sofia'], HU: ['венгрия', 'hungary', 'budapest'],
  RS: ['сербия', 'serbia', 'belgrade'], IL: ['израиль', 'israel'], BR: ['бразилия', 'brazil'], AU: ['австралия', 'australia', 'sydney'],
  IE: ['ирландия', 'ireland', 'dublin'], DK: ['дания', 'denmark', 'copenhagen'], BE: ['бельгия', 'belgium', 'brussels'], LU: ['люксембург', 'luxembourg'],
  IS: ['исландия', 'iceland'], CY: ['кипр', 'cyprus'], GR: ['греция', 'greece', 'athens'], UZ: ['узбекистан', 'uzbekistan', 'tashkent'],
  KG: ['киргизия', 'кыргызстан', 'kyrgyzstan', 'bishkek'], AZ: ['азербайджан', 'azerbaijan', 'baku', 'баку'], TW: ['тайвань', 'taiwan'],
  CN: ['китай', 'china'], VN: ['вьетнам', 'vietnam'], TH: ['таиланд', 'thailand'], ID: ['индонезия', 'indonesia'], MY: ['малайзия', 'malaysia'],
};

function fromName(name) {
  const s = String(name || '');
  const flag = s.match(/([\u{1F1E6}-\u{1F1FF}])([\u{1F1E6}-\u{1F1FF}])/u);
  if (flag) return String.fromCharCode(flag[1].codePointAt(0) - 0x1F1E6 + 65, flag[2].codePointAt(0) - 0x1F1E6 + 65);
  const low = ' ' + s.toLowerCase().replace(/[_|·•,()\[\]-]+/g, ' ') + ' ';
  for (const [cc, words] of Object.entries(NAMES)) if (words.some(w => low.includes(w.startsWith(' ') ? w : w))) return cc;
  // код страны отдельным словом: "NL 1", "[DE]", "fi-hel"
  const m = s.match(/(?:^|[^A-Za-z])([A-Z]{2})(?:[^A-Za-z]|$)/);
  if (m && /^(RU|NL|DE|FI|SE|NO|PL|FR|GB|UK|US|CA|TR|KZ|AM|GE|AE|JP|SG|HK|KR|IN|CH|AT|CZ|IT|ES|PT|LV|LT|EE|UA|BY|MD|RO|BG|HU|RS|IL|BR|AU|IE|DK|BE|LU|IS|CY|GR|UZ|KG|AZ|TW|CN|VN|TH|ID|MY)$/.test(m[1])) return m[1] === 'UK' ? 'GB' : m[1];
  return null;
}

// ---------- по IP (GeoIP.dat) ----------
let table = null; // { starts: Uint32Array, ends: Uint32Array, cc: string[] }

function varint(b, i) {
  let r = 0, s = 0, c;
  do { c = b[i++]; r += (c & 0x7f) * 2 ** s; s += 7; } while (c >= 0x80);
  return [r, i];
}

function loadGeoIP(file) {
  const b = fs.readFileSync(file);
  const ranges = [];
  let i = 0;
  while (i < b.length) {
    let tag, len; [tag, i] = varint(b, i); [len, i] = varint(b, i);
    const end = i + len;
    if (tag >> 3 === 1) {
      let cc = null; const cidrs = [];
      let j = i;
      while (j < end) {
        let t, l; [t, j] = varint(b, j);
        if ((t & 7) === 2) { [l, j] = varint(b, j); const f = t >> 3;
          if (f === 1) cc = b.toString('utf8', j, j + l);
          else if (f === 2) cidrs.push([j, j + l]);
          j += l;
        } else if ((t & 7) === 0) { [, j] = varint(b, j); } else break;
      }
      if (cc && /^[A-Za-z]{2}$/.test(cc)) {
        for (const [a, z] of cidrs) {
          let k = a, ip = null, prefix = 0;
          while (k < z) { let t, l; [t, k] = varint(b, k);
            if (t >> 3 === 1) { [l, k] = varint(b, k); ip = b.subarray(k, k + l); k += l; }
            else if (t >> 3 === 2) { [prefix, k] = varint(b, k); } else break; }
          if (ip && ip.length === 4) {
            const start = ip.readUInt32BE(0) >>> 0;
            const size = 2 ** (32 - prefix);
            ranges.push([start, start + size - 1, cc.toUpperCase()]);
          }
        }
      }
    }
    i = end;
  }
  ranges.sort((x, y) => x[0] - y[0]);
  table = { starts: Float64Array.from(ranges, r => r[0]), ends: Float64Array.from(ranges, r => r[1]), cc: ranges.map(r => r[2]) };
  return ranges.length;
}

function ipToInt(ip) { return ip.split('.').reduce((a, x) => a * 256 + Number(x), 0); }

function fromIp(ip) {
  if (!table || !net.isIPv4(ip)) return null;
  const v = ipToInt(ip);
  let lo = 0, hi = table.starts.length - 1, best = -1;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (table.starts[mid] <= v) { best = mid; lo = mid + 1; } else hi = mid - 1; }
  // ищем назад: более широкий диапазон мог начаться раньше
  for (let k = best; k >= 0 && k > best - 64; k--) if (table.starts[k] <= v && table.ends[k] >= v) return table.cc[k];
  return null;
}

module.exports = { fromName, loadGeoIP, fromIp, hasTable: () => !!table };
