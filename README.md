# Battimani

Allenatore di ritmo in React, senza server. Impostazioni e prove stanno nel `localStorage` del browser.

```bash
npm install
npm run dev      # http://localhost:5173
npm test
npm run build    # dist/: index.html unico, più i file della PWA
```

Il microfono richiede `https` oppure `localhost`. Da telefono serve quindi una pubblicazione su un sito https.

## Com'è fatto

- `src/audio/engine.ts`: programma i click sull'orologio audio, non sui timer della pagina.
- `src/audio/input.ts`: microfono, filtro per l'uso senza cuffie, tocco e barra spaziatrice.
- `src/audio/detector.ts`: riconosce l'attacco di mani e voce, con l'istante preso dai campioni.
- `src/logic/judge.ts`: abbina i colpi ai battiti e conta le serie. Con "Conta la costanza" giudica rispetto allo scarto abituale di chi batte.
- `src/logic/feedback.ts`: fa cambiare suono al click successivo quando un colpo è fuori tempo.
- `src/logic/sounds.ts`: i tipi di suono e le regolazioni di click e correzioni. Senza cuffie li rende più gravi.
- `src/logic/patterns.ts`, `echo.ts`: esercizi e ritmi. Per aggiungerne uno basta una riga.
- `src/screens/`: le schermate. La calibrazione si apre da Impostazioni.
- `src/ui/icons.tsx`: le icone, disegnate in SVG.
- `src/install.ts`, `public/`: installazione come app e uso senza rete (manifest, service worker, icone). I PNG sono ricavati da `public/icon.svg`.
