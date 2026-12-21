# Melisma Studio 3.6.0

Offline-first, word-level karaoke timing studio. Concept: Night Office (see docs/PETA-PENINGKATAN.md).

## Run

    npm install
    npm run build          # single-file dist/index.html
    npx tsx --test tests/engine.test.ts   # 15 engine tests, node:test

## What is in this build

- Engines (src/engine, DOM-free, total parsers): TTML, LRC, eLRC, YRC, ASS, detect, convert, validate, autosync, whisper import, lyricedit, timestretch (WSOLA), audiotags, spectrogram.
- Rooms: Studio, Konverter, Auto-Sync, Sinkron AI (interface only), Impor AI, Cari Lirik (LRCLIB only), Preview with 17 styles and Mode Edit, Editor, Pemeriksaan.

## Honesty

- Synthetic (sintetis): the demo clock is a timer. The bundled sample is original text with authored timings. It is not the 34 line, 381 word example of the earlier codebase.
- Estimated (estimasi): syllable counts (vowel groups), Auto-Sync output, detected onsets.
- Needs network: Cari Lirik (lrclib.net) and the translation panel (MyMemory), each labeled before the click.
- Untested by ear: Super lambat quality on extreme sustained vocals (mono output).
- Indonesian: the MMS model does not support it. Use wav2vec2 (English) with manual correction, Whisper JSON import, or manual timing.
- Not in this build: the wav2vec2/MMS CTC runtime, Unison and AMLL search, online artwork and metadata lookup, the Node CLI.

## Changelog

### 3.6.0
- Full visual redesign (Night Office): ink, paper and one vermilion accent; Newsreader, Instrument Sans, IBM Plex Mono.
- New mark: an M drawn as one stroke whose right stem is the playhead.
- React and TypeScript rebuild of the studio shell with the engines above and 15 node:test tests.
