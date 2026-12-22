# Chords-App

Chordsheets, Tabs und Setlists für das iPad. Kopierten Text einfügen, die App erkennt Titel, Teile, Akkorde, Tabs, Kapo und Tonart. Läuft im Browser, offline und ohne Konto.

## Auf dem iPad installieren

1. Die Adresse der App in **Safari** öffnen.
2. **Teilen** antippen, dann **Zum Home-Bildschirm**.
3. Die App ab jetzt über das neue Symbol starten.

Die Lieder liegen nur auf dem Gerät. Unter **Einstellungen → Jetzt sichern** entsteht eine Datei, die du zum Beispiel in iCloud Drive ablegst und auf einem anderen Gerät wieder einliest.

## Ein Lied einfügen

1. Auf der Webseite Akkorde und Text oder den Tab markieren und kopieren.
2. In der App **Lied einfügen → Aus Zwischenablage einfügen**.
3. Vorschau ansehen, bei Bedarf korrigieren, **Speichern**.

So korrigierst du:

- **Akkord falsch oder verschoben:** in der Vorschau antippen.
- **Akkord fehlt:** auf das Wort tippen, über dem er stehen soll.
- **Zeile falsch erkannt:** links am Text den Zeilentyp antippen (Teil, Akkorde, Text, Tab, Notiz, Weg).
- **Teil falsch benannt:** Überschrift in der Vorschau antippen.
- **B oder H:** oben unter „B bedeutet“ umstellen.

Auch `.txt`- und ChordPro-Dateien lassen sich einlesen, mehrere auf einmal.

## Spielen

- **Tonart** (rotes Feld): klingende Tonart wählen, Kapo setzen, leichteste Griffe vorschlagen lassen.
- **Tabs** werden beim Transponieren neu auf das Griffbrett gelegt, nach oben und nach unten. Greifbarkeit geht vor: Einzelne Töne können dabei die Oktave wechseln, die App weist darauf hin.
- **Ablauf ändern:** Teile verschieben, verdoppeln, weglassen. Das Original bleibt erhalten.
- **Notizen:** fürs ganze Lied und als Hinweis pro Teil.
- **Setlists:** jedes Lied hat im Set eine eigene Tonart, einen eigenen Ablauf und eigene Notizen.
- Dazu Blättern oder automatisches Scrollen, Bluetooth-Pedal, Griffbilder, Stufen (1, 4, 5, 6m), Metronom, Stimmgerät, Druck.

## Veröffentlichen

In GitHub unter **Settings → Pages** bei **Source** einmal **GitHub Actions** wählen. Danach veröffentlicht `.github/workflows/pages.yml` die App bei jeder Änderung an `main`, sofern die Tests durchlaufen.

## Entwickeln

Kein Build und keine Abhängigkeiten, Node ab Version 20.

```bash
npm start        # http://localhost:8080
npm test         # Erkennung, Musiktheorie, Tabs
npm run e2e      # ganzer Ablauf im Browser, braucht Playwright
npm run stamp    # nach jeder Änderung: Dateiliste und Version für den Offline-Betrieb
```

| Ort | Inhalt |
| --- | --- |
| `js/core/parser.js` | Erkennung: Text → Zeilentypen → Lied |
| `js/core/theory.js` | Akkorde, Tonarten, Transponieren |
| `js/core/tab.js` | Tabs lesen und neu auf das Griffbrett legen |
| `js/core/voicings.js` | Griffbilder |
| `js/ui/` | Oberfläche |
| `tests/fixtures/` | Beispiele für die Erkennung |

Wird ein Lied falsch erkannt: ein kurzes, selbst geschriebenes Beispiel mit demselben Aufbau in `tests/fixtures/mix.txt` ergänzen. Keine geschützten Liedtexte ins Repository legen.

## Lizenzen

Schrift: Atkinson Hyperlegible Next und Mono (SIL Open Font License, siehe `fonts/`). Icons: Lucide (ISC, siehe `icons/LICENSE-Lucide.txt`).
