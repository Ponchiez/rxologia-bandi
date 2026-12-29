import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { aggiorna } from '../aggiorna.mjs';
import { campi, daLeggere, provata } from '../dettagli.mjs';
import { daAprire, daGazzetta, daInpa, leggiAtto, leggiIndice, leggiInpa, perche, perTsrm } from '../fonti.mjs';
import { giornoDa, inItalia, nomeEnte, numero, oraDa, postiDa, regioneDa, scadenzaDa } from '../testo.mjs';
import { difetti, unisci } from '../unisci.mjs';

const OGGI = '2026-12-29';
const elencoVero = JSON.parse(readFileSync(new URL('esempio.json', import.meta.url), 'utf8'));
const trovato = (cambio = {}) => ({ fonte: 'inpa:1', ente: 'ASL Lecce', nomeOriginale: 'Azienda Sanitaria Locale di Lecce', posti: 4, regione: 'Puglia', scade: '2027-01-20', ora: '12:00', contratto: 'Tempo indeterminato', url: 'https://www.asl.lecce.it/x', ...cambio });
const uno = (t, prima = { bandi: [], stato: {} }, oggi = OGGI, scartati = []) => unisci({ ...prima, trovati: [].concat(t), scartati, oggi });

test('numeri in lettere: tutti da 1 a 999', () => {
  const u = ['', 'uno', 'due', 'tre', 'quattro', 'cinque', 'sei', 'sette', 'otto', 'nove', 'dieci', 'undici', 'dodici', 'tredici', 'quattordici', 'quindici', 'sedici', 'diciassette', 'diciotto', 'diciannove'];
  const d = ['', '', 'venti', 'trenta', 'quaranta', 'cinquanta', 'sessanta', 'settanta', 'ottanta', 'novanta'];
  const sotto = n => (n < 20 ? u[n] : (/^[18]$/.test(n % 10) ? d[Math.floor(n / 10)].slice(0, -1) : d[Math.floor(n / 10)]) + u[n % 10]);
  for (let n = 1; n < 1000; n++) {
    const c = Math.floor(n / 100), r = n % 100;
    const s = (c ? (c > 1 ? u[c] : '') + 'cento' : '') + sotto(r);
    assert.equal(numero(s), n, s);
    if (c && r >= 80 && r < 90) assert.equal(numero(s.replace('centoott', 'centott')), n, s);
  }
  assert.equal(numero("ventitre'"), 23);
  for (const x of ['posti', 'centro', 'seicento posti di', 'unita', 'sessione', '']) assert.equal(numero(x), null, x);
});

test('posti: quelli da TSRM, anche in un bando con più professioni', () => {
  assert.equal(postiDa("copertura di ventitre' posti di tecnico sanitario di radiologia medica"), 23);
  assert.equal(postiDa('tredici posti di infermiere pediatrico; trenta posti di tecnico sanitario di laboratorio biomedico; quattordici posti di tecnico sanitario di radiologia medica; due posti di podologo'), 14);
  assert.equal(postiDa('N. 26 POSTI DI TECNICO SANITARIO DI RADIOLOGIA MEDICA'), 26);
  assert.equal(postiDa('n. 1 posto di Collaboratore professionale sanitario - Tecnico sanitario di radiologia medica'), 1);
  assert.equal(postiDa('due posti di infermiere'), null);
});

test('date e ore italiane, con ora solare e legale', () => {
  assert.deepEqual(inItalia('2027-01-10T22:59:00Z'), { giorno: '2027-01-10', ora: '23:59' });
  assert.deepEqual(inItalia('2026-07-10T21:59:00Z'), { giorno: '2026-07-10', ora: '23:59' });
  assert.deepEqual(inItalia('2027-01-10T23:00:00Z'), { giorno: '2027-01-10', ora: '23:59' });
  assert.equal(inItalia('presto'), null);
  assert.equal(giornoDa('(scad. 14 gennaio 2027)'), '2027-01-14');
  assert.equal(scadenzaDa('entro il trentesimo giorno successivo alla data di pubblicazione', '2026-12-15'), '2027-01-14');
  assert.equal(scadenzaDa('senza termine', '2026-12-15'), null);
  assert.equal(oraDa('scade alle ore 18,00 del trentesimo giorno'), '18:00');
  assert.equal(oraDa('Per informazioni telefonare dalle ore 9,00 alle ore 12,00'), undefined);
});

test('regione e nome dell’ente', () => {
  for (const [t, r] of [['Azienda Zero di Padova', 'Veneto'], ['AZIENDA SANITARIA ZERO DI TORINO', 'Piemonte'], ['aziende della regione Friuli-Venezia Giulia', 'Friuli Venezia Giulia'], ['AZIENDA USL DELLA ROMAGNA', 'Emilia-Romagna'], ['ASL Roma 1', 'Lazio'], ['Ente senza luogo', null]]) assert.equal(regioneDa(t), r, t);
  for (const [t, n] of [['AZIENDA SOCIO SANITARIA TERRITORIALE DI MANTOVA', 'ASST Mantova'], ["AZIENDA UNITA' SANITARIA LOCALE DELLA ROMAGNA", 'AUSL Romagna'], ['AZIENDA ZERO DI PADOVA', 'Azienda Zero Veneto'], ["Universita' Degli Studi G. d'Annunzio di Chieti", 'Università G. d’Annunzio di Chieti']]) assert.equal(nomeEnte(t), n);
});

test('entrano solo i concorsi pubblici a tempo indeterminato', () => {
  assert.equal(perche('Concorso pubblico, per titoli ed esami, a tempo indeterminato'), null);
  assert.equal(perche('Concorso pubblico per 26 posti non coperti con contestuale avviso di mobilità'), null);
  assert.equal(perche('Concorso pubblico per 5 posti, con riserva per le categorie protette'), null);
  for (const t of ['Avviso di mobilità volontaria', 'Avviso pubblico per incarico a tempo determinato', 'Stabilizzazione del personale precario', 'Avviso per soli titoli', 'Concorso pubblico riservato ai disabili legge 68/1999', 'Conferimento di borsa di studio']) assert.ok(perche(t), t);
  assert.ok(!perTsrm("un posto di assistente presso l'Ordine dei tecnici sanitari di radiologia medica e delle professioni sanitarie tecniche, della riabilitazione e della prevenzione"));
  const ordine = leggiInpa({ id: 'x', titolo: 'CONCORSO PUBBLICO PER 1 POSTO', descrizione: 'tecnico radiologia', entiRiferimento: ['Ordine dei Tecnici Sanitari di Radiologia Medica'] });
  assert.equal(ordine.no, 'altra professione');
});

const atto = (ente, cod, testata, titolo) => `<span class="emettitore">${ente}</span><span class="risultato"><a href="/atto/concorsi/caricaDettaglioAtto/originario?atto.dataPubblicazioneGazzetta=2026-12-15&amp;atto.codiceRedazionale=${cod}"><span class="data">${testata}</span></a> <a href="/atto/concorsi/caricaDettaglioAtto/originario?atto.dataPubblicazioneGazzetta=2026-12-15&amp;atto.codiceRedazionale=${cod}">${titolo} (${cod}) (GU n.96)</a></span>`;
test('Gazzetta: indice, riaperture, bandi cumulativi, revoche', () => {
  const [a, b, c, d] = leggiIndice(atto('AZIENDA ZERO DI PADOVA', '26E06969', 'CONCORSO <font>(scad. 14 gennaio 2027)</font>', "Concorso pubblico per la copertura di ventitre' posti di tecnico sanitario di radiologia medica")
    + atto('AZIENDA SANITARIA ZERO DI TORINO', '26E06861', 'RETTIFICA', 'Riapertura dei termini del concorso pubblico per cinquantanove posti di tecnico sanitario di radiologia medica')
    + atto('ASL DI LECCE', '26E00001', 'CONCORSO (scad. 14 gennaio 2027)', 'Concorsi pubblici per venti posti di vari profili professionali')
    + atto('ASL DI LECCE', '26E00002', 'DIARIO', 'Diario delle prove di tecnico sanitario di radiologia medica'));
  assert.deepEqual([a.ente, a.scade, a.codice, a.tipo], ['AZIENDA ZERO DI PADOVA', '2027-01-14', '26E06969', 'CONCORSO']);
  assert.deepEqual([a, b, c, d].map(daAprire), [true, true, true, false]);
  assert.deepEqual([leggiAtto(a, 'entro le ore 18,00').posti, leggiAtto(a, 'scade alle ore 18,00').ora], [23, '18:00']);
  const r = leggiAtto(b, 'scade il trentesimo giorno successivo alla pubblicazione');
  assert.deepEqual([r.riaperto, r.scade, r.regione], [true, '2027-01-14', 'Piemonte']);
  assert.equal(leggiAtto(c, 'due posti di infermiere').no, 'altra professione');
  assert.equal(leggiAtto(c, 'due posti di infermiere; tre posti di tecnico sanitario di radiologia medica').posti, 3);
  assert.ok(leggiAtto({ ...b, titolo: 'Rettifica del concorso pubblico per un posto di tecnico sanitario di radiologia medica' }, '').dubbio);
  assert.ok(leggiAtto({ ...b, titolo: 'Revoca del concorso pubblico per un posto di tecnico sanitario di radiologia medica' }, '').revocato);
});

test('un bando nuovo entra con i dati di base', () => {
  const r = uno(trovato());
  assert.deepEqual([r.bandi.length, r.bandi[0].id, r.avvisi], [1, 'asl-lecce-2027-01', []]);
  assert.deepEqual(difetti(r.bandi[0], OGGI), []);
  assert.deepEqual(uno(trovato(), r).novita, [], 'il giorno dopo non cambia niente');
});

test('lo stesso bando da due fonti è uno; due bandi diversi restano due', () => {
  assert.equal(uno([trovato(), trovato({ fonte: 'gu:1', ente: 'ASL di Lecce' })]).bandi.length, 1);
  assert.equal(uno([trovato(), trovato({ fonte: 'gu:1', posti: 5 })]).bandi.length, 2);
  assert.equal(uno([trovato(), trovato({ fonte: 'gu:1', ente: 'ASL Foggia' })]).bandi.length, 2);
  assert.equal(uno([trovato(), trovato({ fonte: 'inpa:2', scade: '2027-03-20' })]).bandi.length, 2, 'un nuovo concorso dello stesso ente');
});

test('proroghe, posti, riaperture e revoche; i dettagli restano', () => {
  const p = uno(trovato());
  p.bandi[0] = { ...p.bandi[0], requisiti: ['Laurea'], sedi: [['A', 3], ['B', 1]] };
  let r = uno(trovato({ scade: '2027-02-10', ora: '23:59' }), p);
  assert.deepEqual([r.bandi[0].scade, r.bandi[0].ora, r.bandi[0].requisiti, r.bandi[0].id], ['2027-02-10', '23:59', ['Laurea'], 'asl-lecce-2027-01']);
  r = uno(trovato({ posti: 6 }), p);
  assert.deepEqual([r.bandi[0].posti, r.bandi[0].sedi], [6, undefined]);
  r = uno(trovato({ fonte: 'gu:2', scade: '2027-02-20', riaperto: true }), p);
  assert.deepEqual([r.bandi.length, r.bandi[0].scade, r.bandi[0].riaperto], [1, '2027-02-20', true]);
  r = uno([trovato(), trovato({ fonte: 'gu:3', posti: null, scade: null, revocato: true })], p);
  assert.equal(r.bandi.length, 0);
  assert.equal(uno([trovato(), trovato({ fonte: 'gu:3', posti: null, scade: null, revocato: true })], r).bandi.length, 0, 'un bando revocato non torna');
});

test('un bando che sparisce dalle fonti resta fino a un mese dopo la scadenza', () => {
  const p = uno(trovato());
  assert.equal(uno([], p).bandi.length, 1);
  assert.equal(uno([], p, '2027-02-15').bandi.length, 1);
  assert.equal(uno([], p, '2027-03-15').bandi.length, 0);
});

test('i dati sbagliati non entrano e producono un avviso', () => {
  for (const g of [{ posti: 0 }, { posti: null }, { posti: 4000 }, { scade: null }, { scade: '2027-02-30' }, { scade: '2040-12-31' }, { regione: null }, { url: 'http://x.it' }, { ora: '25:00' }]) {
    const r = uno(trovato(g));
    assert.deepEqual([r.bandi.length, r.avvisi.length], [0, 1], JSON.stringify(g));
  }
  assert.equal(uno([], undefined, OGGI, [{ dubbio: true, no: 'avviso o incarico', nomeOriginale: 'ASL', titolo: 'Concorso pubblico', url: 'https://x.it' }]).avvisi.length, 1);
});

const va = async () => ({ trovati: [], scartati: [] }), rotta = async () => { throw new Error('risposta 503'); };
const prova = (fonti, elenco = elencoVero, altro = {}) => aggiorna({ elenco, stato: {}, oggi: '2026-12-30', fonti, controllaLink: async () => false, pause: [0], ...altro });
test('siti fermi: l’elenco resta e l’avviso dice quale', async () => {
  let r = await prova({ inPA: rotta, Gazzetta: rotta });
  assert.ok(r.fermo); assert.equal(r.elenco, elencoVero); assert.equal(r.avvisi.length, 2);
  r = await prova({ inPA: rotta, Gazzetta: async () => ({ trovati: [trovato()], scartati: [] }) });
  assert.deepEqual([r.fermo, r.elenco.bandi.length, r.elenco.aggiornati], [false, 8, '2026-12-29']);
  assert.match(r.avvisi[0], /^inPA non si legge/);
  r = await prova({ inPA: va, Gazzetta: va });
  assert.deepEqual([r.elenco.aggiornati, r.avvisi, r.elenco.bandi.length], ['2026-12-30', [], 7]);
});

test('un intoppo di un momento non è un avviso', async () => {
  let giri = 0;
  const r = await prova({ Gazzetta: async () => { if (!giri++) throw new Error('pagina vuota'); return va(); } });
  assert.deepEqual([r.avvisi, giri], [[], 2]);
});

test('un elenco rovinato non si pubblica; un indirizzo sparito si segnala', async () => {
  const rovinato = { ...elencoVero, bandi: [{ ...elencoVero.bandi[0], sedi: [['ASL Sassari', 3]] }] };
  const r = await prova({ inPA: va }, rovinato);
  assert.ok(r.fermo); assert.equal(r.elenco, rovinato); assert.match(r.avvisi[0], /non tornano/);
  const l = await prova({ inPA: va }, elencoVero, { controllaLink: async u => u === elencoVero.bandi[0].url });
  assert.deepEqual([l.fermo, l.avvisi.length], [false, 1]);
  for (const b of elencoVero.bandi) assert.deepEqual(difetti(b), []);
});

test('pagine cambiate o vuote: errore, mai "zero bandi"', async t => {
  const vera = globalThis.fetch, orologio = globalThis.setTimeout;
  t.after(() => { globalThis.fetch = vera; globalThis.setTimeout = orologio; });
  globalThis.setTimeout = f => orologio(f, 0);
  const risposta = (corpo, stato = 200) => async () => new Response(corpo, { status: stato });
  for (const f of [risposta('<html>manutenzione</html>'), risposta('{"content":[],"totalElements":0,"last":true}'), risposta('{}'), risposta('', 500), async () => { throw new TypeError('fetch failed'); }]) {
    globalThis.fetch = f;
    await assert.rejects(daInpa()); await assert.rejects(daGazzetta());
  }
  globalThis.fetch = async u => new Response(/30giorni/.test(u) ? '<a href="/gazzetta/concorsi/caricaDettaglio;jsessionid=ab?dataPubblicazioneGazzetta=2026-12-15&amp;x=1">' : '<p>altro</p>');
  await assert.rejects(daGazzetta(), /indice illeggibile/);
});

const BANDO = 'La prova scritta si intende superata con un punteggio di almeno 21/30. La prova pratica con almeno quattordici punti su venti (20). Il contributo di partecipazione è di euro 10,00 da versare con pagoPA. Le domande scadono alle ore 24.00. Portale: https://asl.iscrizioneconcorsi.it/ per tutti.';
const v = (testo, ...citazioni) => ({ testo, citazioni });
test('dettagli: entra solo ciò che si ritrova nel testo del bando', () => {
  assert.ok(provata(v('Tassa di 10 €, con pagoPA.', 'contributo di partecipazione è di euro 10,00 da versare con pagoPA'), BANDO));
  assert.ok(!provata(v('Tassa di 15 €.', 'contributo di partecipazione è di euro 10,00'), BANDO), 'numero diverso');
  assert.ok(!provata(v('Tassa di 15 €.', 'contributo di partecipazione è di euro 15,00'), BANDO), 'frase inventata');
  assert.ok(!provata(v('Tassa di 10 €.'), BANDO), 'nessuna frase');
  assert.ok(provata({ nome: 'Pratica', minimo: '14 su 20', citazioni: ['prova pratica con almeno quattordici punti su venti'] }, BANDO));
  assert.ok(!provata(v('Laurea, o titolo equipollente', 'prova scritta si intende superata'), BANDO), 'equipollente non è nel bando');
  const b = uno(trovato({ ora: undefined })).bandi[0];
  assert.match(campi({ riserva: [v('Sono riservati 5 posti alle Forze Armate.', 'prova scritta si intende superata')] }, BANDO, b).bando.riserva, /^Alcuni posti sono riservati/);
  const scritta = { nome: 'Scritta', minimo: '21 su 30', citazioni: ['punteggio di almeno 21/30'] };
  const r = campi({ requisiti: [], prove: [scritta], come: [v('Tassa di 10 €.', 'è di euro 10,00 da versare')], sedi: [{ nome: 'A', posti: 9, citazioni: ['x'] }], ora: [v('23:59', 'scadono alle ore 24.00')], portale: [v('https://asl.iscrizioneconcorsi.it/')] }, BANDO, b);
  assert.deepEqual([r.bando.prove, r.bando.ora, r.bando.domanda, r.bando.sedi, r.bando.posti, r.bando.scade, r.persi], [[['Scritta', '21 su 30']], '23:59', 'https://asl.iscrizioneconcorsi.it/', undefined, 4, '2027-01-20', ['sedi']]);
  assert.deepEqual(campi({ prove: [scritta, { nome: 'Orale', minimo: '30 su 40', citazioni: ['prova orale con almeno 30/40'] }] }, BANDO, b).bando.prove, [], 'una prova inventata toglie tutto l’elenco');
  assert.equal(campi({ portale: [v('https://truffa.it/')] }, BANDO, b).bando.domanda, undefined);
});

test('dettagli: si leggono solo i bandi aperti e incompleti, per tre giorni', () => {
  const l = { bandi: [...elencoVero.bandi, ...uno(trovato()).bandi] }, id = 'asl-lecce-2027-01';
  assert.deepEqual(daLeggere(l, {}, OGGI).map(b => b.id), [id]);
  assert.equal(daLeggere(l, { dettagli: { [id]: { tentativi: 3 } } }, OGGI).length, 0);
  assert.equal(daLeggere(l, {}, '2027-06-01').length, 0);
});

test('l’elenco pubblicato è valido', () => {
  const l = JSON.parse(readFileSync(new URL('../bandi.json', import.meta.url), 'utf8'));
  assert.equal(l.versione, 1);
  assert.equal(new Set(l.bandi.map(b => b.id)).size, l.bandi.length);
  for (const b of l.bandi) assert.deepEqual(difetti(b), [], b.id);
});
