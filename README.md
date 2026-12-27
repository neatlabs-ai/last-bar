# LAST BAR

A free kit for your phone that keeps working with no signal: street maps with walking directions, first aid steps, emergency guides, a small library, a family plan and medical cards.

**Use it:** https://lastbar.neatlabs.ai  
**What it does and why you can trust it:** https://neatlabs.ai/last-bar/#trust

This repository is the app's code, so you don't have to take our word for what it does.

## What it does with your data

- Maps, pins, articles, trips, medical cards, recorded times and your family plan are stored in your browser. They are not sent to NEATLABS.
- A backup file is made on your phone and goes only where you put it. The password is optional (AES-256-GCM, key from PBKDF2). Without one, anyone with the file can read it.
- There is no account, no ads and no visitor tracking in the app.
- It asks for location, the camera light or motion sensors only when you tap something that needs them.
- Like any website, the hosting company handles the request when the app loads.

## Every outside service it contacts

The list is enforced by the content security policy in `netlify.toml`. The browser blocks anything else.

| Service | Used for |
|---|---|
| tiles.openfreemap.org | Streets and places when you save a map |
| overpass.private.coffee | Hospitals and defibrillators farther out, hotel search |
| basemap.nationalmap.gov | Satellite photos, US only |
| geocoding-api.open-meteo.com | Finding a town or city by name |
| en.wikipedia.org, upload.wikimedia.org, thumb.wikimedia.org | Articles and their pictures |

Each one sees the request, such as the area you asked for, and your internet address.

## Run it yourself

There is no build step and nothing to install.

```
cd public
python3 -m http.server 8000
```

Then open http://localhost:8000. Good places to start reading: `app.js` (screens and storage), `map.js` (maps and walking routes), `guides.js` (the guides) and `sw.js` (offline copy).

## Please read this

LAST BAR is general information, not medical, legal or safety advice, and it does not replace training. In an emergency, call for help first. Maps, numbers and guidance can be wrong or out of date. The software comes with no warranty.

**Found a mistake in a guide?** Please open an issue and link the source. Those come first.

**Found a security problem?** Please don't post it publicly. Tell us at https://neatlabs.ai/contact.

## License

The code is under the MIT License. The LAST BAR and NEATLABS names and logos are not part of that license. Other people's work in here keeps its own license: see [THIRD-PARTY.md](THIRD-PARTY.md).

Built by [NEATLABS](https://neatlabs.ai), a veteran-owned small business in Maryland.
