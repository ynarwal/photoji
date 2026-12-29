# Real photos for the sample event

The sample event at `/demo` shows drawings until there are real photos we have the right to use. Each kind of event needs about eight.

To upload real photos, make a folder with one folder in it per kind of event: `wedding`, `birthday`, `trip` and `work`. Name the photos in each `01.jpg`, `02.jpg` and so on, then run `node scripts/upload-demo-photos.ts <folder>`. The wedding takes 15 photos (`01.jpg` to `15.jpg`) and the others take 8 each (`01.jpg` to `08.jpg`). A kind with no folder keeps its drawings, so they can be done one at a time.

Uploaded photos are on trial and hidden behind a switch. Open `/e/demo/sample-photos/real` to see them in your own browser, and `/e/demo/sample-photos/drawn` to go back to the drawings. Everyone else sees the drawings. To show the photos to everyone, remove `seesRealPhotos` from `src/features/demo/routes.ts`.

Use JPEGs at least 1600px on the long side and under 25 MB. Phones show them cropped square, so keep the subject in the middle. On a Mac the script makes the other sizes: 400px on the long side for the grid and 1600px for the full screen. To crop those by hand, put `01-thumb.jpg` and `01-display.jpg` next to `01.jpg`.

The sample comments talk about the photos, so match these scenes:

- **Birthday:** 1 a cake with candles, 2 balloons, 3 people in the garden, 4 the dance floor, 5 two people at sunset, 6 confetti, 7 people with balloons, 8 another cake, cut close.
- **Trip:** 1 windows over the rooftops, 2 a cold swim, 3 rooftops in the evening, 4 two people at a viewpoint at sunset, 5 rooftops by day, 6 dinner outside at night, 7 one person by the sea, 8 a hill.
- **Work:** 1 a group toasting, 2 the food table, 3 the room decorated before anyone arrives, 4 the dance floor, 5 two people looking out over the city at dusk, 6 confetti, 7 people chatting under the party lights, 8 a cake with candles.

The script saves each photo in the photo bucket as `demo/<id>/original`, `demo/<id>/display` and `demo/<id>/thumb`. The ids are in `src/features/demo/sample-kinds.ts`.
