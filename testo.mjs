/** Dal testo degli enti ai dati: numeri in lettere, date, nomi e regioni. Funzioni pure. */

const ENTITA = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', agrave: 'à', egrave: 'è', eacute: 'é', igrave: 'ì', ograve: 'ò', ugrave: 'ù', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', ndash: '–', mdash: '–', ordf: 'ª', deg: '°', euro: '€' };
export const senzaHtml = h => h
  .replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ')
  .replace(/&(#x?[\da-f]+|\w+);/gi, (t, n) => (n[0] === '#' ? String.fromCodePoint(n[1].toLowerCase() === 'x' ? parseInt(n.slice(2), 16) : Number(n.slice(1))) : ENTITA[n] ?? t))
  .replace(/\s+/g, ' ').trim();

/** Per confrontare: minuscolo, senza accenti, segni e spazi doppi. */
export const semplice = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const UNITA = { un: 1, uno: 1, una: 1, due: 2, tre: 3, quattro: 4, cinque: 5, sei: 6, sette: 7, otto: 8, nove: 9, dieci: 10, undici: 11, dodici: 12, tredici: 13, quattordici: 14, quindici: 15, sedici: 16, diciassette: 17, diciotto: 18, diciannove: 19 };
const DECINE = { venti: 20, trenta: 30, quaranta: 40, cinquanta: 50, sessanta: 60, settanta: 70, ottanta: 80, novanta: 90 };
/** "ventitre'" → 23, "trecentottanta" → 380, "14" → 14. null se non è un numero. */
export function numero(parola) {
  const p = semplice(parola).replace(/ /g, '');
  if (/^\d+$/.test(p)) return Number(p);
  if (!p) return null;
  if (p in UNITA) return UNITA[p];
  if (p.startsWith('mille')) { const r = p.slice(5); return r ? sommaSe(1000, r) : 1000; }
  const cento = p.match(/^(due|tre|quattro|cinque|sei|sette|otto|nove)?cent(o)?(.*)$/);
  if (cento) { const c = (cento[1] ? UNITA[cento[1]] : 1) * 100; return cento[3] ? sommaSe(c, cento[3]) ?? (cento[2] ? sommaSe(c, `o${cento[3]}`) : null) : cento[2] ? c : null; }
  for (const [d, n] of Object.entries(DECINE)) {
    if (p === d) return n;
    // Davanti a uno e otto cade la vocale: ventuno, ventotto.
    if (p.startsWith(d)) { const u = UNITA[p.slice(d.length)]; return u && u < 10 ? n + u : null; }
    if (p === `${d.slice(0, -1)}uno` || p === `${d.slice(0, -1)}un`) return n + 1;
    if (p === `${d.slice(0, -1)}otto`) return n + 8;
  }
  return null;
}
const sommaSe = (base, resto) => { const n = numero(resto); return n === null || n >= base ? null : base + n; };

/** Il numero di posti da TSRM, letto dalla frase del bando. */
export function postiDa(testo) {
  const t = semplice(testo);
  const tsrm = '(?:(?!post[oi] )[a-z0-9]+ ){0,14}?tecnic[oi] (?:sanitari[oa]? )?(?:di )?radiologia';
  const m = t.match(new RegExp(`(?:^|\\s)(?:n )?([a-z0-9]+) post[oi] (?:${tsrm})`)) ?? t.match(new RegExp(`(?:^|\\s)(?:n )?([a-z0-9]+) (?:unita|tecnici sanitari di radiologia)`));
  return m ? numero(m[1]) : null;
}

const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const due = n => String(n).padStart(2, '0');
/** "14 gennaio 2027" → "2027-01-14" */
export function giornoDa(testo) {
  const m = testo.toLowerCase().match(/(\d{1,2})[°º]?\s+([a-z]+)\s+(\d{4})/);
  const mese = m ? MESI.indexOf(m[2]) + 1 : 0;
  return mese ? `${m[3]}-${due(mese)}-${due(m[1])}` : null;
}
export const piuGiorni = (g, n) => new Date(Date.parse(`${g}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

const ORDINALI = { decimo: 10, quindicesimo: 15, ventesimo: 20, venticinquesimo: 25, trentesimo: 30, quarantacinquesimo: 45, sessantesimo: 60 };
/** "entro il trentesimo giorno successivo alla data di pubblicazione". Se cade in un giorno festivo resta la data più vicina, che è prudente. */
export function scadenzaDa(testo, pubblicato) {
  const m = semplice(testo).match(/(decimo|quindicesimo|ventesimo|venticinquesimo|trentesimo|quarantacinquesimo|sessantesimo|\d{1,2}) giorn[oi] (?:successiv|dalla|dopo|a decorrere)/);
  const n = m ? ORDINALI[m[1]] ?? Number(m[1]) : null;
  return n ? piuGiorni(pubblicato, n) : null;
}
/** L'ora solo quando è quella della scadenza: nei testi ci sono anche gli orari degli uffici. */
export function oraDa(testo) {
  const m = testo.match(/(?:scad\w*|entro|termin\w*)[^.;]{0,60}?\bore\s+(\d{1,2})(?:[.,:](\d{2}))?/i);
  return m && Number(m[1]) < 24 ? `${due(m[1])}:${m[2] ?? '00'}` : undefined;
}
/** Il momento di inPA, che è in ora di Greenwich, con l'orologio italiano. */
export function inItalia(momento) {
  const d = new Date(momento);
  if (Number.isNaN(d.getTime())) return null;
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d).map(x => [x.type, x.value]));
  // Mezzanotte in punto è la fine del giorno prima.
  if (p.hour === '00' && p.minute === '00') return { giorno: piuGiorni(`${p.year}-${p.month}-${p.day}`, -1), ora: '23:59' };
  return { giorno: `${p.year}-${p.month}-${p.day}`, ora: `${p.hour}:${p.minute}` };
}

const REGIONI = {
  Abruzzo: 'abruzzo|chieti|aquila|pescara|teramo|avezzano|sulmona|lanciano|vasto',
  Basilicata: 'basilicata|potenza|matera|crob|rionero',
  Calabria: 'calabria|cosenza|catanzaro|crotone|vibo valentia',
  Campania: 'campania|napoli|salerno|caserta|avellino|benevento|cardarelli|santobono|moscati|san pio|pascale',
  'Emilia-Romagna': 'emilia|romagna|bologna|modena|ferrara|parma|piacenza|ravenna|rimini|forli|cesena|imola|rizzoli',
  'Friuli Venezia Giulia': 'friuli|giulia|giuliano|udine|trieste|pordenone|gorizia|aviano|coordinamento per la salute',
  Lazio: 'lazio|roma|latina|frosinone|rieti|viterbo|umberto i|tor vergata|spallanzani',
  Liguria: 'liguria|ligure|genova|savona|imperia|spezia|spezzino|chiavarese|gaslini|san martino|galliera',
  Lombardia: 'lombardia|socio sanitaria territoriale|asst|milano|monza|brianza|bergamo|brescia|como|cremona|lecco|lodi|mantova|pavia|sondrio|varese|niguarda|gaetano pini|valtellina',
  Marche: 'marche|sanitaria territoriale di|ancona|pesaro|urbino|macerata|fermo|ascoli|inrca',
  Molise: 'molise|campobasso|isernia',
  Piemonte: 'piemonte|torino|cuneo|asti|alessandria|biella|novara|vercelli|verbano|vco|ivrea|chieri|collegno|orbassano|mauriziano|casale|alba bra',
  Puglia: 'puglia|bari|barletta|brindisi|foggia|lecce|taranto|castellana',
  Sardegna: 'sardegna|cagliari|sassari|nuoro|oristano|ogliastra|sulcis|gallura|olbia|medio campidano|brotzu',
  Sicilia: 'sicilia|palermo|catania|messina|agrigento|caltanissetta|enna|ragusa|siracusa|trapani|cannizzaro|garibaldi|bonino pulejo',
  Toscana: 'toscana|firenze|pisa|siena|arezzo|grosseto|livorno|lucca|massa|pistoia|prato|careggi|meyer|estar',
  'Trentino-Alto Adige': 'trentino|trento|bolzano|alto adige',
  Umbria: 'umbria|perugia|terni|foligno|spoleto',
  "Valle d'Aosta": 'aosta',
  Veneto: 'veneto|ulss|venezia|verona|vicenza|padova|treviso|belluno|rovigo|dolomiti|euganea|berica|scaligera|serenissima|marca trevigiana|polesana|pedemontana',
};
/** Vince la regione nominata più avanti: "Azienda Zero di Padova", "Friuli-Venezia Giulia" e non Venezia. */
export function regioneDa(testo) {
  const t = ` ${semplice(testo)} `.replace('venezia giulia', 'giulia');
  let trovata = null, dove = -1;
  for (const [regione, parole] of Object.entries(REGIONI)) {
    const l = [...t.matchAll(new RegExp(` (${parole})(?= )`, 'g'))].at(-1);
    if (l && l.index > dove) { trovata = regione; dove = l.index; }
  }
  return trovata;
}

/** Enti che fanno concorsi per tutta la regione: il nome ufficiale da solo non dice quale. */
const NOTI = [
  [/azienda zero.*padova|padova.*azienda zero/, 'Azienda Zero Veneto'], [/(azienda sanitaria zero|azienda zero).*(torino|piemonte)/, 'Azienda Zero Piemonte'],
  [/azienda zero.*calabria|calabria.*azienda zero/, 'Azienda Zero Calabria'], [/coordinamento per la salute/, 'ARCS Friuli Venezia Giulia'], [/azienda regionale della salute.*sardegna/, 'ARES Sardegna'],
  [/gaetano pini/, 'ASST Gaetano Pini CTO'], [/sanitaria locale della romagna/, 'AUSL Romagna'],
];
const SIGLE = [
  [/azienda socio ?sanitaria territoriale/i, 'ASST'], [/azienda unit[aà]'? sanitaria locale/i, 'AUSL'], [/azienda (ulss|u\.l\.s\.s\.)/i, 'Ulss'], [/azienda sanitaria locale/i, 'ASL'],
  [/azienda sanitaria provinciale/i, 'ASP'], [/azienda sanitaria territoriale/i, 'AST'], [/azienda ospedaliero?[- ]?universitaria/i, 'AOU'], [/azienda ospedaliera/i, 'AO'],
];
const MAIUSCOLE = new Set(['ASST', 'ASL', 'AUSL', 'ASP', 'AST', 'AOU', 'AO', 'IRCCS', 'INRCA', 'ARES', 'ARCS', 'CTO', 'ATS', 'ISMETT', 'ASP', 'CROB', 'CRO']);
const PICCOLE = new Set(['di', 'del', 'della', 'delle', 'dei', 'degli', 'dell', 'd', 'e', 'per', 'la', 'il', 'a', 'in', 'n']);
/** "AZIENDA SOCIO SANITARIA TERRITORIALE DI MANTOVA" → "ASST Mantova" */
export function nomeEnte(originale) {
  const noto = NOTI.find(([r]) => r.test(semplice(originale)));
  if (noto) return noto[1];
  let n = originale.replace(/_/g, ' ').replace(/(universit[aà]'?) degli studi/i, '$1');
  for (const [r, sigla] of SIGLE) n = n.replace(r, sigla);
  const parole = n.replace(/\s+/g, ' ').trim().split(' ').map((p, i) => {
    if (MAIUSCOLE.has(p.toUpperCase())) return p.toUpperCase();
    const b = p.toLowerCase();
    if (i && PICCOLE.has(b)) return b;
    return b.replace(/(^|['’\-(])(\p{L})/gu, (_, s, l) => s + l.toUpperCase()).replace(/^(dell|d|l)(['’])/i, s => (i ? s.toLowerCase() : s)).replace(/a'$/, 'à');
  });
  return parole.join(' ').replace(/^(ASST|ASL|AUSL|ASP|AST|AO|AOU) (di|della|del|dei) /, '$1 ').replace(/'/g, '’').trim();
}
