/* =========================================================
   Contract pack: the example behind "Try an example". An invented
   register and three short Word templates in our own wording, made
   in the browser. No real title, firm, bank account or people.
   Needs zip-lite.js. Exposes window.SBL_PACK_SAMPLES.
   ========================================================= */
(function () {
  "use strict";
  var W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  var PKG = "http://schemas.openxmlformats.org/package/2006/";
  var OFF = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/";
  var DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

  var REGISTER = [
    "Official copy of register of title",
    "Title number EX654321",
    "Edition date 14.06.2021",
    "– This official copy shows the entries on the register of title on",
    "08 DEC 2026 at 10:15:42.",
    "– Issued on 08 December 2026.",
    "",
    "A: Property Register",
    "This register describes the land and estate comprised in the title.",
    "EXAMPLESHIRE : NORTH EXAMPLE",
    "1 (14.06.2021) The Leasehold land shown edged with red on the plan of",
    "the above Title filed at the Registry and being Flat 4, Example House,",
    "12 Sample Street, Anytown (AN1 2BC).",
    "2 (14.06.2021) Short particulars of the lease(s) (or under-lease(s))",
    "under which the land is held:",
    "Date : 1 June 2021",
    "Term : 125 years from 1 January 2021",
    "Parties : (1) Example Freeholds Limited",
    "(2) Alice Sample",
    "",
    "B: Proprietorship Register",
    "This register specifies the class of title and identifies the owner.",
    "Title absolute",
    "1 (07.09.2024) PROPRIETOR: ROBERT SAMPLE and MARY SAMPLE of Flat 4,",
    "Example House, 12 Sample Street, Anytown AN1 2BC.",
    "2 (07.09.2024) The price stated to have been paid on 23 August 2024 was",
    "£245,000.",
    "",
    "C: Charges Register",
    "This register contains any charges and other matters that affect the land.",
    "1 (07.09.2024) REGISTERED CHARGE dated 23 August 2024.",
    "2 (07.09.2024) Proprietor: EXAMPLE BANK PLC (Co. Regn. No. 00000001) of",
    "1 Example Square, Anytown AN9 9ZZ.",
    "",
    "End of register"
  ].join("\n");

  /* one string per paragraph: "#" for a heading, a tab between label and wording */
  var DOCS = [
    { name: "Example contract.docx", lines: [
      "#Contract for sale", "",
      "Seller:\t[CLIENT 1 NAME IN CAPS LOCK] and [CLIENT 2 NAME IN CAPS LOCK] [both/\"\"] of [ADDRESS IN NORMAL FORMAT]",
      "Buyer:\tEXAMPLE HOMES LIMITED of 1 Example Square, Anytown AN9 9ZZ",
      "Property:\tThe leasehold property known as [ADDRESS AS PER THE TITLE REGISTER], held under a lease dated [LEASE DATE IN FORMAL FORMAT]",
      "Title number:\t[TITLE NUMBER]",
      "Incumbrances:\tThe entries on the register as at [TITLE REGISTER TIME, E.G. 01:02:03] on [TITLE REGISTER DATE, E.G. 01 JAN 09], except financial charges",
      "Price:\t£[PURCHASE PRICE IN FORMAT 900,000.00]"
    ] },
    { name: "Example completion replies.docx", lines: [
      "#Completion replies", "",
      "[FIRST LINE OF ADDRESS]", "[SURNAME WITH CAPITAL FIRST LETTER] to Example Homes Limited", "",
      "Charges to be redeemed:\tNone [IF REGISTERED CHARGE, “Charge in favour of [MORTGAGE LENDER NAME ON REGISTER] dated [DATE OF CHARGE]”]",
      "Undertaking to redeem:\tNot applicable [IF REGISTERED CHARGE, “Confirmed”]",
      "Our reference:\tEX/????", "",
      "Date:\t[CURRENT DATE]"
    ] },
    { name: "Example bank details letter.docx", lines: [
      "Our reference:\tEX/????", "Date:\t[CURRENT DATE]", "", "For the attention of [SOLICITOR NAME]", "",
      "Dear Sirs", "", "#[ADDRESS IN NORMAL ADDRESS PUNCTUATION]", "",
      "We confirm the details of our client account for the sale of this property:", "",
      "Sort code:\t00-00-00", "Account number:\t00000000", "Reference:\tEX/????", "", "Yours faithfully"
    ] }
  ];

  function esc(s) { return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
  function para(line) {
    var head = line[0] === "#";
    if (head) line = line.slice(1);
    var ppr = line.indexOf("\t") > -1 ? '<w:pPr><w:tabs><w:tab w:val="left" w:pos="2835"/></w:tabs><w:ind w:left="2835" w:hanging="2835"/></w:pPr>' : "";
    return "<w:p>" + ppr + line.split("\t").map(function (t, i) {
      return "<w:r>" + (head ? "<w:rPr><w:b/></w:rPr>" : "") + (i ? "<w:tab/>" : "") + '<w:t xml:space="preserve">' + esc(t) + "</w:t></w:r>";
    }).join("") + "</w:p>";
  }
  function make(d) {
    var files = [
      ["[Content_Types].xml", '<Types xmlns="' + PKG + 'content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>'],
      ["_rels/.rels", '<Relationships xmlns="' + PKG + 'relationships"><Relationship Id="rId1" Type="' + OFF + 'officeDocument" Target="word/document.xml"/></Relationships>'],
      ["word/_rels/document.xml.rels", '<Relationships xmlns="' + PKG + 'relationships"><Relationship Id="rId1" Type="' + OFF + 'styles" Target="styles.xml"/></Relationships>'],
      ["word/styles.xml", '<w:styles xmlns:w="' + W + '"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:sz w:val="22"/><w:lang w:val="en-GB"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>'],
      ["word/document.xml", '<w:document xmlns:w="' + W + '"><w:body>' + d.lines.map(para).join("") + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1304" w:right="1304" w:bottom="1304" w:left="1304" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>']
    ];
    return Promise.all(files.map(function (f) { return window.SBL_ZIP.makeEntry(f[0], DECL + f[1]); }))
      .then(function (es) { return { name: d.name, buf: window.SBL_ZIP.writeZip(es).buffer }; });
  }

  window.SBL_PACK_SAMPLES = { register: REGISTER, templates: function () { return Promise.all(DOCS.map(make)); } };
})();
