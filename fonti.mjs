import { giornoDa, inItalia, nomeEnte, oraDa, postiDa, regioneDa, scadenzaDa, semplice, senzaHtml } from './testo.mjs';

/**
 * Le due fonti ufficiali e nazionali. Ognuna restituisce { trovati, scartati }.
 * Un trovato: { fonte, nomeOriginale, ente, posti, regione, scade, ora, url, domanda, contratto, riaperto, revocato, pdf }.
 * Se una pagina non è più quella che ci si aspetta si dà errore: zero bandi per un sito cambiato non è zero bandi.
 */
export const INPA = 'https://portale.inpa.gov.it';
const GAZZETTA = 'https://www.gazzettaufficiale.it';

/** I portali dove si compila la domanda: gli altri indirizzi sono pagine informative. */
export const PORTALI = /iscrizioneconcorsi|concorsismart|pica\.cineca|concorsi-gru|csselezioni/;

export async function scarica(indirizzo, opzioni = {}, tentativi = 3) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(indirizzo, { ...opzioni, headers: { 'User-Agent': 'Mozilla/5.0', ...opzioni.headers }, signal: AbortSignal.timeout(40_000) });
      if (!r.ok) throw new Error(`risposta ${r.status}`);
      return r;
    } catch (e) {
      if (i >= tentativi) throw new Error(`${new URL(indirizzo).host}: ${e.message}`);
      await new Promise(f => setTimeout(f, i * 2000));
    }
  }
}
/** Poche richieste insieme: sono siti pubblici. */
async function aGruppi(lista, fai, quanti = 4) {
  const esiti = [];
  for (let i = 0; i < lista.length; i += quanti) esiti.push(...await Promise.all(lista.slice(i, i + quanti).map(fai)));
  return esiti;
}

const TSRM = /tecnic\w+ (sanitari\w* )?(di |in )?radiologia|\btsrm\b/;
/** L'ordine professionale ha "tecnici sanitari di radiologia medica" nel nome: non basta per dire che cerca un TSRM. */
const senzaOrdine = t => t.replace(/ordine (dei |tecnici |t s r m |tsrm ).*?(prevenzione|radiologia medica)/g, ' ');
export const perTsrm = t => TSRM.test(senzaOrdine(semplice(t)));

const NO = [
  [/stabilizzazion|precariato|progression\w+ (vertical|tra le aree)|personale interno/, 'riservato al personale interno'],
  [/borsa|borse di studio|tirocin/, 'borsa di studio'], [/lavoro autonomo|libero professional|collaborazione coordinata|volontari per/, 'incarico'],
  [/soli titoli|avviso pubblico|avviso di selezione|avviso aperto|incaric[oh]/, 'avviso o incarico'], [/riservat\w+ (\w+ ){0,8}(categorie protette|disabil\w+|legge 68|l 68)/, 'riservato alle categorie protette'],
  [/diario|graduatoria di merito|calendario delle prove/, 'non è un bando'], [/dirigent\w+ (medic|delle professioni)/, 'dirigente'],
];
/** Perché un avviso non è un concorso pubblico a tempo indeterminato. null: lo è. */
export function perche(testo) {
  const t = semplice(testo);
  if (/\bdeterminato\b/.test(t)) return 'tempo determinato';
  // "posti non coperti con la mobilità" è un concorso: conta che cosa viene prima.
  const mobilita = t.search(/\bmobilita\b/), concorso = t.search(/\bconcors[oi] pubblic/);
  if (mobilita >= 0 && (concorso < 0 || mobilita < concorso)) return 'mobilità';
  return NO.find(([r]) => r.test(t))?.[1] ?? (/concors/.test(t) ? null : 'non è un concorso');
}
/** Un escluso che però si presenta come concorso pubblico da TSRM: lo guarda una persona. */
export const dubbio = (testo, no) => no !== 'altra professione' && /\bconcors[oi] pubblic/.test(semplice(testo)) && !/^(mobilita|diario)/.test(semplice(testo));
const contrattoDa = t => (/indeterminato/i.test(t) ? 'Tempo indeterminato' : undefined);

/* ---------- inPA ---------- */

export function leggiInpa(c) {
  const titolo = senzaHtml(c.titolo ?? ''), testo = `${titolo} ${senzaHtml(c.descrizione ?? '')} ${c.figuraRicercata ?? ''}`;
  const nomeOriginale = (c.entiRiferimento ?? []).join(' ');
  const base = { fonte: `inpa:${c.id}`, titolo, nomeOriginale };
  if (/^ordine dei tecnici/.test(semplice(nomeOriginale)) || !perTsrm(testo)) return { ...base, no: 'altra professione' };
  const no = perche(titolo);
  if (no) return { ...base, no, dubbio: dubbio(titolo, no), url: `https://www.inpa.gov.it/bandi-e-avvisi/dettaglio-bando-avviso/?concorso_id=${c.id}` };
  const quando = inItalia(c.dataScadenza);
  return {
    ...base, ente: nomeEnte(nomeOriginale), posti: postiDa(titolo) ?? c.numPosti, scade: quando?.giorno, ora: quando?.ora,
    regione: regioneDa((c.sedi ?? []).join(' ')) ?? regioneDa(nomeOriginale), contratto: contrattoDa(testo),
    riaperto: /riapertura/i.test(titolo) || undefined,
    url: `https://www.inpa.gov.it/bandi-e-avvisi/dettaglio-bando-avviso/?concorso_id=${c.id}`,
  };
}

async function cercaInpa(text) {
  const corpo = { text, categoriaId: null, regioneId: null, status: ['OPEN'], settoreId: null, provinciaCodice: null, dateFrom: null, dateTo: null, livelliAnzianitaIds: null, tipoImpiegoId: null, salaryMin: null, salaryMax: null, enteRiferimentoName: '' };
  const tutti = [];
  for (let pagina = 0; pagina < 10; pagina++) {
    const d = await (await scarica(`${INPA}/concorsi-smart/api/concorso-public-area/search-better?page=${pagina}&size=50`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) })).json();
    if (!Array.isArray(d.content) || typeof d.totalElements !== 'number') throw new Error('inPA: la risposta ha cambiato forma');
    tutti.push(...d.content);
    if (d.last !== false) break;
  }
  return tutti;
}

export async function daInpa() {
  const liste = await Promise.all(['radiologia medica', 'tecnico radiologia', 'TSRM'].map(cercaInpa));
  // La ricerca di controllo dice se inPA funziona anche nei giorni in cui non c'è nessun bando da TSRM.
  if (!liste.flat().length && !(await cercaInpa('infermiere')).length) throw new Error('inPA: non trova nessun concorso');
  const letti = [...new Map(liste.flat().map(c => [c.id, c])).values()].map(leggiInpa);
  const trovati = await aGruppi(letti.filter(x => !x.no), async x => {
    // I dettagli migliorano il risultato, ma se mancano il bando resta valido.
    try {
      const d = await (await scarica(`${INPA}/concorsi-smart/api/concorso-public-area/${x.fonte.slice(5)}`)).json();
      const sicuro = u => (typeof u === 'string' && u.startsWith('https://') ? u : undefined);
      const pagina = sicuro(d.linkSitoPA), portale = sicuro(d.linkReindirizzamento);
      const bando = (d.allegati ?? []).find(a => a.tipo === 'BANDO_CONCORSO') ?? d.allegati?.[0];
      return { ...x, url: pagina ?? x.url, domanda: portale && PORTALI.test(portale) ? portale : undefined, pdf: bando && `${INPA}/api/media/${bando.mediaId}` };
    } catch { return x; }
  });
  return { trovati, scartati: letti.filter(x => x.no) };
}

/* ---------- Gazzetta Ufficiale, 4ª serie speciale ---------- */

/** Alla prima visita il sito aggiunge un codice di sessione all'indirizzo: si toglie. */
const collegamento = h => GAZZETTA + h.replace(/&amp;/g, '&').replace(/;jsessionid=[^?]*/i, '');

/** Gli atti dell'indice di un numero, nell'ordine della pagina: ente, tipo, scadenza e titolo. */
export function leggiIndice(pagina) {
  const atti = [];
  let ente = '';
  for (const pezzo of pagina.split(/<span class="(?=emettitore|risultato)/).slice(1)) {
    if (pezzo.startsWith('emettitore')) { ente = senzaHtml(pezzo.slice(pezzo.indexOf('>') + 1).split('</span>')[0]); continue; }
    const link = [...pezzo.matchAll(/<a href="([^"]*caricaDettaglioAtto[^"]*)"[^>]*>([\s\S]*?)<\/a>/g)];
    if (link.length < 2) continue;
    const indirizzo = collegamento(link[0][1]), testata = senzaHtml(link[0][2]);
    atti.push({
      ente, indirizzo, tipo: testata.split(' ')[0].toUpperCase(), titolo: senzaHtml(link[1][2]).replace(/\s*\(\w{6,10}\).*$/, ''),
      codice: indirizzo.match(/codiceRedazionale=(\w+)/)?.[1], pubblicato: indirizzo.match(/dataPubblicazioneGazzetta=([\d-]+)/)?.[1], scade: /scad/.test(testata) ? giornoDa(testata) : null,
    });
  }
  return atti;
}

const CUMULATIVO = /(var[ie]|divers[ie]|piu) (profil|qualific|figur|post)|profili professionali|plurim|personale del comparto/;
const RIAPRE = /riapertura|proroga|riaprono/, REVOCA = /revoca|annullament/;
/** Quali atti vale la pena di aprire: quelli da TSRM e quelli cumulativi, dove la professione è solo nel testo. */
export function daAprire(a) {
  const t = semplice(a.titolo);
  if (!/^(CONCORSO|RETTIFICA|PROROGA|RIAPERTURA|REVOCA|ANNULLAMENTO)/.test(a.tipo)) return false;
  return perTsrm(a.titolo) || (CUMULATIVO.test(t) && !/^ordine/.test(semplice(a.ente)) && !/dirigenz|ricercator|professor/.test(t));
}

export function leggiAtto(a, articolo) {
  const base = { fonte: `gu:${a.codice}`, titolo: a.titolo, nomeOriginale: a.ente };
  const t = semplice(a.titolo);
  if (!perTsrm(a.titolo) && !perTsrm(articolo)) return { ...base, no: 'altra professione' };
  const no = perche(a.titolo);
  if (no) return { ...base, no, dubbio: dubbio(a.titolo, no), url: a.indirizzo };
  const revocato = REVOCA.test(t) || undefined, riaperto = RIAPRE.test(t) || undefined;
  if (a.tipo === 'RETTIFICA' && !revocato && !riaperto) return { ...base, no: 'rettifica senza nuova scadenza', dubbio: true, url: a.indirizzo };
  return {
    ...base, revocato, riaperto, ente: nomeEnte(a.ente), posti: postiDa(a.titolo) ?? postiDa(articolo), regione: regioneDa(a.ente),
    scade: a.scade ?? scadenzaDa(articolo, a.pubblicato), ora: oraDa(articolo), contratto: contrattoDa(`${a.titolo} ${articolo}`), url: a.indirizzo, articolo,
  };
}

export async function daGazzetta() {
  const elenco = await (await scarica(`${GAZZETTA}/30giorni/concorsi`)).text();
  const numeri = [...new Set([...elenco.matchAll(/href="([^"]*concorsi\/caricaDettaglio(?:;[^"?]*)?\?[^"]*)"/g)].map(m => collegamento(m[1])))];
  if (!numeri.length) throw new Error('Gazzetta: non trovo i numeri degli ultimi 30 giorni');
  const atti = (await aGruppi(numeri, async u => {
    const l = leggiIndice(await (await scarica(u)).text());
    if (l.length < 10) throw new Error(`Gazzetta: indice illeggibile (${u.match(/Gazzetta=([\d-]+)/)?.[1]})`);
    return l;
  })).flat();
  if (!atti.some(a => a.scade)) throw new Error('Gazzetta: non trovo le scadenze');
  const letti = await aGruppi(atti.filter(daAprire), async a => {
    const u = `${GAZZETTA}/atto/concorsi/caricaArticoloDefault/originario?atto.dataPubblicazioneGazzetta=${a.pubblicato}&atto.codiceRedazionale=${a.codice}&atto.tipoProvvedimento=${a.tipo}`;
    return leggiAtto(a, senzaHtml(await (await scarica(u)).text()));
  });
  return { trovati: letti.filter(x => !x.no), scartati: letti.filter(x => x.no), atti: atti.length };
}
