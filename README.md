# StudySnap — Browser Extension

Screenshot → PDF → Riassunto AI per studenti universitari.

---

## Installazione (Chrome / Chromium)

1. **Scarica e decomprimi** `StudySnap.zip`
2. Apri Chrome e vai a `chrome://extensions`
3. Attiva **Modalità sviluppatore** (toggle in alto a destra)
4. Clicca **"Carica estensione non pacchettizzata"**
5. Seleziona la cartella `StudySnap` (quella con `manifest.json` dentro)
6. L'icona 📷 apparirà nella toolbar

---

## Configurazione (30 secondi)

1. Clicca sull'icona StudySnap → ingranaggio ⚙️
2. Incolla la tua **API key OpenAI** (formato `sk-...`)
   - Ottienila su: https://platform.openai.com/api-keys
3. Scegli il modello (GPT-4o raccomandato), lingua e materia
4. Clicca **Salva impostazioni**

---

## Come si usa

### Catturare screenshot
- **Schermata intera**: clic su "Cattura screenshot" — cattura il viewport corrente
- **Selezione**: attiva "Selezione", poi trascina sulla pagina per ritagliare l'area

### Esportare
- **Scarica PDF**: genera un PDF con tutti gli screenshot raccolti (copertina nera + ogni screen su pagina A4)
- **Riassumi con AI**: sceglie lo stile di riassunto, invia le immagini a ChatGPT, scarica il PDF finale con il testo

### Stili di riassunto disponibili
| Stile | Descrizione |
|-------|-------------|
| 📋 Schematico | Titoli, bullet, tabelle — massima scansionabilità |
| 📝 Discorsivo | Paragrafi fluidi, stile libro universitario |
| ⚡ Flashcard | Domanda → Risposta per il ripasso attivo |
| 🗺 Mappa mentale | Struttura gerarchica ad albero testuale |
| 🎯 Slide-style | Titolo + 3-5 bullet, pronto per presentazioni |
| ✏️ Personalizzato | Scrivi il tuo formato preferito |

---

## Costi API
- GPT-4o: ~$0.01–0.05 per sessione tipica (dipende dal numero di screenshot)
- GPT-4o mini: ~$0.001–0.005 (più economico, qualità leggermente inferiore)

---

## Note
- Gli screenshot sono salvati **solo in memoria** — vengono persi alla chiusura del tab
- La API key è salvata localmente nel browser (non trasmessa altrove)
- Funziona su qualsiasi sito web, PDF online, slide, libri digitali
