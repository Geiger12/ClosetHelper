# Closet

A web app for your iPhone that turns flat-lay photos of your clothes into a browsable closet and suggests an outfit each day.

- **Today:** a daily outfit from pieces that are in your closet, based on local weather and the occasion (Casual, Work, Dinner). "Wear this" marks the pieces as out.
- **Rapid add:** snap pieces one after another with the live camera, or pick many photos from your library. Each photo is processed in the background: the floor is removed, the main colour is detected and the category is guessed.
- **Review:** check the new pieces in a grid. Unsure guesses ask a one-tap question. Rename, re-cut or remove before adding.
- **Closet:**
  - **Wardrobe view:** coats, tops, dresses and trousers hang on rails that scroll sideways; knits, denim and tees sit in folded stacks; shoes and bags have a rack. Each section is sorted by colour.
  - **Grid view:** search, filters (category, out, not worn in 90 days) and sorting.
- **Piece details:** take a piece out (worn today, laundry, dry cleaner, lent out), put it back, edit its details or delete it.
- **Backup:** save the whole closet as one .zip to Files or iCloud Drive, and restore it later.

No account, no server. Photos stay on the phone.

## Put it online (GitHub Pages, about 5 minutes)

1. Create a new repository on GitHub, for example `closet`.
2. Upload everything in this folder to the repository root (`index.html` must be at the top level).
3. In the repository, open **Settings › Pages**, set **Source** to "Deploy from a branch", choose `main` and `/ (root)`, and save.
4. After a minute your app is live at `https://<your-username>.github.io/closet/`.

GitHub Pages serves over HTTPS, which the camera, location and offline support need.

## Install it on your iPhone

1. Open the link in **Safari**.
2. Tap **Share › Add to Home Screen**.
3. Open Closet from the Home Screen icon. It runs full screen and works offline.

Use it from the Home Screen icon rather than a Safari tab: installed web apps get more storage and are less likely to be cleared.

## Taking good photos

- One piece at a time, laid flat and smoothed out.
- Daylight near a window, no flash.
- A plain floor that contrasts with the piece. A light piece on a dark floor (or the reverse) cuts out best.
- Leave a little floor showing around the whole piece.

If the floor is not removed (the review card says so), tap **Re-cut** to cut tighter or looser, keep the whole photo, or retake it on a different floor.

## Backups

Everything is stored in the browser's storage on your phone. iOS can clear website data when the phone runs very low on space, and deleting the Home Screen app deletes its data.

- Open **Settings (gear) › Save a backup** now and then, and save the .zip to Files or iCloud Drive.
- **Restore a backup** brings it back on the same or a new phone.
- **Protect** asks the phone to keep the data safe from automatic clean-up, if it allows it.

## Good to know

- **Floor removal** looks at the colours around the edge of each photo and removes anything that matches. It is fast and works offline, but a piece that is very close in colour to the floor (a beige coat on light oak, say) won't separate. Use a contrasting floor for those.
- **Category** is guessed from the cut-out's shape (for example, a gap between the legs means trousers). You confirm it in Review with one tap. **Colour** is detected automatically and can be changed in Edit details.
- **Weather** comes from Open-Meteo.com (free, no key) and needs your location the first time you tap "Add local weather". Only rounded coordinates are sent, to get the forecast.
- **Calendar:** web apps can't read the iPhone calendar, so pick the occasion with the Casual / Work / Dinner switch.
- **Size:** there is no set limit on pieces. Each one takes roughly 100–300 KB, so 1,000 pieces is about 100–300 MB. Pictures only load when they scroll into view.

## Files

```
index.html             app page
manifest.webmanifest   Home Screen name and icons
sw.js                  offline support (caches the app's own files)
css/app.css            styles
js/app.js              screens, actions, navigation
js/pipeline.js         photo queue, floor removal, colour and category guess
js/colour.js           colour names and maths
js/outfit.js           outfit suggestions and the style score
js/weather.js          local weather
js/catalog.js          closet sections, out reasons, seasons, occasions
js/db.js               on-device storage (IndexedDB)
js/images.js           loads pictures as they scroll into view
js/backup.js           backup and restore (.zip)
icons/                 app icons
```

No build step and no dependencies. To change the closet sections, edit `js/catalog.js`. After you change any file, bump `VERSION` in `sw.js` so installed copies pick up the update.

To try it on a computer: run `python3 -m http.server` in this folder and open `http://localhost:8000`. The camera needs HTTPS or localhost.
