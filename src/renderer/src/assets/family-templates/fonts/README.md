# Family-template fonts

Four typefaces are reused, unchanged, from `../../chart-fonts`. Both the regular
(400) and bold (700) files contain Latin and Latin Extended glyphs. No font CDN,
remote stylesheet, font installation or network connection is needed at runtime.

All four families use the SIL Open Font License 1.1. Their complete copyright
notices and licenses are preserved here, downloaded from the official Google
Fonts repository on 2026-12-06. The selected font's license is also bundled into
the exported `@font-face` CSS by `lib/templateFonts.ts`.

| Family | Font version | Project / designer source | Exact license source |
| --- | --- | --- | --- |
| EB Garamond | 1.003 | https://github.com/octaviopardo/EBGaramond12 | https://raw.githubusercontent.com/google/fonts/main/ofl/ebgaramond/OFL.txt |
| Cormorant Garamond | 4.001 | https://github.com/CatharsisFonts/Cormorant | https://raw.githubusercontent.com/google/fonts/main/ofl/cormorantgaramond/OFL.txt |
| Libre Baskerville | 2.005 | https://github.com/impallari/Libre-Baskerville | https://raw.githubusercontent.com/google/fonts/main/ofl/librebaskerville/OFL.txt |
| Lora | 3.008 | https://github.com/cyrealtype/Lora-Cyrillic | https://raw.githubusercontent.com/google/fonts/main/ofl/lora/OFL.txt |

The license permits use, embedding and redistribution with software, including
commercial use, under its conditions. These fonts are not sold separately and
the font binaries have not been modified. The `TreeMonk Template ...` names are
CSS aliases only; the original font names and metadata remain intact.

## Verification

On 2026-12-06 all eight WOFF2 files were opened with FontTools and their Unicode
character maps checked for `ÁÉÍÓÖŐÚÜŰáéíóöőúüű`, the en dash and dagger. Every
file contains every checked character. The binary copyright fields match the
family copyright holders recorded in these licenses. Both weights are static
fonts with OS/2 weight classes 400 and 700 respectively. Requests for CSS weight
600 resolve to the included 700 face using standard font matching.

SHA-256 of the existing, reused assets:

```text
acac3a2de2d750f0f67a093016cf535e031673dca147629147af4fc88dbc2937  eb-garamond-v33-latin_latin-ext-regular.woff2
fea02066b24cbc51ff3624d514caaa43dffa56381f984baadb17803757466026  eb-garamond-v33-latin_latin-ext-700.woff2
1e33e266a4f1446d88fcd7586f585f0c7b5cf794a92b91b80615d4a3808a769d  cormorant-garamond-v21-latin_latin-ext-regular.woff2
91e84a0a78acc54a0ddcdeb5d5303ccee8f2afa7bdd4b02c17aca3f7fe498c98  cormorant-garamond-v21-latin_latin-ext-700.woff2
65be7ba106a17a7f05323f3e1267a174745d384346275d0bf7629e490667d0e2  libre-baskerville-v24-latin_latin-ext-regular.woff2
5269b0c383492a6898c16cdf2aa077ad3870401c0ff332d8f1a232580370b469  libre-baskerville-v24-latin_latin-ext-700.woff2
beee5167ef2865acb2e6aa36af649afe70c75794e25dd0f679cf6fe39932052c  lora-v37-latin_latin-ext-regular.woff2
60d89600e08ff89854a8f64dafd609d6d25a8e2f3cd6baa58cc4dc037eaeca9d  lora-v37-latin_latin-ext-700.woff2
```
