# Fast face search with face data we cannot read

A guest at a 2,000-photo event should find their photos in seconds, not wait while their phone looks through every one. So the photographer's browser finds the faces once, as photos are uploaded, and we store the result encrypted with a key we never receive. A guest's phone downloads it, decrypts it and compares it with the selfie, all on the phone.

`docs/face-search-spec.md` describes the "Photos I'm in" tab itself. This file covers what the encrypted face data adds to it.

What we claim is exactly this: "we store face data we cannot read" and "the selfie never leaves your phone". It protects the face data if someone reads our database, logs or backups. It does not protect against us, or someone who takes over the site, shipping JavaScript that sends the key away. Don't write copy that says more.

```mermaid
sequenceDiagram
  participant H as Photographer's browser
  participant S as Our server
  participant G as Guest's phone
  H->>H: make the event's key, keep it in the browser
  H->>S: the key's one-way id
  H->>S: upload a photo, as before
  H->>H: find faces in a worker, encrypt them
  H->>S: encrypted record for the photo
  H-->>G: QR code or link ending in #k=key (never sent to the server)
  G->>S: page, then all records in pages of 1,000
  G->>G: decrypt, compare with the selfie, show the matches
  G->>S: ordinary requests for the photos with no record, if any
```

A photo the server refuses because the event is full is never announced to the face step, so it gets no face data. Once the host pays, the photo uploads and its faces are found then.

## The key

Each event has one random 256-bit key, made in the host's browser the first time they open the event's page with face search on. It travels only after the `#` of a link, which browsers don't send. A small script in the page's head moves it into `localStorage` and takes it out of the address, so it survives the password and name forms and never ends up in a screenshot or a referrer.

The server draws QR codes and links without the key, and `src/client/event-links.ts` replaces them in the browser. The buttons that copy, share, print or download a link do nothing until it has. A copied link to one photo carries the key too, as `#photo-…&k=…`.

The server stores `face_key_id`, half of a SHA-256 hash of the key and a label. It lets a browser tell whether the key it holds is the event's, and stops a second browser making a second key. The first browser to claim an id wins. A 256-bit random key can't be guessed from its hash.

Two tests guard it. `test/key-guard.test.ts` lists the seven files that may touch the key and fails if another one does, or if one of the seven gains a way to send anything. It also lists the five files that read a finished link to copy or show it. One of those, `guest.ts`, does send requests, so the test can't vouch for it. `e2e/fast-face-search.spec.ts` records every request while a host and a guest upload, copy, download, invite and search, and looks for the key in each address, header and body, in six spellings.

Together they catch mistakes, not intent. Once the key is in a link on the page, any script on that page could read it in a way the first test doesn't recognise, and the second only sees what its visit does.

## The records

A record holds one photo's faces: 128 numbers for each, one byte per number. Rounding to a byte makes the data four times smaller. Among 394 real faces it moved scores by at most 0.003, which changed the answer for 9 of 154,842 pairs. For scale, 1,844 of those pairs counted as a match.

It is encrypted with AES-GCM, with a new 96-bit nonce each time, and tied to its event and photo, so a record moved to another photo doesn't open. A record that doesn't open for any reason counts as missing, and the phone checks that photo itself.

A photo with no faces gets a record too, and it looks the same as one with up to four. Records are padded to room for 4, 8, 16, 32, 64 or 128 faces. We can still see roughly how many faces are in a crowded photo, which photos have a record and when it arrived, and which guests fetched the list. Padding everything to the size of a crowd would hide the count and make a typical event's download over ten times bigger. At most 128 faces are kept for a photo.

They are text in a D1 table, `face_records`. Which photos a guest may see depends on the guest (approval, the reveal, hidden photos), so one shared file in R2 would leak records of hidden photos, and one file per photo would mean thousands of reads. In D1 the list uses the same visibility rule as the grid, and records go in the same transaction as their photo or event. Turning face search off deletes them too. D1 can be restored to any point in the last 30 days, so deleted records, still encrypted, can be recovered for that long. The privacy page says so.

`GET /e/:token/face-records` sits behind the same access check as the photos. It returns 1,000 photos a page, with an ETag, so a second visit downloads only the pages that changed.

## Finding the faces

`prepare-faces.ts` runs on the event page in the host's browser. It takes each photo the browser has just uploaded, and at the start any photo with no record yet, which covers guests' uploads and anything missed. A photo a guest adds later waits until the host next loads the page. It looks at the 1,600 px display copy twice, scaled to 1,280 px for small faces and to 320 px for close-ups, one photo at a time in a worker, and saves ten at a time. A photo the event already had is skipped, so adding a folder again costs nothing here. A failure never touches the upload. On a phone it asks before starting on more than 30 older photos, because each is a download. A phone with fewer starts by itself, and downloads the 14 MB of face models once.

The sizes were picked by measuring. First, 15 public-domain group photos at three distances, 534 faces in all:

| Size | Faces found | Same person as at full size | Time to detect |
|---|---|---|---|
| 640 px | 70% | 329 | 28 ms |
| 960 px | 73% | 379 | 66 ms |
| 1,280 px | 75% | 395 | 110 ms |
| 1,600 px | 74% | 390 | 172 ms |

The slow path on the phone finds 74%. Times are for one thread on a laptop.

Then 77 faces from the same photos, cropped so each fills more of the frame. At 1,280 px the detector misses close-ups, which is what the second look is for:

| Face fills | 1,280 px alone | 1,280 px and 320 px |
|---|---|---|
| 12% of the width | 77 | 77 |
| 35% | 73 | 77 |
| 50% | 31 | 77 |
| 65% | 4 | 76 |
| 80% | 2 | 76 |

## Speed

`node scripts/face-search-bench.ts` times the guest's side. For 2,000 photos with three faces each on an M-series Mac: 1.15 MB in two requests, and 0.14 s to decrypt and match. A phone is several times slower, and the 14 MB of face models still download on the first visit, for the selfie. Test on a real phone before promising a number.

`bench/folder-upload.bench.ts` times the photographer's side, with face search off and on (`docs/map.md` has the command). On a real connection the upload takes the same time. With no network to wait for, it takes about 5% longer:

| Case | Upload, search off | Upload, search on | Faces done after the last upload |
|---|---|---|---|
| 150 photos of 10 MB at 100 Mbps | 131 s | 131 s | 0.1 s later |
| 1,000 photos of 10 MB, no network, average of three | 52 s | 55 s | not timed |
| 2,000 photos of 10 MB, no network, one run | 113 s | 127 s | 315 s later |
| 300 photos of 10 MB, no network, four cores, average of two | 29 s | 30 s | 36 s later |

These are from an M-series Mac that was not always idle, and runs of the same case differ by 10% or more. Compare across a row, not with timings elsewhere.

One photo's faces take 0.2 to 0.3 s. That keeps up with 10 MB photos up to roughly 300 Mbps. On a faster line the faces finish later, and because only eight copies wait in memory, the browser downloads most of the display copies again. Closing the page early loses nothing: the next visit carries on.

## What to know

- **A second device** shows a note that it has no key. It can't add face data, and its links and QR codes don't carry the key, until the full link is pasted there. A company site's address needs this too, since the host pages live on the main site.
- **A lost key can't be replaced.** If the host clears their browser and nobody has the full link or a printed QR code, new photos fall back to the slow search. Turning the feature off and on again keeps the old key id.
- **What we can still see.** The phone never sends a list of the photos it found, whether it is showing them, making a zip or sharing. It picks their tiles out of the same pages of the gallery every guest loads, then asks for each thumbnail and file by its own address. Those requests still show which photos a phone asked for, and our logs keep their addresses. When the page opens on "Photos I'm in", the found photos are the only thumbnails it asks for, so anyone reading the logs could work out which photos matched. The one list we are sent is for a zip too big to make on the phone, past about 300 MB. The server makes that zip from the ids and doesn't keep them.
- **A link without the key** still works. The phone looks through the photos itself, as before, and the tab says why it is slow. The links in our emails never carry the key, because the server writes them, and neither do the short address printed under a QR code or QR codes printed before December 2026.
- **Whoever has the full link has the key.** That includes the chat app it was sent through. They still need access to the event to get the records.
- **Safari** deletes a site's storage after a week without a visit, and an app added to the iPhone home screen has storage of its own. Opening the full link or scanning the code again brings the key back.
