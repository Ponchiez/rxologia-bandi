# Aggiornamento dei bandi

Concorsi pubblici per tecnici sanitari di radiologia medica (TSRM). L'elenco è in `bandi.json`. Fa sempre fede il bando ufficiale.

- Ogni mattina GitHub Actions lancia `aggiorna.mjs`: il controllo risulta fallito, con un'email, solo quando c'è un avviso nuovo.
- Dopo, da un computer, `leggi.sh` fa leggere a Claude i bandi nuovi e rimanda l'elenco.

| Comando | Che cosa fa |
|---|---|
| `node aggiorna.mjs --elenco bandi.json --stato stato.json` | Cerca i bandi su inPA e in Gazzetta Ufficiale (ultimi 30 giorni) e aggiorna nuovi bandi, scadenze, proroghe, posti e revoche. Circa 1 secondo. Con `--prova` non scrive niente. |
| `node dettagli.mjs --elenco bandi.json --stato stato.json` | Per i bandi nuovi fa leggere a Claude il testo ufficiale e aggiunge requisiti, prove, tassa e riserve. Serve il comando `claude` con l'accesso già fatto e `pdftotext`. Circa 1-2 minuti. |
| `node --test prove/*.test.mjs` | Prove, senza rete. |

`aggiorna.mjs` esce con 0 (tutto a posto), 2 (c'è un avviso nuovo) o 1 (non ha potuto aggiornare: l'elenco è rimasto quello di prima).

## Regole

- Entrano solo i concorsi pubblici a tempo indeterminato da TSRM. Fuori mobilità, tempo determinato, avvisi, incarichi, stabilizzazioni, borse e posti presso gli Ordini. Un escluso che si presenta come "concorso pubblico" produce un avviso.
- Scadenza e posti vengono da inPA e Gazzetta, mai da Claude. Se due fonti non sono d'accordo resta il dato che c'era, con un avviso.
- Claude deve copiare le frasi da cui prende ogni dato: il programma le cerca nel testo e controlla i numeri. Quello che non torna non entra e l'app rimanda al bando ufficiale. **Questo controllo non vede le omissioni**, per esempio un titolo di studio in più che il bando accetta.
- Un bando già nell'elenco non si toglie perché una fonte non lo mostra più: resta fino a 30 giorni dopo la scadenza, o finché non è revocato.
- Una fonte che non risponde o che ha cambiato forma è un errore con avviso, non "zero bandi". "Aggiornato al" avanza solo se hanno risposto tutte.
- Ogni avviso si segnala una volta sola.

## Che cosa può sfuggire

- Un ente che non pubblica né su inPA né in Gazzetta con un titolo riconoscibile.
- Un bando il cui PDF è una scansione senza testo: restano i dati di base.
- Se il programma sta fermo per più di 30 giorni, gli atti usciti nel frattempo solo in Gazzetta.
