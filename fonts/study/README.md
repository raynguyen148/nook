# Study theme fonts

Study bundles Bricolage Grotesque (display, 600–800), Nunito (UI, 400–800),
and Newsreader (reading, 400–700, roman and italic) as local WOFF2 variable
fonts. Each family includes Vietnamese, Latin Extended, and Latin subsets.
They load only through the active Study stylesheet. No external font request
is made at runtime; the Service Worker caches every subset for offline use.

The families follow the public font declarations on AIO English. Display and
UI use the verified reference families; Newsreader is the reference's declared
reading family.

Source: Google Fonts CSS API v2, served from fonts.gstatic.com
(Bricolage Grotesque v9, Nunito v32, Newsreader v26).
Font files are unmodified. Each family's SIL Open Font License 1.1 and
copyright notice are included alongside the files:

- [Bricolage Grotesque](https://github.com/google/fonts/tree/main/ofl/bricolagegrotesque):
  [license](bricolagegrotesque-OFL.txt)
- [Nunito](https://github.com/google/fonts/tree/main/ofl/nunito):
  [license](nunito-OFL.txt)
- [Newsreader](https://github.com/google/fonts/tree/main/ofl/newsreader):
  [license](newsreader-OFL.txt)
