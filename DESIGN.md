---
name: Photoji
description: One moment, a guest finding themselves. Yellow, black and white, big tight headlines, a black and white crowd and one hand-drawn loop.
colors:
  yellow: "#ffc81a"
  on-yellow: "#141310"
  black: "#0d0d0c"
  white: "#ffffff"
  ground-dark: "#0f0f0f"
  ground-light: "#f8f8f8"
  surface-1-dark: "#1f1f1f"
  surface-1-light: "#fdfdfd"
  surface-2-dark: "#282828"
  surface-2-light: "#eeeeee"
  surface-3-dark: "#3a3a3a"
  surface-3-light: "#ffffff"
  ink-dark: "#e8e8e8"
  ink-light: "#1b1b1b"
  ink-2-dark: "#b4b4b4"
  ink-2-light: "#585858"
  ink-3-dark: "#989898"
  ink-3-light: "#666666"
  ink-4-dark: "#5c5c5c"
  ink-4-light: "#929292"
  line-dark: "#303030"
  line-light: "#e4e4e4"
  live: "#0fb6ac"
  live-ink-dark: "#8ed3cc"
  live-ink-light: "#035d57"
  danger-dark: "#f37e61"
  danger-light: "#b23b1d"
  photo-ground: "#000000"
  paper: "#ffffff"
  paper-ink-3: "#666666"
  paper-rule: "#e4e5e8"
  email-ink: "#1b1b1b"
  email-muted: "#585858"
---

# Design System: Photoji

## Overview

The design is one moment: a guest finding themselves in the photos. "There you are." Everything on a page either leads to that moment or gets out of its way.

Four things carry it. Our own pages stand on Photoji yellow with near-black ink. Headlines are big, tight and short. A crowd, drawn by our code in black and white, stands where another site would put a stock photo. One guest in it is circled by hand, and that loop is our mark.

Inside a gallery the yellow steps back, because there the photos and the photographer's colour lead.

PRODUCT.md wins over this file. Above all, a guest gets from scanning the QR code to seeing their own photos in under 30 seconds.

## What wears it today

Everything: our own pages, a guest's pages, the photographer's pages, the print kit and our emails. The wordmark in an email is plain text, because mail apps would not draw the loop.

The look before it, with thin headings, gold and 3px corners, is described in this file's history, up to commit `46302d4`.

## Where to change it

A new look should touch few places, so each decision is written once:

- **Colours, fonts, corners, spacing and timing** are custom properties in `src/pages/tokens.ts`. Paper and emails can't use custom properties, so their values are `PAPER` and `EMAIL` in the same file.
- **The three grounds, the header, the footer, headings and buttons** of our own pages are in `src/pages/site-styles.ts`, with their markup in `src/pages/site-frame.ts`.
- **The wordmark** is `wordmark()` in `src/core/wordmark.ts`, and `src/app-icon.ts` draws the icon from the same loop.
- **The loop** is `loopMark()` in `src/drawn/loop.ts`.
- **A guest's first screen and the photos found** are in `src/features/faces/found-styles.ts`, the selfie on screen while the phone looks is in `looking-styles.ts` beside it, and the photographer's line above them is in `src/features/leads/views.tsx`.
- **The photographer's headings, tabs and quiet buttons** are in `src/pages/styles.ts`, under `body.host`.
- **The cards, the tent and the sign** are in `src/features/print-kit/views.tsx`, and every email is laid out by `src/core/email.ts`.
- **The crowd, the contact sheet and the selfie** are in `src/drawn/`.

There is no theming system, and one isn't needed.

## Colors

A section of our own pages takes one of three grounds as a class. The class sets `--bg`, `--fg`, `--muted`, `--accent`, `--link` and `--mark`, so what is inside never names a colour itself.

| Class | Ground | Text | Quiet text | Main button | Loop |
| --- | --- | --- | --- | --- | --- |
| `.on-yellow` | yellow | on-yellow | on-yellow | on-yellow, white label | on-yellow |
| `.on-white` | white | on-yellow | ink-2-light | on-yellow, white label | on-yellow |
| `.on-black` | black | white | ink-2-dark | yellow, on-yellow label | yellow |

Yellow is a ground or a button, never text on white, where its contrast is 1.5:1. All text reaches 4.5:1 on its ground, and `test/marketing-stylesheet.test.ts` checks each pair. No tints, gradients or other colours: a drawing is grey, and the only colour in it is the loop.

**Dark mode.** Our own pages keep their yellow, black and white in light and dark mode. The colours are the brand, and a dark copy of a yellow page is a different page. Two of them are for reading, `/privacy` and `/terms`: only their yellow header and black footer are fixed, and the text between follows the device. Everything else follows the device too: signed-in pages, guest pages, sign-in, and the not-found, error and offline pages.

**Someone else's colour.** An event has no colour of its own. A photographer's colour replaces the ink in the accent only: a line across the top, the main button and the Add photos button, the dot beside the count, and a bar that shows progress. It must reach 4.5:1 on the page in each mode, else that mode gets the nearest shade that does. A paid company event wears its company's theme instead. Our yellow is on neither, except as the loop.

The app's tokens are plain hex: dark values on `:root`, light ones under `prefers-color-scheme: light`. Older phones don't know `light-dark()` or `oklch()`, and the contrast tests only read hex. The list at the top of this file is the list of colours allowed in the source (`test/styles.test.ts`).

## Typography

**Bricolage Grotesque** at weight 700 is for headlines, the event's name, the wordmark and prices. **Albert Sans** is for everything else. **JetBrains Mono** is for counts, times and links that are typed out. All are under the SIL Open Font License, are served by us from `public/fonts/`, and have their licence beside them.

| Role | Font | Size |
| --- | --- | --- |
| Home headline | Bricolage 700 | as wide as the page, or 40% of a short screen's height, line height 0.84. Three lines on phones |
| Section headline, page title | Bricolage 700 | `clamp(42px, 6.4vw, 108px)`, line height 0.93. Smaller where the words are many, as on `/organisers`, `/feedback` and `/privacy` |
| Guest's headline: "Find your photos", "There you are.", a password screen | Bricolage 700 | 40 to 104px by the width and height of the screen, line height 0.9 to 1.1 |
| Photographer's name on their gallery | Bricolage 700 | 20px, and 13px Albert Sans 600 under a logo |
| Event's name on its page | Bricolage 700 | 18px, and 16px Albert Sans 600 under a photographer's name |
| Photographer's page title | Bricolage 700 | `clamp(32px, 4vw, 44px)`, line height 1.02, and up to 44px on sign-in |
| Event's name on paper | Bricolage 700 | 7% of a card's width, 4% of the tent's and 10.4% of the sign's. Smaller, on up to three lines, when the name is long (`isLongName`) |
| Heading of an email | the reader's system font, 700 | 28px, line height 32px |
| Small heading, step, question, sheet, card | Bricolage 700 | 24 to 26px, line height 1.1 |
| Pitch | Albert Sans 500 | 18 to 24px |
| Body | Albert Sans 400 | 18px on our own pages, 15px in the app and on `/privacy` and `/terms` |
| Button | Albert Sans 600 | 18px on our own pages and a guest's first button, 15px elsewhere in the app |

Headlines are one short sentence, or two that answer each other, in sentence case. A full sentence ends with its full stop or question mark. Letters are set tight, down to -0.04em and no further. Nothing is set in uppercase, and no small label sits above a heading.

The headline is real text in the page and paints first. Its font is preloaded. Until it arrives, Arial Bold stands in, stretched to the same width, so nothing below it moves (`BRICOLAGE_FALLBACK_FACE` in `src/fonts.ts`). Only pages with a Bricolage headline preload it. A company's own heading font takes its place on their events, and without one the event's name is in the body font.

## The loop

The loop means **found you**. It is one uneven stroke, as if drawn with a marker, and it doesn't quite close.

- It goes around a face that was found, in the crowd or on a guest's phone, or around a photo she was found in, on the contact sheet. It is also the "o" in the wordmark and the whole of the app icon.
- Never use it to decorate, underline a word, mark a button or draw the eye. If nobody was found, there is no loop.
- It sits around the head, not on it, with a little room, and it leans a different way each time.
- On our own pages it is yellow on black and on a drawing, and ink on yellow and white. In a photographer's gallery it is yellow in light and dark mode, because their page has no other yellow and the word inside it is what has to be read. On a company's event it is their text colour.
- It draws itself once, when its section comes into view. That is the page's one big movement. Without scripts, and with reduced motion, it is already drawn.
- In a gallery it goes round the guest's own selfie while the phone looks, and round "you" in "There you are." It never rests on a photo: on its way from the selfie to the heading it crosses the first one for a moment.

## The drawings

The crowd, the contact sheet and the selfie are SVG drawn by our code, in greys, with the same person in all three. No picture of a real person is used, and none looks like it claims to be a customer's photo. `src/drawn/files.ts` serves each at an address that changes when the drawing does. The headline never waits for them, and they need no script. On our own pages they load after the text (`loading="lazy"`). On a guest's first screen the crowd is most of the picture, so it loads first when it is shown, and not at all for a guest whose photos are already found.

On the contact sheet the frames without her are dimmed, and hers are bright and circled. The headline's numbers are an example, and the page says so under the sheet.

`/organisers` shows the same crowd once, dimmed, with five phones held up to it. Each phone is a window on the crowd at full strength, with a loop round a different person, because an organiser answers for all of them (`src/pages/found-crowd.tsx`). Its privacy section is a list of the questions people ask an organiser, in quotes, each with its answer.

## Wordmark and icon

The name is "photoji" in lowercase Bricolage Grotesque, and the loop is its first "o". The letter itself is still in the text, so the name is read out, copied and found like any word. It takes its size from the text around it and is drawn at 1.45 times that. A 17px header, as on sign-in, draws it at about 25px, and our own pages, set at 21px, at about 30px. It stays readable down to 16px as drawn.

The app icon is the loop in ink on a yellow square. Keep the loop inside the middle 80%, because phones crop the icon to their own shape, and never round the square's corners.

`node scripts/preview-image.ts > preview.html` writes the picture for link previews as a page. Open it at 1200 by 630 and save it as `images/preview.png`. The PNG icons in `images/` are `/icon.svg` at 180 and 512 pixels.

## Layout

Our own pages are full-width bands, each on one ground, with side padding that stops the content growing past 1840px. A section makes one point: a headline, a sentence or two, and one thing to look at. Text sits on the left. Below 760px it is one column.

The first screen shows the headline, the pitch, the button and part of the crowd, on a laptop 700px tall too.

The app is phone-first. Spacing follows 4, 8, 12, 16, 20, 24, 32, 48, 64 and 96. Forms and reading pages are one column of at most 40rem. Photo grids run edge to edge with 2px gaps.

Every page works from 320px wide without scrolling sideways, and at twice the text size.

## Components

- **Main button:** on our own pages a pill at least 56px tall, filled with the ground's accent. A section has one, except where someone chooses between the plans. On a guest's page it is a pill too, 58px tall on the first screen and at least 44px elsewhere. On the photographer's pages it is a pill in ink, 52px tall for the page's one main job, such as Add photos or Create event, and 44px elsewhere. On a short phone Add photos is 44px too, so the message about a new event doesn't cover the ways to share it.
- **Quiet button:** on the photographer's pages, a flat pill with a thin line round it. A page with one main action has one filled button, so everything beside it is quiet.
- **Second link:** underlined text in the ground's ink, with a 44px tap target.
- **Tabs:** plain words, with the chosen one in an ink pill.
- **Corners:** pills for buttons and tags, 16px for inputs, boxes and the cards on a page, 28px for sheets and an email's card, and 4px for a small photo or logo. A company's theme sets its own.
- **Tag:** black on yellow, on a photographer's pages only.
- **Header:** the wordmark, How it works, Pricing, and "Sign in" or "Your events". How it works goes away on phones.
- **Footer:** on black, with every other link.
- **Plan:** two columns, each under a 3px ink rule: the price in Bricolage, one or two sentences and a button. The paid choice's button (one event, or the monthly plan once it is on sale) is yellow and the others are ink, which is the only thing that sets them apart. Prices always come from `src/features/plans/prices.ts`.
- **Phone:** a black rounded frame around a drawn screen. What it shows must exist in the app, in the app's words.
- **Focus:** a ring in the ground's ink, at least 2px wide, on every control.
- **Tap targets** are at least 44 by 44px. Inputs are at least 16px, so iPhones don't zoom in.

## Motion

One good moment beats many small ones. On our own pages it is the loop. Nothing else fades in, floats or follows the scroll.

On a guest's page it is the loop too, from the selfie to "There you are." Elsewhere in the app motion confirms: a sheet slides up, a new photo develops in, a button gives a little when pressed. The curve is `--ease`, and sheets use `--ease-sheet`. With reduced motion things change at once or fade.

## Words

Say what happens, in short sentences, like someone who has worked a lot of weddings. "You took 1,284 photos. She's in nine." Then stop.

- Every claim is true today and matches PRODUCT.md and the privacy page. The search can miss a photo, so never promise a guest every photo they are in. `test/landing-claims.test.ts` holds the page to this.
- Numbers in a picture are marked as an example.
- No customers, reviews, ratings, usage counts or logos we don't have, and no comparison with another app.
- Buttons are verbs that say what happens: "Download 12 photos", not "Submit".
- Curly quotes, en dashes in ranges, thousands separators, and dates as people say them: "yesterday", "Sat 14 Jun".
- Hints and errors are plain and never funny.

## A guest's pages

The gallery belongs to whoever the photos are from. Their name or logo is the first thing on the page, above the event's own name, with their colour across the top. The line reads "Photos from Vera Lind", which is as true for a venue or a conference as for a photographer. The ground is neutral and follows the device. Our own name comes after the photos and only on a free event, where a guest is invited to make one.

**The first screen** is a headline, "Find your photos", the crowd, one sentence that says the selfie never leaves the phone, and one button where a thumb rests. The tabs and the bar at the bottom wait until the guest has started or chosen "Browse the gallery".

**While the phone looks**, the guest's selfie fills the screen from the phone's own memory, and the loop draws around them. It draws fast at first, then slower and slower, and never quite closes, because the page can't know how long a phone will take. The first photo ends it. A phone that has to look through the photos itself leaves this screen as soon as it starts on them, so the guest can follow the count and browse meanwhile.

**"There you are."** is the reason the product exists. The selfie leaves as soon as the first photo is ready, the photos are already in place under it, and the loop moves from the face to the word "you" in 420ms. Nothing ever waits for the animation. With reduced motion, or in a browser that can't move it, the finished page is there at once. The first photo found takes the full width when it is wide enough to lose nobody (`opensWide`).

**Nothing found** is a normal result. The page says plainly that the search misses people, and offers another selfie and all the photos.

**Nothing is drawn over photos.** In the grid, the found photos and the viewer there is no loop, badge, caption, tint or gradient on a guest's real photo. Only a state the guest needs may sit on a tile: the tick while they select, the clock on a photo that waits for approval, and the progress of their own upload. The buttons for the next photo and the credit and QR code of the slideshow float over the edge of the screen, as they did before. The contact sheet on the home page is a drawing, so its loop stays.

## A photographer's pages

These are working screens, used on a phone at an event, so clear and fast beats decorative. The ground is neutral and follows the device. There is no crowd, except in the preview on the brand page, which shows a guest's first screen as it really is.

**Yellow is one small tag**: a setting that is part of a paid plan, or an event whose photos will be deleted soon. Beyond that and the loop in the wordmark, how much yellow these pages get is not settled: the owner is still collecting examples they like. The main button is ink. Teal means something is live or switched on, and red means something went wrong or can't be undone.

**Nothing about an upload is hidden.** A photo that isn't up yet stays in the grid in grey under a cloud, and the cloud turns red and is struck through when it failed. A line by the Add photos button says how many: "Uploading 1 of 3", "3 photos waiting for signal" or "3 didn’t upload, tap to retry". A restyle never makes these smaller or paler.

## Paper

The cards, the tent and the sign are ink on white, because most are printed at home. The event's name leads, then the date, the QR code and one line that says what to do. The code keeps its size and its white margin whatever the name is, so a long name gets smaller and never pushes the typed link off the sheet. A photographer's name or logo goes first, with their colour as a line across the top. A company's event uses its theme's light colours.

## Emails

An email is one white card on a pale ground: the cover, the event's name, a few sentences and one button. It uses the reader's own system font, sizes and colours written on each element, and tables for layout, because many mail apps drop web fonts and stylesheets. Outlook ignores the round corners and shows the same card with square ones. The button's colour is on its table cell too, so it is still a button there. Every email also goes out as plain text.

A photographer's guests get the photographer's name, colour and line with our corners. A company's guests get the company's own.

## What a restyle keeps

A restyle changes how things look and nothing they do. When a test pins an old colour, font or size, it gets the new value, asserted just as exactly. These stay:

- The guest page keeps its ids and names: `#top` (sticky, blurred, padded for the safe area), `#dateline`, `#counter` (role `img`, an accessible name like "2 photos", zero-padded digits, at least 4ch wide, tabular figures), `#add` named "Add photos", `#camera` named "Take a photo", `#me`, `#download-all`, `#pick`, `#status`, `#toast`, `#tabs .tab` with `aria-pressed`, `#filter-btn`, `#select-toggle`, `#grid`, `button.open`, `#empty` and `#viewer`.
- The Add photos button stays a 72px circle with its words under it, centred on phones within 2px, with the name and Download all buttons level with it and the camera button between it and Download all at 320px and 360px wide without sideways scrolling. From 900px it floats bottom right and the camera button is hidden. On a phone on its side it floats there with the camera button beside it, and the tabs and the welcome note keep the space above them clear.
- Press feedback: `#add` scales to 0.94 and darkens to 85%, without scaling under reduced motion; grid tiles darken to 80%; buttons scale to 0.97 only when motion is allowed.
- Grid: 3, 4, 5 and 6 columns at the widths above, square tiles, 2px gaps, edge to edge.
- The event's name clamps to two lines on a guest's page, one when the header is compact, and to three on the photographer's, with an ellipsis when it is longer. A word breaks only when it is too long for a line of its own.
- `vh` before `dvh` on full-height screens; inputs at 16px; tap targets at least 44px.
- Sheets from 600px are centred, at most 28rem wide, with 28px corners; phone sheets reach the bottom and show the grabber.
- The tab row's end fades out; forced-colours mode keeps the Add photos button and the selected tab visible with system colours.
- A company's line is the `--brand-line` custom property, in the theme's `--wrapper-cobalt`. Only a theme's stylesheet or a photographer's brand sets either, so without one there is no line.
- `/fonts/alumni-sans-variable.woff2`, `/fonts/wrapper-800.woff2`, `/fonts/geist-variable.woff2` and `/fonts/geist-mono-500.woff2` stay served (the route list in the tests includes them) even when no page uses them.
- The names `--bg`, `--fg`, `--muted`, `--line`, `--raised`, `--accent`, `--accent-fg`, `--link` and `--danger-text` stay, because the contrast tests read them.
- A guest can't tell a revoked link, an expired event and a link that never existed apart: all three get the same page.
