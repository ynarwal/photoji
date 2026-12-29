# Find photos you're in by scanning your face

A guest or the host takes a selfie, and the event's photos filter down to the ones they appear in. The matching runs on their own phone. The selfie never reaches our server, and it needs no paid service.

This is built. This file describes what shipped and why, for whoever changes it next. Since December 2026 the photographer's browser also finds the faces ahead of time and we store them encrypted, so most checks take seconds: `docs/encrypted-face-search.md` describes that. The check described under "How it works" is what a phone still does for a photo with no face record, or when the link came without its key.

It covers one event at a time. Searching for a face across events would show someone an event they have no link to, which breaks "the event link is the permission".

## Owner decisions

Agreed on 19 December 2026: the `PRODUCT.md` change, the `onnxruntime-web` dependency (MIT) that runs the face models in the browser, the recognition model's licence, and the Workers Paid plan. The owner then ran a phone trial on a hidden host page, picked the match score from it, and the feature was built. The trial page has since been removed.

Two of those are worth remembering. OpenCV publishes SFace under Apache 2.0, but the authors' own repository has no licence file, and I couldn't find which photos it was trained on. The better-known InsightFace models are for non-commercial research only, so they are ruled out. And each photo a phone checks itself is one request to the Worker, unless the grid already loaded it: a hundred guests checking 1,000 photos is about 100,000 requests. The paid plan includes 10 million a month, then charges $0.30 per extra million.

`test/guards.test.ts` stays as it is, because the runtime is served the way "How it works" describes.

## What people see

- **The host's switch.** "Let guests find photos they're in" on the host's event page. It is on for new events until the host turns it off, and works on free events too.
- **A tab.** When the feature is on, a "Photos I'm in" tab sits next to "Mine" ("Mine" is the photos you uploaded), for guests and for the host. Its address ends in `#found`, except where the page opens on it. The opt-in switch in the "Your name" sheet stays. On an event where only the photographer adds photos, the tab shows straight away and a guest never has to give a name. They turn it off with the button in the tab, because the switch is only in the sheet of a guest with a name. Where guests add photos too, it shows once they have given one.
- **Their photos first.** On an event where only the photographer adds photos, a guest's page opens on this tab, and it comes before "All photos". It leads with "Find your photos" and one button that opens the camera. "Browse the gallery" is one tap away, and a reload stays in the gallery once they have gone there (`#all`). The page opens on the gallery instead while there are no photos yet, when the link points at a photo or an album, and in a browser that can't look for faces. The photographer's own page keeps the gallery first, and so does every event where guests add photos.
- **The first tap.** Where the guest's own photos come first, the page itself says the phone does the looking and the selfie never leaves it, and the button under those words opens the front camera in one tap. The sheet stays behind the camera, for a guest who comes back without a selfie. Everywhere else the tab opens the sheet first. It says the phone does the matching and the selfie isn't uploaded or shared, and its button opens the camera. On a phone the sheet has a second button for a picture already on it, for when the camera won't open.
- **Agreeing.** Choosing or taking the selfie is the opt-in, and saves the same record the switch does. The tap saves nothing: it only starts the download of the face models. A guest who cancels the camera has agreed to nothing, and one who agreed before stays as they were. The choice is saved before the phone fetches any face data or measures the selfie, and if it can't be saved, the search stops there.
- **A bad selfie.** With no face, or more than one, the sheet says so and offers another try.
- **Results as they come.** The guest's own selfie fills the screen until the first photo is ready, or until the phone starts looking through photos itself. Once there is a photo, the tab says "There you are." Photos appear in it as they are found, with "Checked 120 of 480". When the first one is wide it takes the whole width: its small copy shows at once, and the screen-sized copy takes its place once loaded, unless the phone asks to save data. The guest can leave the tab and the check carries on while the page is open. If the page closes, it picks up where it stopped.
- **A second selfie.** A guest can add one more selfie, such as with glasses and without. Photos already found stay found, and the rest are checked again against both.
- **New photos.** The next time the tab is opened, or the guest comes back to the page after a minute, only photos added since are checked. The tab says how many new ones they are in.
- **None found.** The tab suggests another selfie, the gallery, or coming back later, since the phone remembers them.
- **Download.** Except on an iPhone or iPad, the main button downloads the found photos as one zip. The phone fetches each photo and makes the zip itself. While the check is still running it says how many it has found so far. Past about 300 MB, which is 15 to 30 full-size photos, a phone may run out of memory, so the server makes the zip. A photo whose full size hasn't arrived yet comes as its smaller copy, and the page says so.
- **Share.** On an iPhone or iPad the main button hands the full-size photos to the share sheet, because "Save Images" there puts them in Photos and a zip only goes to Files. Elsewhere Share is the second button and sends the smaller copies. Photos go ten at a time, the most Chrome on Android takes, and the button says which ten are next. A phone refuses a share once the tap is a few seconds old, so when fetching took longer the button says "Ready" and the next tap opens the sheet at once.
- **Mistakes.** The tab says it can miss some photos. "Take a new selfie" starts again.
- **Turning it off.** The switch deletes the guest's face numbers and the results from the phone, and the opt-in from our database. If the host turns the feature off, the tab goes, the event's encrypted face data is deleted, and the phone's data is deleted on the next visit.

The privacy page and the home page both say what happens on the phone, and that we never receive the selfie.

## How it works

- **Models.** YuNet (MIT, about 0.2 MB) finds faces. SFace (Apache 2.0, about 11 MB) turns each face into a list of numbers, and two lists that are close mean the same person. A photo counts as found when its closest face scores at least `MATCH_SCORE` (0.36, in `_matcher.ts`) against any of the guest's selfies. The owner picked it from the trial.
- **Which SFace file.** `int8bq`, with every graph input except `data` removed (`public/face/README.txt`), loaded with the session option `disable_quant_qdq: "1"`. On a laptop that takes 30 ms a face and agrees with the full model almost exactly. The plain `int8` file takes 90 ms and agrees much less. The full file is too big to serve.
- **Download size.** About 14 MB, once: the models plus about 4 MB for the compressed runtime. It is fetched only once the guest taps "Take a selfie", so the page and uploads are as fast as without the feature.
- **Serving the files.** `assets.directory` in `wrangler.jsonc` with no binding. Cloudflare serves these files free, without running the Worker, up to 25 MiB each. Each filename holds a hash, and a `_headers` file sets a long cache time.
- **Runtime out of the bundle.** Its JavaScript sits in the assets folder too and loads with a dynamic `import()`. It contains a `https://web.dev` link, so bundling it through `build-client` would fail the guard test that allows only known hosts.
- **The selfie.** A file input with `capture="user"`, which opens the phone's own camera. Only the list of numbers is kept, not the picture. While the phone looks, the page shows the picture from the phone's own memory, and lets go of it when that screen closes.
- **Which photos.** The tab takes photo ids from the existing grid and fetches each thumbnail from its normal URL, which the browser caches. The phone only ever checks photos this person may already open, so passwords, approval, the reveal and held photos need no new rules.
- **Small faces.** When a face in the thumbnail is too small to compare, the worker fetches the bigger display copy of that one photo and uses that.
- **Storage on the phone.** IndexedDB holds, per event, the face numbers of the guest's one or two selfies, the ids already checked and the ids that matched. Numbers for everyone else's faces are dropped as soon as they are compared, though the browser may keep the encrypted records it downloaded. Safari can clear this after a week without a visit, and then the guest takes a new selfie.
- **Showing matches.** The grid already builds tiles for a list of ids, and only for photos the viewer may see, so the tab needed no new route or migration.
- **Where it runs.** In two web workers, so the page stays smooth, each on one thread, because the site doesn't send the headers that multi-threaded WebAssembly needs. The second starts once the first has loaded the models, so they download once. Every photo and face is drawn on the same two canvases: with a new one for each face, Safari slowed from half a second a photo to 14 seconds. The security policy already allows WebAssembly and the camera.
- **Where the code goes.** All in `src/features/faces/client/`. Lining up and comparing faces (`_matcher.ts`), sharing photos between workers (`_share-work.ts`) and what the tab decides (`_photos-im-in.ts`) are pure `_` modules. The camera, the worker and IndexedDB go in `dom/` and `face-worker.ts`.

## Why not match on the server

Scanning each photo on the server would make results instant. It would also mean holding readable face data for everyone in every photo, including children and people who never opted in.

We now do store face data for all of them, encrypted with a key we don't have. That is much safer than readable face data, but it is still face data of people who never opted in, so the questions below matter more than they did when everything stayed on the phone.

Matching on the phone doesn't remove every concern. The phone still looks at every face in each photo, then forgets the ones that aren't a match. A guest could also use a picture of someone else and find that person's photos, though only among photos they can already open. So the host's switch can't say "Nobody is matched unless they turn it on".

The law points the same way. In August 2026 a US appeals court threw out a claim under Illinois's face data law because Samsung's gallery app kept the data on people's own phones. Sending it to a server, even encrypted, may lose that argument. Europe treats face data used to identify someone as sensitive and asks for explicit consent. This isn't legal advice, so get some before selling the feature heavily.

The cost of matching on the phone is some mobile data on the guest's side, and a wait for photos that have no face record.

## Tests

- **Unit.** `test/face-matcher.test.ts`, `test/face-share-work.test.ts` and `test/photos-im-in.test.ts`: same person and different person from saved number lists, the threshold edge, no face and two faces in a selfie, when to fetch the bigger copy, a second selfie, resuming halfway, and deleted photos dropping out of the results. `test/face-models.test.ts` checks the model files are served under the names the browser asks for.
- **End to end.** `e2e/photos-im-in.spec.ts` runs the tab against a stand-in worker (`e2e/face-stand-in.ts`), and one spec runs the real models on drawn faces (`e2e/drawn-faces.ts`): the right photo shows in the tab, the other doesn't, no request carries the selfie, and no model file loads before the guest agrees.
- **Encrypted records.** `test/link-key.test.ts`, `test/face-records.test.ts`, `test/face-records-server.test.ts`, `test/prepare-queue.test.ts` and `test/key-guard.test.ts`, and `e2e/fast-face-search.spec.ts` for the whole visit with the real models.
- **Privacy.** Before the reveal, a guest's tab never shows or fetches someone else's photo, in `e2e/privacy.spec.ts`.

## Not included

Searching across events. Naming or tagging people. Finding someone by tapping their face in a photo. Grouping photos by person for the host. Alerts when a new photo of you arrives, which would need matching on the server.

## Sources

- [SFace](https://github.com/opencv/opencv_zoo/blob/main/models/face_recognition_sface/README.md) and [YuNet](https://github.com/opencv/opencv_zoo/blob/main/models/face_detection_yunet/README.md) in OpenCV Zoo, and the [SFace authors' repository](https://github.com/zhongyy/SFace)
- [InsightFace licence terms](https://github.com/deepinsight/insightface)
- [Samsung ruling, G.T. v. Samsung](https://www.mayerbrown.com/en/insights/publications/2026/08/seventh-circuit-holds-that-bipa-does-not-reach-biometric-data-that-remains-on-a-users-device)
- Cloudflare static assets: [cost](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations), [binding](https://developers.cloudflare.com/workers/static-assets/binding/), [headers](https://developers.cloudflare.com/workers/static-assets/headers/)
- Cloudflare Workers [limits](https://developers.cloudflare.com/workers/platform/limits/) and [pricing](https://developers.cloudflare.com/workers/platform/pricing/)
