/**
 * Aggiorna l'elenco dei bandi: node aggiorna.mjs --elenco bandi.json --stato stato.json
 * Con --prova dice che cosa cambierebbe e non scrive niente.
 * Esce con 0 se è tutto a posto, 2 se c'è un avviso nuovo da leggere, 1 se non ha potuto aggiornare.
 */
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { daGazzetta, daInpa, scarica } from './fonti.mjs';
import { inItalia } from './testo.mjs';
import { difetti, unisci } from './unisci.mjs';

const leggi = (f, vuoto) => (existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : vuoto);
/** Prima un file accanto e poi il cambio di nome: se si interrompe a metà resta quello di prima. */
export function scrivi(f, dati) { writeFileSync(`${f}.nuovo`, `${JSON.stringify(dati, null, 1)}\n`); renameSync(`${f}.nuovo`, f); }

/** Solo le pagine che non esistono più: un sito lento o che rifiuta i programmi non è un indirizzo sbagliato. */
async function rotto(indirizzo) {
  try { await scarica(indirizzo, {}, 1); return false; } catch (e) { return /risposta (404|410)/.test(e.message); }
}

/** La Gazzetta ogni tanto risponde con una pagina vuota: si riprova dopo un po' prima di dare l'avviso. */
async function conPazienza(leggiFonte, pause) {
  for (const p of pause) { try { return await leggiFonte(); } catch { await new Promise(f => setTimeout(f, p * 1000)); } }
  return leggiFonte();
}

export async function aggiorna({ elenco, stato, oggi, fonti = { inPA: daInpa, Gazzetta: daGazzetta }, controllaLink = rotto, pause = [20, 60] }) {
  const nomi = Object.keys(fonti);
  const esiti = await Promise.allSettled(nomi.map(n => conPazienza(fonti[n], pause)));
  const avvisi = esiti.flatMap((e, i) => (e.status === 'rejected' ? [`${nomi[i]} non si legge: ${e.reason.message}`] : []));
  const buoni = esiti.filter(e => e.status === 'fulfilled').map(e => e.value);
  if (!buoni.length) return { elenco, stato, novita: [], avvisi, fermo: true };

  const r = unisci({ bandi: elenco.bandi, stato, trovati: buoni.flatMap(x => x.trovati), scartati: buoni.flatMap(x => x.scartati), oggi });
  avvisi.push(...r.avvisi);
  const guasti = r.bandi.flatMap(b => { const d = difetti(b); return d.length ? [`${b.ente}: ${d.join(', ')}`] : []; });
  if (guasti.length) return { elenco, stato, novita: [], avvisi: [...avvisi, ...guasti.map(g => `Elenco non aggiornato. ${g}`)], fermo: true };

  const aperti = r.bandi.filter(b => b.scade >= oggi);
  const link = [...new Set(aperti.flatMap(b => [b.url, b.domanda].filter(Boolean)))];
  const rotti = new Set((await Promise.all(link.map(async u => ((await controllaLink(u)) ? u : null)))).filter(Boolean));
  for (const b of aperti) for (const u of new Set([b.url, b.domanda])) if (rotti.has(u)) avvisi.push(`${b.ente}: la pagina non esiste più (${u})`);

  // "Aggiornato al" è vero solo se hanno risposto tutte le fonti.
  const aggiornati = avvisi.some(a => / non si legge: /.test(a)) ? elenco.aggiornati : oggi;
  return { elenco: { versione: 1, aggiornati, bandi: r.bandi }, stato: r.stato, novita: r.novita, avvisi, fermo: false };
}

if (import.meta.main ?? process.argv[1]?.endsWith('/aggiorna.mjs')) {
  const { values: v } = parseArgs({ options: { elenco: { type: 'string' }, stato: { type: 'string' }, prova: { type: 'boolean' } } });
  if (!v.elenco || !v.stato) { console.error('Servono --elenco e --stato'); process.exit(1); }
  const oggi = inItalia(Date.now()).giorno;
  const vecchio = leggi(v.stato, {});
  const r = await aggiorna({ elenco: leggi(v.elenco, { versione: 1, aggiornati: oggi, bandi: [] }), stato: vecchio, oggi });
  // Ogni avviso si segnala una volta sola, finché resta uguale.
  const nuovi = r.avvisi.filter(a => !(vecchio.avvisi ?? []).includes(a));
  if (!v.prova) { if (!r.fermo) scrivi(v.elenco, r.elenco); scrivi(v.stato, { ...r.stato, avvisi: r.avvisi }); }
  console.log(`${r.elenco.bandi.filter(b => b.scade >= oggi).length} bandi aperti, aggiornati al ${r.elenco.aggiornati}`);
  for (const n of r.novita) console.log(`+ ${n}`);
  for (const a of r.avvisi) console.log(`${nuovi.includes(a) ? 'AVVISO' : 'già detto'}: ${a}`);
  process.exit(r.fermo ? 1 : nuovi.length ? 2 : 0);
}
