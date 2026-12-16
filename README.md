# sbakerlaw.co.uk

Small, practical tools for residential conveyancing files in England and Wales, built as a personal portfolio by a conveyancing paralegal. Live at [sbakerlaw.co.uk](https://sbakerlaw.co.uk).

"S Baker Law" is the title of this site only. It is not a law firm, it is not regulated by the SRA, and nothing here is legal advice.

## The tools

| Page | What it does |
| --- | --- |
| `postcode-lookup.html` | Finds the local authority for a postcode and whether its LLC1 search is now with HM Land Registry. |
| `contacts.html` | Published contact details for HMLR, HMRC, regulators, search providers and others. |
| `fee-comparison.html` | Estimates legal fees and disbursements from three firms' published prices, dated when read. |
| `checklist.html` | A file checklist that adapts to the matter (sale, purchase, leasehold, mortgage and so on). |
| `protocol-forms.html` | Takes the TA6, TA7 or TA10 one plain-English question at a time, then fills in the PDF. |
| `form-prefill.html` | Fills the opening section of the TA forms (or any fillable PDF) from one set of matter details. |
| `enquiries.html` | Builds pre-contract enquiries from suggested wording, with an optional title register check. |
| `title-extractor.html` | Pulls the title number, official copy date and time, proprietors, address, lease date, local authority and charges out of an official copy, each ready to copy into a contract. |
| `budget-calculator.html` | Works out the cost of a sale, purchase or both, including SDLT and the HMLR fee. |
| `pdf-merger.html` | Merges, reorders, rotates, splits, fills in and annotates PDFs. |

Under the Resources menu:

| Page | What it does |
| --- | --- |
| `call-log.html` | A daily telephone log. One typed line per call is sorted into time, reference, extension to dial, name, number, subject and notes, and the day downloads as a Word file built in the browser (`docx-lite.js`). |
| `scan-table.html` | Reads a scanned PDF of forms, such as matter opening forms, one page to a row, and puts the details under the right column headings, ready to copy into Excel in one go. Text is read in the browser with a self-hosted copy of Tesseract. |
| `mirror-will.html` | Makes the mirror of a will saved in Word: the testator and their partner swap names, and where they are a man and a woman the pronouns and words such as husband and wife that refer to them are turned round, leaving those about anyone else alone. Every change is shown for checking, and the .docx is rewritten in the browser with its formatting kept (`mirror-engine.js`). |

## How it is built

- Plain HTML, CSS and JavaScript, with no framework, build step or back-end. Hosted on GitHub Pages.
- Everything runs in the browser. No file or answer is uploaded, there are no analytics or cookies, and fonts are served from this site. The file checklist, the form pre-filler and the call log keep a small amount in the browser's own storage, which can be cleared from the page.
- The PDF tools use [pdf-lib](https://pdf-lib.js.org/) and [PDF.js](https://mozilla.github.io/pdf.js/), copied into `assets/js`.
- Scanned Form to Table reads text with [Tesseract.js](https://github.com/naptha/tesseract.js) 7.0.0 and its English model, copied into `assets/js/ocr` (Apache License 2.0), so no page image leaves the browser.
- Rates and fees (SDLT, HMLR Scale 1, firms' prices) each carry the date they were read and a link to the source. They need checking again after each Budget or fee change.
- `tools/build-postcode-data.py` builds the postcode tables from ONS open data and HM Land Registry's list of migrated councils.
- I designed the tools around problems from my own files and used AI coding tools to help write and check the code.

## Data and licences

- Postcode data: Office for National Statistics, Open Government Licence v3.0. Contains OS data © Crown copyright and database right, and Royal Mail data © Royal Mail copyright and database right.
- The Law Society's TA forms and notes are not included. The form tools work on licensed copies a firm already holds, and their guidance is written in plain English of my own.
- Fonts: Cormorant Garamond, Manrope and JetBrains Mono, under the SIL Open Font License (see `assets/fonts`).
