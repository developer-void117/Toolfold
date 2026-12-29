# Toolfold

115 tools for PDFs, documents, photos, sound, video, data, text, code and everyday sums. Everything runs in the browser and nothing is uploaded.

**[Open the website](https://developer-void117.github.io/Toolfold/)** or **[download the Windows app](https://github.com/developer-void117/Toolfold/releases/latest/download/Toolfold.exe)**

## Open it

Double-click `index.html`. There is nothing to install and no server. Keep the whole folder together.

To put it online, upload this folder to any static host such as GitHub Pages, Netlify or Cloudflare Pages. Files are still processed on each visitor's own device.

Until version 1.2.0 this was called Docshift. Some names inside the code still say so, because saved files are stored under them.

## Where things are

- `index.html`, `style.css`: the page and its look. Light and dark colours are at the top of `style.css`.
- `js/theme.js`: picks light or dark before the page is drawn.
- `js/core.js`: shared helpers, saved data and the tool list.
- `js/app.js`: menu, home page, search and the shared tool layouts.
- `js/art.js`: the drawings for tools and files. Give a new tool a scene there.
- `js/paper.js`: draws PDF pages with its own fonts. `word.js`, `slides.js` and `sheets.js` use it to turn Office files into PDFs.
- `js/pdf.js`, `pages.js`, `docs.js`, `images.js`, `pictures.js`, `video.js`, `sound.js`, `scan.js`, `everyday.js`, `text.js`, `calc.js`, `craft.js`: the tools.
- `vendor/`: the open-source libraries, with their licences.

## Add a tool

Call `tool({...})` in any of the tool files. It appears in its tab, search and counts by itself.

    tool({
      id: 'reverse-text', name: 'Reverse text', desc: 'Turn text back to front.',
      icon: 'type', cat: 'text',
      fn: text => [...text].reverse().join(''),
    });

## What is stored

Finished files (the last 60, up to 400 MB), favourites, unfinished text and choices are kept in the browser. Passwords and files from the Security tools, Protect PDF and Unlock PDF are not. Clearing browser data removes everything.

## Limits

- PDF to Word is worked out from the layout. Reports and papers keep their columns, tables and pictures. Dense forms and page designs need touching up.
- Office files use built-in fonts with the same letter widths as Arial, Times New Roman, Courier New, Calibri and Cambria. Other fonts are swapped for the closest of these.
- Excel to PDF doesn't show colours that come from conditional formatting. EMF and WMF pictures in Office files are skipped.
- Text recognition reads printed English and similar Latin letters.
- Older `.doc` and `.ppt` files aren't supported in the browser.


## Windows app

`desktop/build.cmd` puts this whole site inside one file, `desktop/build/Toolfold.exe` (needs the Visual Studio C++ tools and CMake). Raise the version in `desktop/CMakeLists.txt` for each release and attach `Toolfold.exe` to a GitHub release; the app's Check for updates button looks there. Rebuild after changing the site.

## Thanks

Several tools added in 1.6.0 were inspired by [ToolBox by Vishal Arora](https://github.com/jellykitsite/jellykitsite.github.io) (MIT licence). They were written from scratch for Toolfold. Tighter JPG and PNG files come from MozJPEG and OxiPNG, as packaged by jSquash.
