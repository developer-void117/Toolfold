# Bug checklist

What was found by running real public files through Toolfold, and where each one stands. `[x]` is fixed and checked again, `[ ]` is still open.

Last full check: version 1.6.1, 29 December 2026.

## Small fixes (1.6.1)

- [x] The Windows download showed on small screens, and on iPads
- [x] The before and after line only moved when dragged by the top edge of the picture
- [x] The before and after line in picture previews had no labels or handle
- [x] The home page didn’t say that PDF to Excel only takes the tables
## New tools and smaller photos (1.6.0)

- [x] JPGs that were already compressed came out up to 30% bigger than with the best free compressors; now within 5%
- [x] PNGs came out about 6% bigger than with the best free compressors; now about equal
- [x] Emoji were split into two broken codes by the HTML entities tool
- [x] Flattening JSON left lists unopened, so it couldn't be turned back
- [x] GIFs failed to save
- [x] White text on a white caption strip
- [ ] Remove background goes by colour, so it can't pick a person out of a busy scene
- [x] M4A isn't available in Firefox; sounds are saved as OGG there instead
- [ ] The recorder works with a simulated screen, camera and microphone; real ones are untested
- [ ] Sound and video tools and GIF to pictures don't run in the WebKit test build; real Safari is untested

## Recent files panel (1.5.0)

- [x] Dragging an older version of a file picked up the newest one
- [x] The new-file dot could show for files too big to keep
- [x] Undoing a delete failed in Safari's engine
- [x] Escape only closed the panel when it had focus

## Reliability (1.4.0)

Every file tool was given 12 kinds of awkward file (empty, cut short, random bytes, changed bytes, wrong type, very long or odd names), and every text tool 14 kinds of awkward text with every setting, in Chrome, Firefox and WebKit, the engine behind Safari.

- [x] Finished files could get names that Windows doesn't accept, or that were too long
- [x] Empty files and random data were turned into empty documents instead of being refused
- [x] A picture with the wrong ending kept that wrong ending
- [x] One very long line could freeze "Pull out links and emails" in Safari's engine
- [x] Saved files could fail to save in Safari's engine
- [x] A video limit lowered the picture size when it didn't need to
- [x] Large files work in Chrome: 1,000-page PDF, 100-megapixel photo, 200,000-row sheet, 600 MB file, 6-minute video
- [ ] The video reducer needs a browser that can make videos. It didn't run in the WebKit test build; real Safari is untested
- [ ] Not tested on real phones or a real Mac

## PDF to Word: extra pages

Page counts were measured by opening each Word file in LibreOffice. Microsoft Word has not been used for these checks.

| Test file | Original | 1.2.0 | 1.3.0 |
|---|---|---|---|
| Tax guide | 142 | 206 | 145 |
| Long report | 100 | 108 | 100 |
| Government standard | 80 | 89 | 80 |
| Paper, one column | 15 | 18 | 15 |
| Paper, two columns (TraceMonkey) | 14 | 17 | 14 |
| Paper, two columns (ResNet) | 12 | 18 | 13 |
| Form W-9 | 6 | 8 | 6 |
| Form 1040 | 2 | 4 | 4 |

- [x] Paragraphs wrapped onto more lines than in the PDF
- [x] Pages ran over by a line or two because the height was never worked out
- [x] Page numbers and footers were pushed to a page of their own
- [x] Flow charts, network diagrams and bar charts came out as broken tables
- [x] Pictures or tables next to each other were stacked
- [x] Columns started too low when a table reached the top of the page
- [x] Large tables with small tables inside their cells ran over the page (now a picture when nothing else fits)
- [ ] Very dense forms, such as Form 1040, take twice the pages and need touching up
- [ ] Three pages of the tax guide still run onto the next page
- [ ] The last page of the ResNet paper still runs over by a few lines
- [ ] Pages printed sideways come through as pictures, so their words can't be edited

## Photos

- [x] "Balanced" returned photos unchanged when they had been compressed before
- [x] "Resize" could make a file larger when the size stayed the same
- [x] No way to reach a minimum size, which many online forms ask for
- [ ] "Light" leaves a photo as it is when it can't be reduced without a visible change
- [ ] Animated images are refused, because only the first frame would survive

## Video

- [x] Size limits are met: checked at 0.3, 0.5 and 1 MB
- [x] An AV1 option made larger files than H.264 on the test PC, so it was left out
- [ ] AVI and WMV files can't be opened
- [ ] iPhone HEVC videos depend on the device being able to open them. Not tested
- [ ] Tested up to 6 minutes. Longer videos have not been tested

## Other converters

- [x] 15 Word, 9 PowerPoint and 6 of 7 Excel files convert to PDF without errors. The seventh is reported as empty
- [ ] EMF and WMF pictures in Office files are left out
- [ ] Excel colours set by conditional formatting are left out

## Windows app

- [x] An installed Docshift becomes Toolfold and keeps favourites and saved files
- [x] Old shortcuts, the old entry in Settings > Apps and the old copy are removed
- [x] Updates download, restart and reopen on the same page by themselves
- [x] A dropped connection made an update fail. It now carries on from where it stopped
- [ ] The app isn't signed, so Windows may show an "unknown publisher" warning
- [ ] Printing from the app has not been tested
