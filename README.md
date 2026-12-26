# Watch OG Movies

https://watch-og-movies.vercel.app/

Het is 23:14, het regent en iedereen slaapt. Op het tapijt liggen vijf gebrande dvd's. Kies er een.

De site opent met de eerste versie uit 2024. De tijdmachine naast de tv brengt je naar `remastered/`, de 3D-versie uit 2026.

## Wat kun je doen in 2026

- **Klik op een disc**: het doosje gaat open, de lade schuift uit en de film start.
- **De disc blijft hangen**: veeg hem schoon aan je shirt, of geef de tv een tik.
- **Aan/uit-knop op de tv**: zet de tv uit, als de films niet... 😊🤔
- **Lamp**: klik erop voor licht.
- **Niks doen**: wacht tot het logo de hoek raakt.
- **Alle vijf gekeken**: kijk uit het raam.

Toetsen: `1`–`5` kies disc, `spatie` pauze, `E` eject, `P` tv aan/uit, `L` lamp, `M` geluid.

## Lokaal draaien

De site gebruikt JavaScript-modules, dus open hem via een server en niet als los bestand:

```
npx http-server .
```

Er is geen build-stap. Het is gewoon HTML, CSS en JavaScript.

## Opbouw

| Map | Wat |
| --- | --- |
| `remastered/js/main.js` | verloop van het verhaal, camera en bediening |
| `remastered/js/room.js` | de kamer, de tv, de speler en het licht |
| `remastered/js/screen.js` | beeldbuis-shader en alles wat de tv toont |
| `remastered/js/disc.js` | een disc met zijn doosje, vet en krassen |
| `remastered/js/hand.js` | de arm die de tv een klap geeft |
| `remastered/js/audio.js` | alle geluiden, live gemaakt met Web Audio |
| `remastered/js/discs.js` | de collectie: titels, kleuren, waar hij hapert |
| `remastered/media/` | de films in 640x480, samen 13 MB |
| `remastered/vendor/three.js` | three.js 0.188, alleen de gebruikte onderdelen (MIT) |
| `index.html`, `css/`, `js/`, `vids/` | de eerste versie uit 2024 |
| `css/timemachine.css`, `js/timemachine.js` | de tijdmachine |

Lettertypes: VCR OSD Mono, Permanent Marker (Apache 2.0) en Gochi Hand (OFL).
