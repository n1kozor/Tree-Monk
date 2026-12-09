# Family-template fonts

Four typefaces are reused, unchanged, from `../../chart-fonts`. Both the regular
(400) and bold (700) files contain Latin and Latin Extended glyphs. Additional
unmodified Cyrillic subset files are bundled in this directory (see below).
No font CDN, remote stylesheet, font installation or network connection is
needed at runtime.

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

## Cyrillic coverage

On 2026-12-07 the official Google Fonts CSS API supplied the following unmodified
WOFF2 variable-font subsets. EB Garamond, Cormorant Garamond and Lora provide
their own Cyrillic designs. Libre Baskerville has no Cyrillic subset: for that
selection only, Cyrillic characters use the bundled Lora faces under the same
CSS family alias. Latin letters continue to use Libre Baskerville. Both font
licences are embedded when exporting this combination.

The regular (400) and bold (700) CSS faces share each variable-font binary,
matching the official Google Fonts stylesheet. All required weights and subsets
are loaded before registering a family, measuring names or enabling export.
The same `unicode-range` rules are used by the FontFace API and exported CSS:

- Cyrillic: `U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116`.
- Extended Cyrillic: `U+0460-052F,U+1C80-1C8A,U+2DE0-2DFF,U+A640-A69F`.

Shared Latin combining marks are excluded from these overrides. The font
binaries themselves have not been subsetted, renamed or otherwise modified.
FontTools verified all 66 Russian uppercase/lowercase letters, including
`Ё` and `ё`, in each basic Cyrillic file. It also verified supported weight
axes (EB Garamond: 400–800; Cormorant Garamond: 300–700; Lora: 400–700),
family versions and copyright records. The existing OFL texts exactly match
the corresponding official Google Fonts repository licences checked that day.

Official CSS sources:

- https://fonts.googleapis.com/css2?family=EB+Garamond:wght@400;700&display=swap
- https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400;700&display=swap
- https://fonts.googleapis.com/css2?family=Lora:wght@400;700&display=swap
- https://fonts.googleapis.com/css2?family=Libre+Baskerville:wght@400;700&display=swap (no Cyrillic faces)

| File | Unmodified Google Fonts download |
| --- | --- |
| `eb-garamond-v33-cyrillic-variable.woff2` | https://fonts.gstatic.com/s/ebgaramond/v33/SlGUmQSNjdsmc35JDF1K5GRxSDktYw.woff2 |
| `eb-garamond-v33-cyrillic-ext-variable.woff2` | https://fonts.gstatic.com/s/ebgaramond/v33/SlGUmQSNjdsmc35JDF1K5GR4SDktYw.woff2 |
| `cormorant-garamond-v21-cyrillic-variable.woff2` | https://fonts.gstatic.com/s/cormorantgaramond/v21/co3bmX5slCNuHLi8bLeY9MK7whWMhyjYrXtKgS4.woff2 |
| `cormorant-garamond-v21-cyrillic-ext-variable.woff2` | https://fonts.gstatic.com/s/cormorantgaramond/v21/co3bmX5slCNuHLi8bLeY9MK7whWMhyjYpHtKgS4.woff2 |
| `lora-v37-cyrillic-variable.woff2` | https://fonts.gstatic.com/s/lora/v37/0QIvMX1D_JOuMw77I-NP.woff2 |
| `lora-v37-cyrillic-ext-variable.woff2` | https://fonts.gstatic.com/s/lora/v37/0QIvMX1D_JOuMwf7I-NP.woff2 |

SHA-256:

```text
197ed98b8524dd8664aefb5d5ef4ca515d2df1ef90d3f771e19cb0893b95cc2b  eb-garamond-v33-cyrillic-variable.woff2
7738b6004721f3d23e4e284b1055120f0ac1fd96fd01e5786b58b3042998876c  eb-garamond-v33-cyrillic-ext-variable.woff2
017fab69b4be8ffc08ca312823327989ade6dc3d948f0afa125e12ec2e5e7ca1  cormorant-garamond-v21-cyrillic-variable.woff2
a4d7cf345b8091e1d2c8c5c8fa3bd0f9bb9d00bc8988185471db398ddb5ae4c4  cormorant-garamond-v21-cyrillic-ext-variable.woff2
c57d9ca3bd42e6bc093badc7744dd2059a78f66a3a4dc6ca40574480c870f553  lora-v37-cyrillic-variable.woff2
0e523e4bc3c6308f002a3208ea2990cb4f64282d4fbb67c12f5726d13b66eef6  lora-v37-cyrillic-ext-variable.woff2
```
