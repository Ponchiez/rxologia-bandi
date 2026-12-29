import { semplice } from './testo.mjs';

/** Confronta quello che dicono le fonti con l'elenco che c'è già. Funzioni pure. */

const eTesto = x => typeof x === 'string' && x.trim() !== '';
const eGiorno = x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) && !Number.isNaN(Date.parse(x)) && new Date(x).toISOString().startsWith(x);
const eQuanti = x => Number.isInteger(x) && x > 0;
const giorni = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/** Che cosa non va in un bando. Le stesse regole di leggiBandi() nell'app: quello che non passa qui, l'app lo salterebbe. */
export function difetti(b, oggi) {
  const d = [];
  const se = (c, t) => { if (c) d.push(t); };
  se(!/^[a-z0-9-]+$/.test(b.id ?? ''), 'codice');
  se(!eTesto(b.ente), 'ente');
  se(!eTesto(b.regione), 'regione non riconosciuta');
  se(!eQuanti(b.posti) || b.posti > 1000, 'posti');
  se(!eGiorno(b.scade) || (oggi && giorni(oggi, b.scade) > 200), 'scadenza');
  se(b.ora !== undefined && !/^([01]\d|2[0-3]):[0-5]\d$/.test(b.ora), 'ora');
  se(!/^https:\/\//.test(b.url ?? ''), 'indirizzo del bando');
  se(b.domanda !== undefined && !/^https:\/\//.test(b.domanda), 'indirizzo della domanda');
  for (const k of ['requisiti', 'come']) se(!Array.isArray(b[k]) || !b[k].every(eTesto), k);
  se(!Array.isArray(b.prove) || !b.prove.every(p => Array.isArray(p) && p.length === 2 && p.every(eTesto)), 'prove');
  se(b.noteProve !== undefined && (!Array.isArray(b.noteProve) || !b.noteProve.every(eTesto)), 'note delle prove');
  se(b.sedi !== undefined && (!Array.isArray(b.sedi) || b.sedi.reduce((a, [, n]) => a + n, 0) !== b.posti), 'i posti per azienda non tornano');
  for (const k of ['sede', 'riserva', 'contratto']) se(b[k] !== undefined && !eTesto(b[k]), k);
  return d;
}

const GENERICHE = new Set(['azienda', 'ente', 'sanitaria', 'unita', 'locale', 'ospedaliera', 'universitaria', 'asst', 'asl', 'ausl', 'asp', 'ast', 'aou', 'ao', 'irccs', 'fondazione', 'istituto', 'universita', 'studi', 'degli', 'della', 'delle', 'dell', 'nazionale', 'ospedale', 'citta', 'provincia', 'regione', 'regionale', 'san', 'santa', 'santo', 'santi', 'centro', 'sanita', 'salute', 'grande']);
const parole = t => new Set(semplice(t).split(' ').filter(p => (p.length > 2 || /^\d$/.test(p)) && !GENERICHE.has(p)));
const stessoEnte = (a, b) => { const x = parole(a); return [...parole(b)].some(p => x.has(p)); };

/**
 * Lo stesso concorso scritto da due fonti: stessa regione, stessi posti, ente riconoscibile e scadenza vicina.
 * Lo stesso ente può rifare un bando con gli stessi posti dopo due mesi (il Pini nel 2026): solo una riapertura può spostarsi di tanto.
 */
export const stesso = (b, t) => b.regione === t.regione && (b.posti === t.posti || (t.revocato && !t.posti)) && stessoEnte(b.ente, t.ente)
  && (t.revocato || Math.abs(giorni(b.scade, t.scade)) <= (t.riaperto || b.riaperto ? 90 : 10));

const codice = (t, usati) => {
  const base = `${semplice(t.ente).replace(/ /g, '-')}-${t.scade.slice(0, 7)}`;
  let c = base;
  for (let i = 2; usati.has(c); i++) c = `${base}-${i}`;
  return c;
};

/**
 * `stato.fonti` ricorda da quale atto viene ogni bando e che cosa diceva l'ultima volta.
 * Un bando aperto non si toglie mai perché una fonte non lo mostra più: solo se è scaduto da un mese o revocato.
 */
export function unisci({ bandi, stato, trovati, scartati = [], oggi }) {
  const nuovi = bandi.map(b => ({ ...b }));
  const fonti = structuredClone(stato.fonti ?? {});
  const novita = [], avvisi = [];
  // Prima gli atti più vecchi: una riapertura viene dopo il bando che riapre.
  for (const t of [...trovati].sort((a, b) => Number(!!a.riaperto) - Number(!!b.riaperto) || Number(!!a.revocato) - Number(!!b.revocato))) {
    const prima = fonti[t.fonte];
    const uguali = t.revocato || (t.scade && t.posti) ? nuovi.filter(x => stesso(x, t)) : [];
    const b = nuovi.find(x => x.id === prima?.id) ?? (uguali.length === 1 ? uguali[0] : undefined);
    if (t.revocato) {
      if (b) { nuovi.splice(nuovi.indexOf(b), 1); novita.push(`${b.ente}: revocato, tolto dall’elenco`); }
      else if (!prima) avvisi.push(`${t.ente}: revoca che non corrisponde a nessun bando (${t.url})`);
      fonti[t.fonte] = { id: prima?.id ?? b?.id ?? null, revocato: true };
      continue;
    }
    // Un atto già letto di un bando tolto non lo fa tornare.
    if (prima && !b) continue;
    if (b) {
      if (prima && prima.scade !== t.scade && t.scade !== b.scade && eGiorno(t.scade)) {
        novita.push(`${b.ente}: scadenza dal ${b.scade} al ${t.scade}`);
        b.scade = t.scade;
        if (t.ora) b.ora = t.ora;
      } else if (!prima && t.riaperto && t.scade > b.scade) {
        novita.push(`${b.ente}: termini riaperti fino al ${t.scade}`);
        Object.assign(b, { scade: t.scade, riaperto: true }, t.ora && { ora: t.ora });
      } else if (t.scade !== b.scade && !(t.riaperto && t.scade < b.scade)) {
        // Fra due fonti in disaccordo si tiene la data che c'era e lo si dice.
        avvisi.push(`${b.ente}: l’elenco dice ${b.scade}, ${t.fonte.split(':')[0]} dice ${t.scade}`);
      }
      if (prima && prima.posti !== t.posti && eQuanti(t.posti) && t.posti !== b.posti) {
        novita.push(`${b.ente}: posti da ${b.posti} a ${t.posti}`);
        b.posti = t.posti;
        // La divisione per azienda non vale più: si rilegge dal bando.
        delete b.sedi;
      }
      if (!b.ora && t.ora) b.ora = t.ora;
      if (!b.domanda && t.domanda) b.domanda = t.domanda;
      if (!b.contratto && t.contratto) b.contratto = t.contratto;
      // Il sito dell'ente vale più dell'atto in Gazzetta.
      if (/gazzettaufficiale/.test(b.url) && !/gazzettaufficiale/.test(t.url)) b.url = t.url;
      fonti[t.fonte] = { id: b.id, scade: t.scade, posti: t.posti, pdf: t.pdf };
      continue;
    }
    const n = { id: '', ente: t.ente, posti: t.posti, regione: t.regione, scade: t.scade, ora: t.ora, riaperto: t.riaperto, contratto: t.contratto, requisiti: [], prove: [], come: [], domanda: t.domanda, url: t.url };
    for (const k of Object.keys(n)) if (n[k] === undefined || n[k] === null) delete n[k];
    if (n.scade && n.scade < oggi) continue;
    if (eGiorno(n.scade)) n.id = codice(n, new Set([...nuovi.map(x => x.id), ...Object.values(fonti).map(x => x.id)]));
    const guai = difetti(n, oggi);
    // Non si segna come letto: domani si riprova, e finché non è a posto resta l'avviso.
    if (guai.length) { avvisi.push(`${t.ente}: non inserito, da controllare ${guai.join(', ')} (${t.url})`); continue; }
    nuovi.push(n);
    fonti[t.fonte] = { id: n.id, scade: t.scade, posti: t.posti, pdf: t.pdf };
    novita.push(`${n.ente}: nuovo, ${n.posti} ${n.posti === 1 ? 'posto' : 'posti'}, scade ${n.scade}`);
  }
  for (const x of scartati.filter(x => x.dubbio)) avvisi.push(`${x.nomeOriginale}: escluso (${x.no}), da controllare: ${x.titolo.slice(0, 160)} (${x.url})`);
  const validi = nuovi.filter(b => giorni(b.scade, oggi) <= 30).sort((a, b) => a.scade.localeCompare(b.scade) || a.ente.localeCompare(b.ente));
  const vivi = new Set(validi.map(b => b.id));
  // Un atto resta 30 giorni in Gazzetta: dopo 120 non serve più ricordarlo.
  for (const [k, f] of Object.entries(fonti)) if (!vivi.has(f.id) && (!f.scade || giorni(f.scade, oggi) > 120) && !f.revocato) delete fonti[k];
  return { bandi: validi, stato: { ...stato, fonti }, novita, avvisi };
}
