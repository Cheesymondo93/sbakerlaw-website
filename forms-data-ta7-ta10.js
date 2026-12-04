/* =========================================================
   Question data: TA7 Leasehold Information Form (5th ed., 2025)
   and TA10 Fittings and Contents Form (3rd ed., 2013)
   ========================================================= */
(function (root) {
  "use strict";
  var FORMS = root.PF_FORMS, H = root.PF_H;
  var O = H.O, yn = H.yn, ynk = H.ynk, yna = H.yna, docs = H.docs, area = H.area, txt = H.txt, note = H.note, group = H.group, is = H.is;

  function yd(id, num, sec, title, plain, f, x) {
    var q = f.k ? ynk(id, f.y, f.n, f.k) : f.na ? yna(id, f.y, f.n, f.na) : yn(id, f.y, f.n);
    var c = [q];
    if (f.d) c.push(area(id + "_d", f.d, f.dl || "Please give details", { show: is(id, "yes") }));
    if (f.docs) c.push(docs(id + "_doc", f.docl || "Copy of the document", f.docs[0], f.docs[1], f.docs[2] ? [f.docs[3] || "lost", f.docs[4] || "Lost", f.docs[2]] : null, { show: is(id, "yes") }));
    return Object.assign({ id: id, num: num, sec: sec, title: title, plain: plain, controls: c }, x || {});
  }

  /* =========================================================
     TA7 Leasehold Information Form
     ========================================================= */
  var S7 = [
    { id: "s1", title: "Property and seller details" }, { id: "s2", title: "The lease" }, { id: "s3", title: "Contact details" },
    { id: "s4", title: "Management" }, { id: "s5", title: "Maintenance and service charges" }, { id: "s6", title: "Notices" },
    { id: "s7", title: "Enfranchisement" }, { id: "s8", title: "Consents" }, { id: "s9", title: "Alterations" },
    { id: "s10", title: "Complaints" }, { id: "s11", title: "Building safety" }, { id: "s12", title: "Additional information" }
  ];
  var t = [];
  t.push(H.commonProperty({ address: { TA6: "txt_addressproperty", TA7: "txt_addressproperty", TA10: "txt_address" }, postcode: { TA6: "txt_postcode", TA7: "txt_postcode", TA10: "txt_postcode" }, uprn: { TA6: "txt_UPRN", TA7: "txt_UPRN" } }));
  t.push(H.commonSellers({ sellers: { TA6: "txt_fullnameseller", TA7: "txt_fullnameseller", TA10: "txt_name_seller" } }));

  t.push({
    id: "q2_1", num: "2.1", sec: "s2", title: "What type of property does your lease cover?", plain: "Choose the description that best fits what you own under the lease. A “long leasehold house” is a house (not a flat) owned on a lease, usually of many years.",
    controls: [
      { kind: "choice", key: "q2_1", variant: "list", options: [O("flat", "Flat", "2.1 flat"), O("mais", "Maisonette", "2.1 Maisonette"), O("house", "Long leasehold house", "2.1 Long leasehold house"), O("garage", "Leasehold garage", "2.1 Leasehold garage"), O("shared", "Shared ownership", "2.1 Shared ownership"), O("other", "Other", "2.1 Other")] },
      note("If this is shared ownership, please talk it through with your solicitor: extra rules usually apply.", { show: is("q2_1", "shared") }),
      area("q2_1_d", "txt_2_1_Details", "Please describe what the lease covers", { show: is("q2_1", "other") })
    ]
  });
  t.push({
    id: "q2_2", num: "2.2", sec: "s2", title: "Please provide your most recent payment demands", plain: "Your solicitor needs the latest demand or invoice for each of these charges, so the buyer can see what they will pay. If a charge doesn’t apply to your lease, choose “Not applicable”.",
    controls: [
      group("(a) Ground rent", [docs("d_gr", "Latest ground rent demand", "2.2a attached", "2.2a to follow", ["na", "Not applicable", "2.2a not applicable"])]),
      group("(b) Service charge", [docs("d_sc", "Latest service charge demand", "2.2b attached", "2.2b to follow", ["na", "Not applicable", "2.2b not applicable"])]),
      group("(c) Buildings insurance", [docs("d_bi", "Latest buildings insurance demand", "2.2c attached", "2.2c to follow", ["na", "Not applicable", "2.2c not applicable"])])
    ].map(function (g) { g.controls[0].label = undefined; g.controls[0].doc = true; g.controls[0].docLabel = g.label; return g; })
  });

  function party(id, title, plain, p, extra) {
    return {
      id: id, num: "3.1", sec: "s3", title: title, plain: plain,
      controls: [
        txt(id + "_n", "txt_3_1_" + p + "_name", "Name", { opt: true }),
        area(id + "_a", "txt_3_1_" + p + "_address", "Address", { opt: true, rows: 3 }),
        txt(id + "_e", "txt_3_1_" + p + "_email", "Email", { opt: true, type: "email" })
      ]
    };
  }
  t.push(party("p_landlord", "Who is your landlord?", "The landlord is the person or company that granted the lease (or whoever owns that interest now). Your service charge or ground rent demand will show their name and address. If you don’t know, press “Skip for now”.", "Landlord"));
  t.push(party("p_mgmt", "Is there a management company?", "A management company looks after the building on behalf of the leaseholders, often named in your lease. Skip this if there isn’t one.", "management"));
  t.push(party("p_rtm", "Is there a right to manage company?", "In some blocks the leaseholders have joined together and taken over management of the building from the landlord. This is a “right to manage” company. Skip this if there isn’t one.", "manageCo"));
  t.push(party("p_free", "Is the freeholder different from the landlord?", "The freeholder owns the land and building outright. Often this is the same as the landlord. Fill this in only if it is a different person or company.", "freeholder"));
  t.push(party("p_head", "Is there a head leaseholder?", "Sometimes the landlord holds the building on a long lease from a higher owner (a “headlease”). The person who holds that lease is the head leaseholder. Skip this if it doesn’t apply.", "leaseholder"));

  t.push({
    id: "q4_1", num: "4.1", sec: "s4", title: "Is a managing agent appointed to manage the building and collect service charges?", plain: "A managing agent is a firm employed by the landlord or management company to run the building day to day. Your service charge demand will usually show their name.",
    controls: [yna("q4_1", "4.1 yes", "4.1 no", "4.1 not applicable"), txt("q4_1_n", "txt_4_1_name", "Name", { show: is("q4_1", "yes") }), area("q4_1_a", "txt_4_1_address", "Address", { show: is("q4_1", "yes"), rows: 3 }), txt("q4_1_e", "txt_4_1_email", "Email", { show: is("q4_1", "yes"), type: "email", opt: true })]
  });
  t.push({
    id: "q4_2", num: "4.2", sec: "s4", title: "Does the managing agent arrange or collect charges for insuring the building?", plain: "The building is normally insured under one policy and the leaseholders pay a share. This asks who deals with it.",
    controls: [
      yna("q4_2", "4.2 yes", "4.2 no", "4.2 not applicable"),
      { kind: "choice", key: "q4_2w", label: "Who collects it?", variant: "list", show: is("q4_2", "no"), options: [O("free", "Freeholder", "4.2 Freeholder"), O("land", "Landlord", "4.2 Landlord"), O("mc", "Management company", "4.2 Management company"), O("head", "Head leaseholder", "4.2 Head leaseholder"), O("seller", "Seller", "4.2 Seller"), O("other", "Other", "4.2 Other")] },
      area("q4_2_d", "txt_4_2_Details", "Please give details", { show: function (a) { return a.q4_2 === "no" && a.q4_2w === "other"; } })
    ]
  });
  t.push({
    id: "q4_3", num: "4.3", sec: "s4", title: "If ground rent is payable, does the managing agent collect it?", plain: "Ground rent is the (often small) yearly rent you pay to the landlord. Choose “Not applicable” if no ground rent is payable.",
    controls: [
      yna("q4_3", "4.3 yes", "4.3 no", "4.3 not applicable"),
      { kind: "choice", key: "q4_3w", label: "Who collects it?", variant: "list", show: is("q4_3", "no"), options: [O("land", "Landlord", "4.3 Landlord"), O("mc", "Management company", "4.3 Management company"), O("other", "Other", "4.3 Other")] },
      area("q4_3_d", "txt_4_3_Details", "Please give details", { show: function (a) { return a.q4_3 === "no" && a.q4_3w === "other"; } })
    ]
  });
  t.push({
    id: "q4_4", num: "4.4", sec: "s4", title: "Do you (alone or with others) own the freehold, a headlease or the management company?", plain: "In some small blocks the leaseholders own the freehold together through a company. If you own a share in the freehold or hold a share in the management company, say Yes.",
    controls: [ynk("q4_4", "4.4 yes", "4.4 no", "4.4 not known"), docs("q4_4_doc", "Evidence of ownership or your share certificate", "4.4 attached", "4.4 to follow", ["na", "Not available", "4.4 not available"], { show: is("q4_4", "yes") })]
  });
  t.push(yd("q4_5", "4.5", "s4", "Are you aware of any company that manages the building having been dissolved or struck off at Companies House?", "If the company that manages the building has been struck off, the buyer will need to know, as it can complicate management and insurance. Choose “Not applicable” if there is no management company.", { y: "4.5 yes", n: "4.5 no", na: "4.5 not applicable", d: "txt_4_5_Details" }));

  t.push({ id: "q5_1", num: "5.1", sec: "s5", title: "In what year was the outside of the building last decorated?", plain: "Painting or redecorating the external walls, windows or railings of the whole building. Your service charge accounts or the managing agent can tell you.", controls: [txt("yr_out", "5.1 Year", "Year (YYYY)", { ph: "2022", maxLength: 4, num: true, unknown: "5.1 Not known" })] });
  t.push({ id: "q5_2", num: "5.2", sec: "s5", title: "In what year were the shared internal areas last decorated?", plain: "For example, the hallways, stairs and landings that all residents use.", controls: [txt("yr_in", "5.2 Year", "Year (YYYY)", { ph: "2022", maxLength: 4, num: true, unknown: "5.2 Not known" })] });
  t.push({ id: "q5_3", num: "5.3", sec: "s5", title: "Do you contribute to the cost of maintaining the building?", plain: "Say Yes if you pay a service charge or a share of building repairs. If you say No, we’ll skip the next three questions.", controls: [yn("q5_3", "5.3 Yes", "5.3 No")] });
  var pays = is("q5_3", "yes");
  t.push(yd("q5_4", "5.4", "s5", "Do you know of any large expense likely to appear in the service charge accounts within three years?", "Think of costs that don’t arise every year, such as redecorating the outside or communal areas, a new roof or lift repairs. Letters from the managing agent or service charge accounts may mention them.", { y: "5.4 Yes", n: "5.4 No", d: "txt_5_4_Details" }, { when: pays }));
  t.push(yd("q5_5", "5.5", "s5", "Have you challenged the service charge or any expense in the last three years?", "For example, you disputed a bill with the managing agent or asked a tribunal to look at it.", { y: "5.5 Yes", n: "5.5 No", d: "txt_5_5_Details" }, { when: pays }));
  t.push(yd("q5_6", "5.6", "s5", "Do you know of any issues in the last three years about the level of service charges or the management?", "For example, large increases, late accounts, poor repairs or disagreements with the managing agent or other residents.", { y: "5.6 Yes", n: "5.6 No", d: "txt_5_6_Details" }, { when: pays }));

  t.push({ id: "q6_1", num: "6.1", sec: "s6", title: "Have you received a notice that the landlord wants to sell the building?", plain: "Landlords must usually offer leaseholders the chance to buy first. Say Yes if you have received a notice about this.", controls: [yn("q6_1", "6.1 Yes", "6.1 No"), docs("q6_1_doc", "Copy of the notice", "6.1 Attached", "6.1 To follow", ["lost", "Lost", "6.1 Lost"], { show: is("q6_1", "yes") })] });
  t.push({ id: "q6_2", num: "6.2", sec: "s6", title: "Have you received any other notice about the building, its use, condition, repair or maintenance?", plain: "Include formal notices, letters and emails, for example about major works, a change of managing agent or insurance.", controls: [yn("q6_2", "6.2 Yes", "6.2 No"), docs("q6_2_doc", "Copies of the notices", "6.2 Attached", "6.2 To follow", ["lost", "Lost", "6.2 Lost"], { show: is("q6_2", "yes") })] });

  function enf(id, num, title, plain, n) {
    return {
      id: id, num: num, sec: "s7", title: title, plain: plain,
      controls: [
        { kind: "choice", key: id, options: [O("yes", "Yes", n + " Yes"), O("no", "No", n + " No"), O("nk", "Not known", n + " Not known"), O("nr", "Not required", n + " Not required")] },
        docs(id + "_doc", "Copy of the notice", n + " Attached", n + " To follow", null, { show: is(id, "yes") })
      ]
    };
  }
  t.push(enf("q7_1", "7.1", "Have you served notice on the landlord that you want to buy the freehold or extend your lease?", "“Enfranchisement” is the right of leaseholders to buy the freehold or extend their lease. Say Yes only if you have formally started that process.", "7.1"));
  t.push(enf("q7_2", "7.2", "Are you aware of any notice about the leaseholders collectively buying the freehold?", "In some blocks the leaseholders can join together to buy the freehold. Say Yes if a notice has been served by or on a group of leaseholders.", "7.2"));
  t.push(enf("q7_3", "7.3", "Are you aware of any response to the notices in 7.1 and 7.2?", "For example, a counter-notice from the landlord.", "7.3"));

  t.push(yd("q8_1", "8.1", "s8", "Are you aware of any changes to the terms of the lease?", "A “variation” is a formal change to the lease, for example to the rent, the term or the rules.", { y: "8.1 Yes", n: "8.1 No", d: "txt_8_1_Details", dl: "Please give details", docs: ["8.1 Attached", "8.1 To follow", "8.1 Lost"], docl: "Documents relating to the variation" }));
  t.push(yd("q8_2", "8.2", "s8", "Has the landlord given any formal or informal consents required by the lease?", "Most leases require the landlord’s permission for certain things: for example, alterations, keeping pets, sub-letting or flooring changes. Consents may have been given by letter, email or just a conversation.", { y: "8.2 yes", n: "8.2 no", d: "txt_8_2_Details", dl: "Please supply the consent, or if it was not in writing, describe what was agreed", docs: ["8.2 attached", "8.2 to follow"], docl: "Copy of the consent" }));

  t.push({ id: "q9_1", num: "9.1", sec: "s9", title: "Have any alterations been made to the property since the lease was granted?", plain: "For example, removing a wall, new flooring, a new bathroom or kitchen, or changes to windows. If you say No, we’ll skip the next two questions.", controls: [yn("q9_1", "9.1 yes", "9.1 no")] });
  t.push({ id: "q9_2", num: "9.2", sec: "s9", title: "What alterations were made?", plain: "Describe each alteration and, if you can, when it was done and by whom.", when: is("q9_1", "yes"), controls: [area("q9_2", "txt_9_2_Details", "Details of the alterations", { rows: 5 })] });
  t.push({
    id: "q9_3", num: "9.3", sec: "s9", title: "Was the landlord’s consent obtained for the alterations?", plain: "Many leases need the landlord’s written permission for alterations. A buyer’s lender will want to see it.", when: is("q9_1", "yes"),
    controls: [{ kind: "choice", key: "q9_3", options: [O("yes", "Yes", "9.3 yes"), O("no", "No", "9.3 no"), O("nk", "Not known", "9.3 not known"), O("nr", "Not required", "9.3 Not required")] }, docs("q9_3_doc", "Copy of the landlord’s consent", "9.3 Attached", "9.3 To follow", null, { show: is("q9_3", "yes") })]
  });

  t.push(yd("q10_1", "10.1", "s10", "Are you aware of any complaint made to you by the landlord, management company or a neighbour?", "This is about complaints about anything you have done, or not done: noise, pets, smells, parking, subletting or breaches of the lease.", { y: "10.1 yes", n: "10.1 no", k: "10.1 not known", d: "txt_10_1_Details" }));
  t.push(yd("q10_2", "10.2", "s10", "Are you aware of any complaint made to or about the landlord, management company or a neighbour?", "For example, a complaint you or someone else made about a neighbour or about the way the building is run.", { y: "10.2 yes", n: "10.2 no", k: "10.2 not known", d: "txt_10_2_Details" }));

  t.push({ id: "q11_g", num: "11", sec: "s11", title: "Is the property a flat in a block of flats?", plain: "If it isn’t, we’ll skip the building safety questions that follow.", controls: [yn("is_block", null, null)] });
  var blk = is("is_block", "yes");
  t.push(yd("q11_1", "11.1", "s11", "Are you aware of cladding or any defects that may create a building safety risk?", "“Cladding” means panels or insulation fixed to the outside of a building. Some types have been found to be a fire risk. Say Yes if you know, or suspect, there are such problems.", { y: "11.1 Yes", n: "11.1 No", d: "txt_11_1_Details" }, { when: blk }));
  t.push({ id: "q11_2", num: "11.2", sec: "s11", title: "Have any remediation works on the building been proposed or carried out?", plain: "“Remediation” means works to fix building safety defects (such as replacing unsafe cladding) under the Building Safety Act 2022.", when: blk, controls: [ynk("q11_2", "11.2 Yes", "11.2 No", "11.2 Not known"), docs("q11_2_doc", "Details of works proposed and evidence of any carried out", "11.2 Attached", "11.2 To follow", null, { show: is("q11_2", "yes") })] });
  t.push({ id: "q11_3", num: "11.3", sec: "s11", title: "Is the property in a “relevant building” that is not leaseholder-owned?", plain: "A relevant building is one that is 11 metres or more high (or has at least 5 storeys) and contains at least two homes. “Not leaseholder-owned” means the leaseholders do not own the freehold. Your managing agent or landlord can confirm. If this isn’t the case, we’ll skip the next three questions.", when: blk, controls: [ynk("q11_3", "11.3 Yes", "11.3 No", "11.3 Not known")] });
  var rel = function (a) { return a.is_block === "yes" && a.q11_3 !== "no"; };
  t.push({ id: "q11_4", num: "11.4", sec: "s11", title: "Is there a leaseholder deed of certificate for the property?", plain: "A leaseholder deed of certificate is a document confirming whether you are eligible for protection from the costs of fixing certain building safety defects. If you have one, your solicitor needs a copy with its supporting evidence.", when: rel, controls: [yna("q11_4", "11.4 Yes", "11.4 No", "11.4 Not applicable"), docs("q11_4_doc", "Deed of certificate and accompanying evidence", "11.4 Attached", "11.4 To follow", null, { show: is("q11_4", "yes") })] });
  t.push({ id: "q11_5", num: "11.5", sec: "s11", title: "Has the landlord been told that you intend to sell?", plain: "Landlords sometimes have to be told when a leaseholder is selling a flat in a relevant building.", when: rel, controls: [ynk("q11_5", "11.5 yes", "11.5 No", "11.5 Not known")] });
  t.push({ id: "q11_6", num: "11.6", sec: "s11", title: "Have you received a landlord’s certificate and its accompanying evidence?", plain: "A landlord’s certificate is a document from your landlord that states whether you must contribute towards the cost of certain building safety works.", when: rel, controls: [yn("q11_6", "11.6 yes", "11.6 no"), docs("q11_6_doc", "Landlord’s certificate and evidence", "11.6 attached", "11.6 to follow", null, { show: is("q11_6", "yes") })] });

  t.push({ id: "q12", num: "12", sec: "s12", title: "Anything else you would like to add?", plain: "Use this box for any further information about any of your answers. Leave it blank if there is nothing to add.", controls: [area("q12", "txt_12_Details", "Additional information", { opt: true, rows: 5 }), docs("q12_d", "Additional documents", "12 attached", "12 to follow", ["na", "Not applicable", "12 not applicable"], { opt: true })] });

  FORMS.TA7 = {
    id: "TA7", code: "TA7", title: "Leasehold Information Form", edition: "5th edition (2025)", file: "assets/forms/TA7.pdf", pdfName: "TA7_Leasehold_Information_Form",
    blurb: "Extra questions about the lease, service charges, landlord and building. Complete this as well as the TA6 if you own a flat or any leasehold property.",
    who: "Leasehold properties only", time: "15–25 min",
    guide: { label: "Law Society transaction (TA) forms page", url: "https://www.lawsociety.org.uk/topics/property/transaction-forms", none: true },
    overflow: { field: "txt_12_Details", label: "12" },
    sections: S7, steps: t
  };

  /* =========================================================
     TA10 Fittings and Contents Form
     ========================================================= */
  var S10 = [
    { id: "s1", title: "Property and seller details" }, { id: "s2", title: "Basic fittings" }, { id: "s3", title: "Kitchen" }, { id: "s4", title: "Bathroom" },
    { id: "s5", title: "Carpets" }, { id: "s6", title: "Curtains and rails" }, { id: "s7", title: "Light fittings" }, { id: "s8", title: "Fitted units" },
    { id: "s9", title: "Outdoor area" }, { id: "s10", title: "Television and telephone" }, { id: "s11", title: "Stock of fuel" }, { id: "s12", title: "Other items" }
  ];
  var u = [];
  u.push(H.commonProperty({ address: { TA10: "txt_address" }, postcode: { TA10: "txt_postcode" } }));
  u.push(H.commonSellers({ sellers: { TA10: "txt_name_seller" } }));
  u.push(Object.assign(H.commonSolicitor({ firm: { TA10: "txt_seller_solicitor" }, address: { TA10: "txt_seller_solicitor_address" }, email: { TA10: "txt_seller_solicitor_email" }, ref: { TA10: "txt_seller_solicitor_reference" } }, false), {}));
  u.push({
    id: "intro", num: "", sec: "s1", title: "How this form works", plain: "This form tells the buyer exactly what is included in the sale. It may become part of the contract, so please be accurate. For each item choose one answer.",
    controls: [
      note("Included: the buyer gets this item with the property."),
      note("Excluded: you will take it with you. You may offer it to the buyer for a price (optional)."),
      note("None: there is no such item at the property."),
      note("If you remove anything, please take reasonable care to limit damage. Unless you agree otherwise, you are responsible for removing all rubbish from the property (including the loft, garden, outbuildings, garages and sheds) and leaving it reasonably clean and tidy. If you put a price on an item, you are responsible for agreeing the sale of that item directly with the buyer or through your estate agent.")
    ]
  });

  /* item builders */
  function item(id, label, stem, x) { return Object.assign({ id: id, label: label, stem: stem }, x || {}); }
  function others(base, stemPrefix, count, descFor, noNone) {
    var out = [];
    for (var i = 0; i < count; i++) out.push({ id: "o" + i, label: "Other item " + (i + 1), stem: stemPrefix + (i ? i : ""), desc: descFor(i), other: true });
    return out;
  }
  function sec10(id, num, sec, title, plain, items, x) {
    return Object.assign({ id: id, num: num, sec: sec, title: title, plain: plain, controls: [{ kind: "items", key: id, items: items, fitted: !!(x && x.fitted) }] }, x && x.step || {});
  }
  var rooms = function (prefix, names, o) {
    // names: [id, label, stemSuffix]
    return names.map(function (n) { return item(n[0], n[1], prefix + n[2], n[3]); });
  };
  var roomNames = [["hall", "Hall, stairs and landing", "hall_stairs_landing"], ["living", "Living room", "living_room"], ["dining", "Dining room", "dining_room"], ["kitchen", "Kitchen", "kitchen"], ["b1", "Bedroom 1", "bedroom1"], ["b2", "Bedroom 2", "bedroom2"], ["b3", "Bedroom 3", "bedroom3"]];

  // 1 Basic fittings
  var basic = [
    item("boiler", "Boiler / immersion heater", "boiler_immersion"), item("rad", "Radiators / wall heaters", "radiators", { price: "num_radiators__price" }), item("night", "Night-storage heaters", "night_heaters"),
    item("fsh", "Free-standing heaters", "free_standing_heaters"), item("gas", "Gas fires (with surround)", "gas_fires"), item("elec", "Electric fires (with surround)", "electric_fires"),
    item("sw", "Light switches", "light_switches"), item("roof", "Roof insulation", "roof_insulation"), item("winf", "Window fittings", "window_fittings"), item("shut", "Window shutters / grilles", "window_shutters_grilles"),
    item("intd", "Internal door fittings", "internal_door_fittings"), item("extd", "External door fittings", "external_door_fittings"), item("bell", "Doorbell / chime", "doorbell_chime"),
    item("sock", "Electric sockets", "electric_sockets"), item("alarm", "Burglar alarm", "basic_burglar_alarm")
  ];
  var basicOthers = [0, 1, 2, 3].map(function (i) { return { id: "o" + i, label: "Other item " + (i + 1), stem: "basic_other_items" + (i ? i : ""), desc: "txt_basic_other_items" + (i ? i : ""), other: true }; });
  u.push(sec10("t1", "1", "s2", "Basic fittings", "Tick what happens to each fitting. Think about heating, switches and sockets, door and window fittings, the doorbell and any alarm.", basic.concat(basicOthers)));

  // 2 Kitchen
  var kitchen = [["hob", "Hob", "hob"], ["hood", "Extractor hood", "extractor_hood"], ["oven", "Oven / grill", "oven_grill"], ["cooker", "Cooker", "cooker"], ["micro", "Microwave", "microwave"], ["fridge", "Refrigerator / fridge-freezer", "fridge"], ["freezer", "Freezer", "freezer"], ["dish", "Dishwasher", "dishwasher"], ["tumble", "Tumble-dryer", "tumble_dryer"], ["wash", "Washing machine", "washing_machine"]].map(function (k) { return item(k[0], k[1], k[2], { fit: true }); });
  var kOthers = [0, 1, 2, 3].map(function (i) { return { id: "o" + i, label: "Other item " + (i + 1), stem: "kitchen_other_items" + (i ? i : ""), desc: "txt_kitchen_other_items" + (i ? i : ""), other: true, fit: true }; });
  u.push(sec10("t2", "2", "s3", "Kitchen", "As well as Included / Excluded / None, say whether each appliance is fitted (built into the units) or free-standing (can simply be moved).", kitchen.concat(kOthers)));

  // 3 Bathroom
  var bath = [["bath", "Bath", "bath"], ["showb", "Shower fitting for bath", "shower_bath"], ["curt", "Shower curtain", "shower_curtain"], ["cab", "Bathroom cabinet", "bathroom_cabinet"], ["taps", "Taps", "taps"], ["sep", "Separate shower and fittings", "separate_shower"], ["towel", "Towel rail", "towel_rail"], ["soap", "Soap / toothbrush holders", "soap_toothbrush_holders"], ["roll", "Toilet roll holders", "toilet_roll_holders"], ["mirror", "Bathroom mirror", "bathroom_mirror"]].map(function (k) { return item(k[0], k[1], k[2]); });
  u.push(sec10("t3", "3", "s4", "Bathroom", "Tick what happens to each item in the bathroom (including any en-suite or cloakroom).", bath));

  // 4 Carpets
  var carpets = [["hall", "Hall, stairs and landing", "carpets_hall_stairs_landing"], ["living", "Living room", "carpets_living_room"], ["dining", "Dining room", "carpets_dining_room"], ["kitchen", "Kitchen", "carpets_kitchen"], ["b1", "Bedroom 1", "carpets_bedroom1"], ["b2", "Bedroom 2", "carpets_bedroom2"], ["b3", "Bedroom 3", "carpets_bedroom3"]].map(function (k) { return item(k[0], k[1], k[2]); });
  var cOthers = [0, 1, 2, 3].map(function (i) { return { id: "o" + i, label: "Other room " + (i + 1), stem: "carpets_other_rooms" + (i ? i : ""), desc: "txt_carpets_other_rooms" + (i ? i : ""), other: true, descLabel: "Which room?" }; });
  u.push(sec10("t4", "4", "s5", "Carpets", "Tick what happens to the carpets (and similar floor coverings) in each room. Use “Other rooms” for any room not listed.", carpets.concat(cOthers)));

  // 5 Curtains
  var rails = [["hall", "Hall, stairs and landing", "curtains_rails_hall_stairs_landing"], ["living", "Living room", "curtains_rails_living_room"], ["dining", "Dining room", "curtains_rails_dining_room"], ["kitchen", "Kitchen", "curtains_rails_kitchen"], ["b1", "Bedroom 1", "curtains_rails_bedromm1"], ["b2", "Bedroom 2", "curtains_rails_bedromm2"], ["b3", "Bedroom 3", "curtains_rails_bedromm3"]].map(function (k) { return item(k[0], k[1], k[2]); });
  var rOthers = [0, 1, 2, 3].map(function (i) { return { id: "o" + i, label: "Other room " + (i + 1), stem: "curtains_rails_other_rooms" + (i ? i : ""), desc: "txt_curtains_rails_other_rooms" + (i ? i : ""), other: true, descLabel: "Which room?" }; });
  u.push(sec10("t5a", "5", "s6", "Curtain rails, poles and pelmets", "The fixed rails, poles and pelmets (not the curtains themselves; those come next).", rails.concat(rOthers)));
  var blinds = [["hall", "Hall, stairs and landing", "curtians_blinds_hall_stairs_landings"], ["living", "Living room", "curtians_blinds_living_room"], ["dining", "Dining room", "curtians_blinds_dining_room"], ["kitchen", "Kitchen", "curtians_blinds_kitchen"], ["b1", "Bedroom 1", "curtians_blinds_bedroom1"], ["b2", "Bedroom 2", "curtians_blinds_bedroom2"], ["b3", "Bedroom 3", "curtians_blinds_bedroom3"]].map(function (k) { return item(k[0], k[1], k[2]); });
  var bOthers = [0, 1, 2, 3].map(function (i) { return { id: "o" + i, label: "Other room " + (i + 1), stem: "curtians_blinds_other_rooms" + (i ? i : ""), desc: "txt_curtians_blinds_other_rooms" + (i ? i : ""), other: true, descLabel: "Which room?" }; });
  u.push(sec10("t5b", "5", "s6", "Curtains and blinds", "The curtains and blinds themselves, room by room.", blinds.concat(bOthers)));

  // 6 Light fittings
  var lights = [["hall", "Hall, stairs and landing", "light_fittings_hall_stairs_landings"], ["living", "Living room", "light_fittings_living_room"], ["dining", "Dining room", "light_fittings_dining_room"], ["kitchen", "Kitchen", "light_fittings_kitchen"], ["b1", "Bedroom 1", "light_fittings_bedroom1", { price: "num_ight_fittings_bedroom1_price" }], ["b2", "Bedroom 2", "light_fittings_bedroom2"], ["b3", "Bedroom 3", "light_fittings_bedroom3"]].map(function (k) { return item(k[0], k[1], k[2], k[3]); });
  var lOthers = [0, 1, 2, 3].map(function (i) { return { id: "o" + i, label: "Other room " + (i + 1), stem: "light_fittings_other_rooms" + (i ? i : ""), desc: "txt_light_fittings_other_rooms" + (i ? i : ""), other: true, descLabel: "Which room?" }; });
  u.push(sec10("t6", "6", "s7", "Light fittings", "Ceiling lights, pendants and wall lights. If you take a light fitting, it is assumed you will leave a ceiling rose, flex, bulb holder and bulb in a safe condition.", lights.concat(lOthers)));

  // 7 Fitted units
  var units = [["hall", "Hall, stairs and landing", "fitted_units_hall_stairs_landings"], ["living", "Living room", "fitted_units_living_room"], ["dining", "Dining room", "fitted_units_dining_room"], ["kitchen", "Kitchen", "fitted_units_kitchen"], ["b1", "Bedroom 1", "fitted_units_bedroom1"], ["b2", "Bedroom 2", "fitted_units_bedroom2"], ["b3", "Bedroom 3", "fitted_units_bedroom3"]].map(function (k) { return item(k[0], k[1], k[2]); });
  var uOthers = [0, 1, 2, 3].map(function (i) { return { id: "o" + i, label: "Other room " + (i + 1), stem: "fitted_units_other_rooms" + (i ? i : ""), desc: "txt_fitted_units_other_rooms" + (i ? i : ""), other: true, descLabel: "Which room?" }; });
  u.push(sec10("t7", "7", "s8", "Fitted units", "Fitted units are things like built-in cupboards, shelves and wardrobes that are fixed to the property.", units.concat(uOthers)));

  // 8 Outdoor
  var outdoor = [["furn", "Garden furniture", "garden_furniture"], ["orn", "Garden ornaments", "garden_ornaments"], ["trees", "Trees, plants, shrubs", "trees_plants_shrubs"], ["bbq", "Barbecue", "barbecue"], ["bins", "Dustbins", "dustbins"], ["shed", "Garden shed", "garden_shed"], ["green", "Greenhouse", "greenhouse"], ["heater", "Outdoor heater", "outdoor_heater"], ["lights", "Outside lights", "outside_lights"], ["butt", "Water butt", "water_butt"], ["line", "Clothes line", "clothes_line"], ["rotary", "Rotary line", "rotary_line"]].map(function (k) { return item(k[0], k[1], k[2]); });
  var oOthers = [0, 1, 2, 3, 4].map(function (i) { return { id: "o" + i, label: "Other item " + (i + 1), stem: "garden_other_items" + (i ? i : ""), desc: "txt_garden_other_items" + (i ? i : ""), other: true }; });
  u.push(sec10("t8", "8", "s9", "Outdoor area", "Anything in the garden, yard, balcony or outbuildings.", outdoor.concat(oOthers)));

  // 9 TV & telephone
  u.push(sec10("t9", "9", "s10", "Television and telephone", "Aerials, dishes and telephone equipment.", [item("tel", "Telephone receivers", "telephone"), item("tv", "Television aerial", "television_aerial"), item("radio", "Radio aerial", "radio_aerial"), item("sat", "Satellite dish", "satelitte_dish")]));

  // 10 Fuel
  u.push(sec10("t10", "10", "s11", "Stock of fuel", "Any fuel left at the property: for example, oil in a tank, a stack of wood or LPG gas bottles.", [item("oil", "Oil", "oil"), item("wood", "Wood", "wood"), item("lpg", "Liquefied Petroleum Gas (LPG)", "LPG")]));

  // 11 Other items
  var fo = [{ id: "o0", stem: "other_items", desc: "txt_other_items1" }, { id: "o1", stem: "other_items1", desc: "txt_other_items2" }, { id: "o2", stem: "other_items2", desc: "txt_other_items3" }, { id: "o3", stem: "other_items3", desc: "txt_other_items4" }].map(function (o, i) { return Object.assign(o, { label: "Other item " + (i + 1), other: true }); });
  u.push(sec10("t11", "11", "s12", "Other items", "Anything else that is included or excluded, or that you are offering for sale, that has not already been covered. Leave this blank if there is nothing to add.", fo));

  FORMS.TA10 = {
    id: "TA10", code: "TA10", title: "Fittings and Contents Form", edition: "3rd edition (2013)", file: "assets/forms/TA10.pdf", pdfName: "TA10_Fittings_and_Contents_Form",
    blurb: "A room-by-room list of what stays and what goes: fixtures, fittings, carpets, curtains, appliances and garden items.",
    who: "Usually requested for every sale", time: "15–30 min",
    guide: { label: "Law Society transaction (TA) forms page", url: "https://www.lawsociety.org.uk/topics/property/transaction-forms", none: true },
    overflow: null,
    sections: S10, steps: u
  };
})(window);
