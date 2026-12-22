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
| `contract-pack.html` | Reads a title register and fills in the user's own Word templates, such as a contract, completion replies and a bank details letter, three at a time. Bracketed instructions in the template (`[TITLE NUMBER]`, `[IF REGISTERED CHARGE, "Yes"]`) say what goes where; the .docx is rewritten in the browser with its formatting kept, and gaps are highlighted (`pack-engine.js`). |
| `budget-calculator.html` | Works out the cost of a sale, purchase or both, including SDLT and the HMLR fee. |
| `pdf-merger.html` | Merges, reorders, rotates, splits, fills in and annotates PDFs. Presets take the TA6, TA7 and TA10 completed online with the scanned signed pages, work out which is which, put each form in its own column, swap the unsigned back page for the signed one and export each form flattened (`ta-signed.js`). |

Under the Resources menu:

| Page | What it does |
| --- | --- |
| `call-log.html` | A daily telephone log. One typed line per call is sorted into time, reference, extension to dial, name, number, subject and notes, and the day downloads as a Word file built in the browser (`docx-lite.js`). |
| `scan-table.html` | Reads a scanned PDF of forms, such as matter opening forms, one page to a row, and puts the details under the right column headings, ready to copy into Excel in one go. Text is read in the browser with a self-hosted copy of Tesseract. |
| `cost-sheet.html` | Checks a handwritten sheet of costs. A scan is marked into columns and read one cell at a time, each guess shown on the scan to confirm with Enter or correct, then every row is checked as C + A − B = D and every column totalled. Sheets with a long box for the pounds and a short one for the pence are recognised, and writing that strays over the line between them is still read as one amount. It learns the writer's figures as it goes and can save them to a file for next time. A separate section file holds a picture of the marked section with the guesses and corrections, for looking into a sheet that read badly (`cost-read.js`, `cost-model.js`). |
| `mirror-will.html` | Makes the mirror of a will saved in Word: the testator and their partner swap names, and where they are a man and a woman the pronouns and words such as husband and wife that refer to them are turned round, leaving those about anyone else alone. Every change is shown for checking, and the .docx is rewritten in the browser with its formatting kept (`mirror-engine.js`). |
| `camera-capture.html` | Takes a photo with a phone's camera (or opens a saved one), reads its text in the browser, and lets the user tap each line into their own ordered columns, each of a set kind: name, date, address, postcode, telephone, email, reference or amount. Values are tidied as they go in, addresses are checked against the postcode with an offline street lookup, and the rows copy into Excel or go to the letter writer. |
| `letter-writer.html` | Fills a built-in standard letter, or the user's own Word template with `{Name}`, `«Name»`, `[Name]` or merge-field placeholders, from the captured rows, rows pasted from Excel or typed details, and downloads the letters as one Word file with each on its own page (`letter-engine.js`, `zip-lite.js`). |

## How it is built

- Plain HTML, CSS and JavaScript, with no framework, build step or back-end. Hosted on GitHub Pages.
- Everything runs in the browser. No file or answer is uploaded, there are no analytics or cookies, and fonts are served from this site. The file checklist, the form pre-filler, the call log, the camera capture's column choices and the letter writer's firm details keep a small amount in the browser's own storage, which can be cleared from the page.
- The PDF tools use [pdf-lib](https://pdf-lib.js.org/) and [PDF.js](https://mozilla.github.io/pdf.js/), copied into `assets/js`.
- Scanned Form to Table, Camera Text Capture and the TA form presets read text with [Tesseract.js](https://github.com/naptha/tesseract.js) 7.0.0 and its English model, copied into `assets/js/ocr` (Apache License 2.0), so no page image leaves the browser.
- Cost Sheet Checker reads figures with a small neural network of its own (about 47,000 weights), trained by `tools/cost-model` on NIST Special Database 19 and run in plain JavaScript. It loads only on that page.
- Rates and fees (SDLT, HMLR Scale 1, firms' prices) each carry the date they were read and a link to the source. They need checking again after each Budget or fee change.
- `tools/build-address-data.py` builds the street lists in `assets/addr`, one file per postcode area, so the address lookup asks this site for an area such as `SW` and never for a full postcode.
- `tools/build-postcode-data.py` builds the postcode tables from ONS open data and HM Land Registry's list of migrated councils.
- I designed the tools around problems from my own files and used AI coding tools to help write and check the code.

## Data and licences

- Postcode data: Office for National Statistics, Open Government Licence v3.0. Contains OS data © Crown copyright and database right, and Royal Mail data © Royal Mail copyright and database right.
- Street lists for the address lookup (`assets/addr`): ONS Postcode Directory (February 2026) and OS Open Names (April 2026), Open Government Licence v3.0, taken from the npm package `uk-address-lookup` 0.1.0. Contains OS data © Crown copyright and database right 2026; contains Royal Mail data © Royal Mail copyright and database right 2026. Northern Ireland is left out.
- The Law Society's TA forms and notes are not included. The form tools work on licensed copies a firm already holds, and their guidance is written in plain English of my own.
- Cost Sheet Checker's figure reader was trained on [NIST Special Database 19](https://www.nist.gov/srd/nist-special-database-19), handwritten forms published by the US National Institute of Standards and Technology. None of the handwriting is included in this site.
- Fonts: Cormorant Garamond, Manrope and JetBrains Mono, under the SIL Open Font License (see `assets/fonts`).
