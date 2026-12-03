/* =========================================================
   Adaptive file checklist: matter types, questions and stages.
   Each item: t = text, h = hint (optional), if = condition (optional),
   d = key date shown beside the item (optional).
   Conditions: "lease", "!unreg", "mort|newmort", "route=statutory", "a&b".
   k = key other items can refer to; w = keys of items that must be done
   (or not apply) first. Stages carry p = "pre" (before exchange),
   "ex" (exchange to completion) or "post" (after completion), which
   decides which side of the printed strip they go on.
   Everything here is static. Nothing is fetched or sent anywhere.
   ========================================================= */
window.CHECKLIST_DATA = (function () {

  /* England and Wales bank holidays, for working-day sums.
     2025 to 2027 from gov.uk/bank-holidays (read 2 December 2026).
     2028 follows the usual pattern and should be checked once gov.uk publishes it. */
  var bankHolidays = [
    "2025-01-01", "2025-04-18", "2025-04-21", "2025-05-05", "2025-05-26", "2025-08-25", "2025-12-25", "2025-12-26",
    "2026-01-01", "2026-04-03", "2026-04-06", "2026-05-04", "2026-05-25", "2026-08-31", "2026-12-25", "2026-12-28",
    "2027-01-01", "2027-03-26", "2027-03-29", "2027-05-03", "2027-05-31", "2027-08-30", "2027-12-27", "2027-12-28",
    "2028-01-03", "2028-04-14", "2028-04-17", "2028-05-01", "2028-05-29", "2028-08-28", "2028-12-25", "2028-12-26"
  ];

  /* Date fields the user can enter. "if" limits a field to certain answers. */
  var dateFields = {
    instruction: { label: "Instruction date" },
    exchange:    { label: "Exchange date", hint: "Target or actual." },
    completion:  { label: "Completion date" },
    searches:    { label: "Search results dated" },
    os1:         { label: "Official search (OS1/OS2) date", hint: "The search date on the result. Priority runs from here." },
    k16:         { label: "Land charges search (K15/K16) date", hint: "The date of the certificate." },
    offer:       { label: "Mortgage offer expires" },
    s42:         { label: "Section 42 notice served" },
    counter:     { label: "Counter-notice given" }
  };

  var common = {
    file: [
      { t: "Conflict check completed and file opened on the case management system" },
      { t: "Client care letter and terms of business sent, and signed copy returned" }
    ],
    close: [
      { t: "Ledger cleared: all bills paid, no residual balance" },
      { t: "File ready for closing and archiving", h: "Note the destruction date under the firm's retention policy." }
    ]
  };

  var types = {

    /* ================================================== PURCHASE */
    purchase: {
      label: "Purchase",
      keep: 15,
      questions: [
        { k: "lease",    t: "The property is leasehold" },
        { k: "mort",     t: "The buyer has a mortgage" },
        { k: "joint",    t: "There is more than one buyer" },
        { k: "newbuild", t: "It is a new build bought from a developer" },
        { k: "unreg",    t: "The title is not yet registered" },
        { k: "gift",     t: "Part of the deposit is a gift" },
        { k: "linked",   t: "It is linked to a sale we are also handling" }
      ],
      dates: ["instruction", "searches", "offer|mort", "exchange", "completion", "os1|!unreg", "k16"],
      stages: [
        { title: "Instruction and onboarding", p: "pre", items: common.file.concat([
          { t: "ID and address verified for every buyer", h: "Electronic check, plus certified documents where the check is not conclusive." },
          { t: "Anti-money laundering risk assessment recorded on file" },
          { t: "Source of funds and source of wealth evidence received and checked", h: "Statements covering the period the firm's policy sets, with any large credits explained." },
          { t: "Gifted deposit: gift letter signed, giftor's ID and source of funds checked", if: "gift", h: "Confirm in writing that the gift is not repayable and gives the giftor no interest in the property." },
          { t: "Memorandum of sale received from the estate agent and details checked" },
          { t: "Buyer's SDLT position confirmed: first-time buyer, replacing a main home or additional property" },
          { t: "Lender and broker details noted, and mortgage instructions received", if: "mort" },
          { t: "Payment on account received for searches" }
        ]) },
        { title: "Contract pack and searches", p: "pre", items: [
          { t: "Draft contract, official copies and title plan received from the seller's solicitors" },
          { t: "Epitome of title received; root of title at least 15 years old and the chain of ownership checked", if: "unreg" },
          { t: "Search of the index map (SIM) ordered and result checked", if: "unreg" },
          { t: "Property information form (TA6) and fittings and contents form (TA10) received" },
          { t: "Leasehold information form (TA7), copy lease and management pack received", if: "lease" },
          { t: "Searches ordered: local authority, drainage and water, environmental", h: "Add location searches where needed, such as coal mining, chancel repair or flood.", d: "searches" },
          { t: "Search results received, reviewed and any issues raised", k: "searchRes" },
          { t: "Title checked: sellers match the registered proprietors; restrictions, charges, covenants, easements and the plan reviewed", k: "title" },
          { t: "Lease reviewed: term left, ground rent, service charge, repairs, alterations and letting", if: "lease", h: "Check the term left against the lender's minimum." },
          { t: "Management pack checked: service charge accounts, planned major works, reserve fund, insurance and building safety", k: "mpack", if: "lease" },
          { t: "New build: warranty cover note, estate plan, and road and sewer adoption agreements (sections 38 and 104) checked", if: "newbuild" },
          { t: "New build: developer's exchange deadline and build completion long-stop date noted", if: "newbuild" },
          { t: "Pre-contract enquiries raised" },
          { t: "Replies to enquiries received and checked; anything outstanding chased", k: "replies" },
          { t: "Mortgage offer received; conditions, special conditions and expiry checked", k: "offer", if: "mort", d: "offer" },
          { t: "Lender's instructions checked against the UK Finance Mortgage Lenders' Handbook (Part 2)", if: "mort" },
          { t: "Lender told of anything its instructions require, such as a gifted deposit or developer incentives", if: "mort" }
        ] },
        { title: "Report and signing", p: "pre", items: [
          { t: "Report on title, searches and contract sent to the client", k: "report", w: ["searchRes", "replies", "title", "mpack", "offer"] },
          { t: "Contract signed by every buyer", k: "signed", w: ["report"] },
          { t: "TR1 approved; buyers have signed it too if it contains declarations or covenants" },
          { t: "Mortgage deed signed and witnessed", if: "mort" },
          { t: "Joint ownership explained: joint tenants or tenants in common, and whether a declaration of trust is needed", if: "joint" },
          { t: "Deposit received in cleared funds and matched to the source of funds evidence", k: "deposit" },
          { t: "Buildings insurance arranged from exchange", k: "insurance", if: "!lease", h: "Lender's interest noted on the schedule where there is a mortgage." },
          { t: "Landlord's buildings insurance checked against the lender's requirements", if: "lease" },
          { t: "Exchange and completion dates co-ordinated with the related sale file", k: "linkDates", if: "linked" },
          { t: "Completion date agreed with the client, the seller's solicitors and the chain", k: "date" }
        ] },
        { title: "Exchange", p: "ex", items: [
          { t: "Contracts exchanged and the Law Society formula used recorded on file", s: "Contracts exchanged", k: "exchange", w: ["signed", "deposit", "insurance", "date", "offer", "linkDates"], d: "exchange" },
          { t: "Completion date diarised", d: "completion" },
          { t: "Exchange letter to client" },
          { t: "Exchange letter to seller's solicitors" },
          { t: "Estate agent told of exchange" },
          { t: "Certificate of title submitted to the lender and funds requested", k: "cot", w: ["exchange"], if: "mort", d: "cotDue" },
          { t: "Lender called to confirm the certificate of title is received and funds will be released", w: ["cot"], if: "mort" },
          { t: "Official search with priority (OS1, or OS2 for part) ordered", k: "os1", w: ["exchange"], if: "!unreg" },
          { t: "OS1/OS2 result received and checked; no new entries", k: "os1Res", w: ["os1"], if: "!unreg", d: "os1Expiry" },
          { t: "K16 bankruptcy search ordered against every buyer", k: "lcOrd", if: "!unreg" },
          { t: "K15 full land charges search ordered against every estate owner", k: "lcOrd", if: "unreg" },
          { t: "Land charges result clear, and priority covers completion", k: "lcRes", w: ["lcOrd"], d: "k16Expiry" }
        ] },
        { title: "Before completion", p: "ex", items: [
          { t: "ID and anti-money laundering checks complete and in date" },
          { t: "Mortgage advance received and checked against the offer and statement", k: "advance", w: ["cot"], if: "mort" },
          { t: "Mortgage advance printout given to accounts", if: "mort" },
          { t: "Replies to requisitions on title (TA13) received and checked", k: "reqs", w: ["exchange"], h: "Includes the seller's solicitors' undertaking to discharge their client's mortgage." },
          { t: "Seller's solicitors' bank account check requested", h: "For example Lawyer Checker or a similar verification service." },
          { t: "Bank account check result received and clear", k: "bankCheck" },
          { t: "Completion statement received from the seller's solicitors", k: "compStmt", w: ["exchange"], h: "With service charge and ground rent apportionments for a leasehold." },
          { t: "Completion statement and bill prepared and sent to the client, including SDLT", k: "bill", w: ["compStmt"] },
          { t: "Balance of funds received from the client (if needed)", k: "balance", w: ["bill"] },
          { t: "Sale proceeds figure confirmed from the related sale file", if: "linked" },
          { t: "Client's bank details received for any surplus (if needed)" },
          { t: "Bank details confirmed with the client by phone on a number already held", k: "bankOk" },
          { t: "SDLT return prepared and approved by the client" },
          { t: "Deed of covenant and certificate of compliance arranged with the management company", if: "lease" },
          { t: "All signed documents received", k: "docs" }
        ] },
        { title: "Completion day", p: "ex", items: [
          { t: "Related sale completed and proceeds received", k: "saleDone", if: "linked" },
          { t: "Completion monies sent to the seller's solicitors", k: "sent", w: ["advance", "os1Res", "lcRes", "reqs", "bankCheck", "balance", "docs", "saleDone"] },
          { t: "Seller's solicitors confirm funds received and keys released", k: "keys", w: ["sent"] },
          { t: "Completion confirmed to the client by phone" }
        ] },
        { title: "After completion", p: "post", items: [
          { t: "Client's address updated on the case management system" },
          { t: "Reminder diarised for the OS1/OS2 priority expiry", if: "!unreg", d: "os1Expiry" },
          { t: "Letter to client confirming completion, enclosing the post-completion list" },
          { t: "Letter to seller's solicitors confirming completion" },
          { t: "SDLT return submitted online and SDLT5 certificate saved", k: "sdlt", w: ["sent"], d: "sdltDue" },
          { t: "SDLT paid to HMRC", d: "sdltDue" },
          { t: "Notice of transfer (and of charge) served on the landlord or management company with fees", if: "lease", d: "noticeDue" },
          { t: "Receipted notices returned", if: "lease" },
          { t: "TR1 and the seller's mortgage discharge (DS1 or e-DS1 confirmation) chased if not received", k: "discharge", w: ["sent"] },
          { t: "Certificate of compliance chased from the landlord or management company", k: "coc", w: ["sent"], if: "lease" }
        ] },
        { title: "Registration and closing", p: "post", items: [
          { t: "AP1 submitted within the priority period", k: "ap1", w: ["sdlt", "discharge", "coc"], if: "!unreg", d: "os1Expiry", h: "With the TR1, mortgage deed, discharge, certificate of compliance for any restriction, and ID evidence for anyone unrepresented." },
          { t: "FR1 first registration submitted within two months", k: "ap1", w: ["sdlt"], if: "unreg", d: "firstReg", h: "With the deeds, a list in duplicate (DL), the K15 result, the transfer and the mortgage." },
          { t: "HM Land Registry requisitions answered (if any)" },
          { t: "New title received from HM Land Registry and checked", k: "newTitle", w: ["ap1"] },
          { t: "Registered title sent to the client with any relevant documents", w: ["newTitle"] },
          { t: "Registered title sent to the lender, if its instructions require it", if: "mort" }
        ].concat(common.close) }
      ]
    },

    /* ================================================== SALE */
    sale: {
      label: "Sale",
      keep: 6,
      questions: [
        { k: "lease",  t: "The property is leasehold" },
        { k: "mort",   t: "There is a mortgage to redeem" },
        { k: "htb",    t: "There is a Help to Buy equity loan to repay" },
        { k: "pr",     t: "The sellers are personal representatives (probate sale)" },
        { k: "unreg",  t: "The title is not yet registered" },
        { k: "linked", t: "It is linked to a purchase we are also handling" }
      ],
      dates: ["instruction", "exchange", "completion"],
      stages: [
        { title: "Instruction and onboarding", p: "pre", items: common.file.concat([
          { t: "ID and address verified for every seller and anyone else with an interest" },
          { t: "Sellers checked against the registered proprietors", h: "Take extra care with fraud warning signs: no mortgage, an absent or overseas owner, a tenanted property or a recent change of contact details." },
          { t: "Grant of probate or letters of administration seen; every personal representative will sign", if: "pr" },
          { t: "Anti-money laundering risk assessment recorded on file" },
          { t: "Memorandum of sale received from the estate agent and the commission terms noted" },
          { t: "Official copies, title plan and any filed documents downloaded" },
          { t: "Title deeds obtained and epitome prepared", if: "unreg" },
          { t: "Initial redemption statement requested from the lender", if: "mort" },
          { t: "Help to Buy redemption started and a RICS valuation instructed", if: "htb", h: "The valuation must still be valid when the loan is repaid." },
          { t: "Management pack ordered from the landlord or managing agent; client told of the fee", if: "lease" },
          { t: "Client has completed the TA6 and TA10", h: "The Protocol Form Filler on this site can help." },
          { t: "Client has completed the TA7", if: "lease" },
          { t: "Supporting documents gathered: planning, building regulations, certificates, guarantees and warranties" }
        ]) },
        { title: "Contract pack and enquiries", p: "pre", items: [
          { t: "Draft contract prepared", k: "draft" },
          { t: "Contract pack sent to the buyer's solicitors", k: "pack", w: ["draft"] },
          { t: "Management pack and lease sent to the buyer's solicitors", if: "lease" },
          { t: "Enquiries received and passed to the client", k: "enq", w: ["pack"] },
          { t: "Replies to enquiries sent", w: ["enq"] },
          { t: "Any title problems resolved", h: "For example indemnity insurance, a statutory declaration or a retrospective consent." }
        ] },
        { title: "Signing", p: "pre", items: [
          { t: "Contract signed by every seller", k: "signed" },
          { t: "TR1 signed and witnessed by every seller" },
          { t: "Deposit agreed, and whether it can be used on the related purchase", if: "linked" },
          { t: "Completion date agreed with the client and the chain", k: "date" },
          { t: "Sale and purchase ready to exchange together", k: "linkReady", if: "linked" },
        ] },
        { title: "Exchange", p: "ex", items: [
          { t: "Contracts exchanged and the Law Society formula used recorded on file", s: "Contracts exchanged", k: "exchange", w: ["signed", "date", "linkReady"], d: "exchange" },
          { t: "Completion date diarised", d: "completion" },
          { t: "Exchange letter to client" },
          { t: "Exchange letter to buyer's solicitors" },
          { t: "Estate agent told of exchange and asked for the commission invoice" }
        ] },
        { title: "Before completion", p: "ex", items: [
          { t: "Redemption statement dated for completion received", k: "redemption", w: ["exchange"], if: "mort" },
          { t: "Help to Buy redemption figure received and still in date", if: "htb" },
          { t: "Replies to requisitions on title (TA13) sent", w: ["exchange"] },
          { t: "Undertaking to discharge the mortgage given in the TA13 and recorded", if: "mort" },
          { t: "Service charge and ground rent apportionments agreed; any retention agreed", if: "lease" },
          { t: "Client's bank details for the proceeds received" },
          { t: "Bank details confirmed with the client by phone on a number already held", k: "bankOk" },
          { t: "Completion statement and bill sent to the client", k: "bill", w: ["redemption"] },
          { t: "Net proceeds figure passed to the purchase file", if: "linked" }
        ] },
        { title: "Completion day", p: "ex", items: [
          { t: "Completion monies received from the buyer's solicitors", k: "funds", w: ["exchange"] },
          { t: "Completion confirmed to the buyer's solicitors; agent told to release keys", w: ["funds"] },
          { t: "Mortgage redeemed by same-day transfer", k: "redeemed", w: ["funds"], if: "mort" },
          { t: "Help to Buy equity loan repaid", w: ["funds"], if: "htb" },
          { t: "Estate agent's commission paid", w: ["funds"] },
          { t: "Proceeds sent to the related purchase", w: ["funds", "redeemed"], if: "linked" },
          { t: "Balance sent to the client's confirmed account", w: ["funds", "redeemed", "bankOk"] },
          { t: "Completion confirmed to the client" }
        ] },
        { title: "After completion and closing", p: "post", items: [
          { t: "Letter to client confirming completion with the final statement" },
          { t: "TR1 and any other completion documents sent to the buyer's solicitors" },
          { t: "Lender's DS1 or e-DS1 confirmation obtained and sent to the buyer's solicitors", k: "ds1", w: ["redeemed"], if: "mort" },
          { t: "Undertaking to discharge marked as complied with", w: ["ds1"], if: "mort" },
          { t: "Help to Buy charge release obtained and sent on", if: "htb" },
          { t: "Managing agent told of the sale", if: "lease" }
        ].concat(common.close) }
      ]
    },

    /* ================================================== REMORTGAGE */
    remortgage: {
      label: "Remortgage",
      questions: [
        { k: "lease",    t: "The property is leasehold" },
        { k: "redeem",   t: "There is an existing mortgage to redeem" },
        { k: "cash",     t: "The client is raising extra money" },
        { k: "occupier", t: "Someone aged 17 or over lives there but is not a borrower" },
        { k: "unreg",    t: "The title is not yet registered" }
      ],
      dates: ["instruction", "offer", "completion", "os1|!unreg", "k16"],
      stages: [
        { title: "Instruction and onboarding", p: "pre", items: common.file.concat([
          { t: "Instructions received from the lender and panel requirements noted" },
          { t: "ID and address verified for every borrower" },
          { t: "Anti-money laundering risk assessment recorded on file" },
          { t: "Official copies obtained; borrowers match the registered proprietors", if: "!unreg" },
          { t: "Title deeds obtained, epitome checked and search of the index map (SIM) ordered", if: "unreg" },
          { t: "Mortgage offer received; conditions and expiry checked", d: "offer" },
          { t: "Redemption statement requested from the existing lender", if: "redeem" },
          { t: "Purpose of the extra borrowing recorded; any debts the lender requires paid off noted", if: "cash" },
          { t: "Occupier's consent or waiver signed", if: "occupier" },
          { t: "Searches ordered, or no-search indemnity insurance arranged if the lender allows it" },
          { t: "Lease checked against the lender's requirements: term left, ground rent, building safety", if: "lease" },
          { t: "Buildings insurance confirmed and the new lender's interest noted" }
        ]) },
        { title: "Before completion", p: "ex", items: [
          { t: "Mortgage deed signed and witnessed" },
          { t: "Completion date agreed with the client" },
          { t: "Certificate of title submitted and funds requested", d: "cotDue" },
          { t: "Official search with priority (OS1) ordered", if: "!unreg" },
          { t: "OS1 result received and checked", if: "!unreg", d: "os1Expiry" },
          { t: "K16 bankruptcy search against every borrower", if: "!unreg" },
          { t: "K15 full land charges search against every estate owner", if: "unreg" },
          { t: "Land charges result clear, and priority covers completion", d: "k16Expiry" },
          { t: "Redemption statement dated for completion received", if: "redeem" },
          { t: "Mortgage advance received and checked" },
          { t: "Completion statement sent to the client" },
          { t: "Client's bank details for the balance confirmed by phone on a number already held" }
        ] },
        { title: "Completion day", p: "ex", items: [
          { t: "Existing mortgage redeemed", if: "redeem" },
          { t: "Debts paid off as the lender's instructions require", if: "cash" },
          { t: "Balance sent to the client's confirmed account" },
          { t: "Completion confirmed to the client" }
        ] },
        { title: "After completion and registration", p: "post", items: [
          { t: "DS1 or e-DS1 confirmation received from the old lender", if: "redeem" },
          { t: "Notice of charge served on the landlord with the fee", if: "lease", d: "noticeDue" },
          { t: "AP1 submitted within the priority period", if: "!unreg", d: "os1Expiry" },
          { t: "FR1 first registration submitted within two months", if: "unreg", d: "firstReg" },
          { t: "HM Land Registry requisitions answered (if any)" },
          { t: "Updated title checked: new charge registered, old charge removed" },
          { t: "Lender sent the completion and registration documents its instructions require" }
        ].concat(common.close) }
      ]
    },

    /* ================================================== TRANSFER OF EQUITY */
    toe: {
      label: "Transfer of equity",
      questions: [
        { k: "lease",   t: "The property is leasehold" },
        { k: "mort",    t: "An existing mortgage will stay in place" },
        { k: "newmort", t: "A new mortgage is being taken out" },
        { k: "pay",     t: "Money is being paid to an outgoing owner" },
        { k: "court",   t: "It is under a court order on separation or divorce" },
        { k: "sdlt",    t: "An SDLT return is needed", hint: "Count any share of the mortgage the incoming owner takes on. A return is needed at £40,000 or more. Transfers under a court order on separation are usually exempt." },
        { k: "unreg",   t: "The title is not yet registered" }
      ],
      dates: ["instruction", "offer|newmort", "completion", "os1|!unreg", "k16|mort|newmort"],
      stages: [
        { title: "Instruction and onboarding", p: "pre", items: common.file.concat([
          { t: "Every party identified: who is joining, who is leaving, who will own it afterwards" },
          { t: "Conflict of interest considered; outgoing owner advised to take independent advice, with confirmation on file" },
          { t: "ID and address verified for every party" },
          { t: "Anti-money laundering risk assessment recorded on file" },
          { t: "Official copies obtained; current proprietors and restrictions checked", if: "!unreg" },
          { t: "Title deeds obtained and epitome checked", if: "unreg" },
          { t: "Consideration agreed and recorded, including any share of the mortgage" },
          { t: "Sealed court order received and its terms checked", if: "court" },
          { t: "Lender's consent requested and its transfer of equity requirements received", if: "mort" },
          { t: "New mortgage offer received; conditions and expiry checked", if: "newmort", d: "offer" },
          { t: "Lease checked for any consent or notice needed on a transfer", if: "lease" },
          { t: "Joint ownership explained: joint tenants or tenants in common, and whether a declaration of trust is needed" },
          { t: "SDLT position assessed and the advice recorded" }
        ]) },
        { title: "Documents and signing", p: "pre", items: [
          { t: "TR1 drafted and approved by every party" },
          { t: "TR1 signed and witnessed by every transferor and transferee" },
          { t: "Lender's deed of consent or release signed", if: "mort" },
          { t: "New mortgage deed signed and witnessed", if: "newmort" },
          { t: "Declaration of trust signed (if needed)" },
          { t: "Completion date agreed with every party" }
        ] },
        { title: "Before completion", p: "ex", items: [
          { t: "Official search with priority (OS1) ordered", if: "!unreg" },
          { t: "OS1 result received and checked", if: "!unreg", d: "os1Expiry" },
          { t: "K16 bankruptcy search against everyone who will be a borrower", if: "mort|newmort", d: "k16Expiry" },
          { t: "Certificate of title submitted and funds requested", if: "newmort", d: "cotDue" },
          { t: "Redemption statement for the existing mortgage, dated for completion", if: "newmort" },
          { t: "Funds for the consideration received and source of funds checked", if: "pay" },
          { t: "Outgoing owner's bank details confirmed by phone on a number already held", if: "pay" },
          { t: "Completion statement sent to the clients" }
        ] },
        { title: "Completion day", p: "ex", items: [
          { t: "Existing mortgage redeemed from the new advance", if: "newmort" },
          { t: "Consideration paid to the outgoing owner", if: "pay" },
          { t: "Transfer dated and completion confirmed to every party" }
        ] },
        { title: "After completion and registration", p: "post", items: [
          { t: "SDLT return submitted online and SDLT5 certificate saved", if: "sdlt", d: "sdltDue" },
          { t: "SDLT paid to HMRC", if: "sdlt", d: "sdltDue" },
          { t: "Notice of transfer (and of charge) served on the landlord with the fee", if: "lease", d: "noticeDue" },
          { t: "DS1 or e-DS1 confirmation received from the old lender", if: "newmort" },
          { t: "AP1 submitted within the priority period", if: "!unreg", d: "os1Expiry", h: "With the TR1, lender's consent or new mortgage, any discharge, and ID evidence for anyone unrepresented." },
          { t: "FR1 first registration submitted within two months", if: "unreg", d: "firstReg" },
          { t: "Form A restriction applied for if they now own as tenants in common" },
          { t: "Updated title checked and sent to the clients and lender" },
          { t: "Clients advised to review their wills and any life cover" }
        ].concat(common.close) }
      ]
    },

    /* ================================================== LEASE EXTENSION */
    lease: {
      label: "Lease extension",
      questions: [
        { k: "route", t: "Route", opts: [["statutory", "Statutory (section 42)"], ["informal", "Informal"]] },
        { k: "mort",  t: "The flat has a mortgage" },
        { k: "sale",  t: "It is being done as part of a sale" },
        { k: "sdlt",  t: "An SDLT return is needed on the premium", hint: "A new lease is notifiable if the premium is £40,000 or more, or the annual rent is £1,000 or more." }
      ],
      dates: ["instruction", "s42|route=statutory", "counter|route=statutory", "completion", "os1"],
      stages: [
        { title: "Instruction and onboarding", p: "pre", items: common.file.concat([
          { t: "ID and address verified for every leaseholder" },
          { t: "Anti-money laundering risk assessment recorded on file" },
          { t: "Official copies of the leasehold, freehold and any intermediate titles obtained" },
          { t: "Competent landlord and any other landlords identified", if: "route=statutory" },
          { t: "Lease reviewed: term left, ground rent and terms that will carry over" },
          { t: "Qualifying conditions checked", if: "route=statutory", h: "The two-year ownership rule was removed on 31 January 2025." },
          { t: "Valuation by a RICS surveyor and premium advice given to the client" },
          { t: "Lender told and consent to the new lease requested", if: "mort" },
          { t: "Funds for the premium and the landlord's costs confirmed; source of funds checked" },
          { t: "Buyer's solicitors told; assignment of the benefit of the notice planned", if: "sale" }
        ]) },
        { title: "Notice and negotiation", p: "pre", items: [
          { t: "Section 42 notice drafted and signed by the client", if: "route=statutory" },
          { t: "Notice served on the competent landlord and any others; proof of service kept", if: "route=statutory", d: "s42" },
          { t: "Notice protected by a unilateral notice (UN1) on the landlord's title", if: "route=statutory" },
          { t: "Landlord's requests answered: deposit, evidence of title and access for valuation", if: "route=statutory", h: "The deposit is 10% of the proposed premium or £250, whichever is more." },
          { t: "Counter-notice received by the date set in the notice", if: "route=statutory", d: "counter" },
          { t: "Terms agreed, or a tribunal application made in time", if: "route=statutory", d: "tribunal" },
          { t: "Offer made and heads of terms agreed: premium, term, ground rent and landlord's costs", if: "route=informal" },
          { t: "Agreed terms compared with what the statutory route would give", if: "route=informal" },
          { t: "Undertaking given for the landlord's legal and valuation costs", if: "route=informal" }
        ] },
        { title: "Documents and completion", p: "ex", items: [
          { t: "Draft new lease or deed of variation received and approved" },
          { t: "Lender's consent received", if: "mort" },
          { t: "Official search with priority ordered against the relevant title", d: "os1Expiry" },
          { t: "Completion statement sent: premium, landlord's costs, fees and any SDLT" },
          { t: "Funds received from the client" },
          { t: "Counterpart lease or deed signed by the client" },
          { t: "Completion date agreed" },
          { t: "Premium and landlord's costs paid; completion confirmed" },
          { t: "Benefit of the notice assigned to the buyer on completion of the sale", if: "sale&route=statutory" }
        ] },
        { title: "Registration and closing", p: "post", items: [
          { t: "SDLT return submitted online and SDLT5 certificate saved", if: "sdlt", d: "sdltDue" },
          { t: "SDLT paid to HMRC", if: "sdlt", d: "sdltDue" },
          { t: "AP1 submitted to register the new lease or variation", d: "os1Expiry" },
          { t: "Unilateral notice removed from the landlord's title (UN4)", if: "route=statutory" },
          { t: "HM Land Registry requisitions answered (if any)" },
          { t: "Updated title and new lease sent to the client" },
          { t: "Lender sent a copy of the new lease and updated title", if: "mort" }
        ].concat(common.close) }
      ]
    }
  };

  return { bankHolidays: bankHolidays, dateFields: dateFields, types: types, order: ["purchase", "sale", "remortgage", "toe", "lease"] };
})();
