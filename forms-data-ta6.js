/* =========================================================
   Question data: shared builders + TA6 Property Information Form
   (Law Society TA6, 6th edition, 2025)
   Each step = one screen. Keys are local to a form; keys starting "c_"
   are shared across all three forms (property, sellers, solicitor).
   ========================================================= */
(function (root) {
  "use strict";
  var FORMS = (root.PF_FORMS = root.PF_FORMS || {});

  /* ---------- builders ---------- */
  var O = function (v, l, f) { return { v: v, l: l, f: f }; };
  var H = {
    O: O,
    yn: function (key, fy, fn, x) { return Object.assign({ kind: "choice", key: key, options: [O("yes", "Yes", fy), O("no", "No", fn)] }, x); },
    ynk: function (key, fy, fn, fk, x) { return Object.assign({ kind: "choice", key: key, options: [O("yes", "Yes", fy), O("no", "No", fn), O("nk", "Not known", fk)] }, x); },
    yna: function (key, fy, fn, fa, x) { return Object.assign({ kind: "choice", key: key, options: [O("yes", "Yes", fy), O("no", "No", fn), O("na", "Not applicable", fa)] }, x); },
    docs: function (key, label, fa, ff, third, x) {
      var opts = [O("attached", "Attached", fa), O("follow", "To follow", ff)];
      if (third) opts.push(O(third[0], third[1], third[2]));
      return Object.assign({ kind: "choice", key: key, doc: true, variant: "docs", label: label, options: opts }, x);
    },
    area: function (key, field, label, x) { return Object.assign({ kind: "area", key: key, field: field, label: label }, x); },
    txt: function (key, field, label, x) { return Object.assign({ kind: "text", key: key, field: field, label: label }, x); },
    note: function (text, x) { return Object.assign({ kind: "note", text: text }, x); },
    group: function (label, controls, x) { return Object.assign({ kind: "group", label: label, controls: controls }, x); },
    is: function (key) { var v = [].slice.call(arguments, 1); return function (a) { return v.indexOf(a[key]) > -1; }; },
    any: function (keys, val) { return function (a) { return keys.some(function (k) { return a[k] === val; }); }; }
  };
  root.PF_H = H;

  var yn = H.yn, ynk = H.ynk, yna = H.yna, docs = H.docs, area = H.area, txt = H.txt, note = H.note, group = H.group, is = H.is, O_ = H.O;

  /* A yes/no (optionally Not known / Not applicable) question with a details box that appears on "Yes". */
  function yd(id, num, sec, title, plain, f, x) {
    x = x || {};
    var q = f.k ? ynk(id, f.y, f.n, f.k) : f.na ? yna(id, f.y, f.n, f.na) : yn(id, f.y, f.n);
    var c = [q];
    if (f.d) c.push(area(id + "_d", f.d, f.dl || "Please give details", { show: is(id, "yes") }));
    if (f.docs) c.push(docs(id + "_doc", f.docl || "Copy of the document", f.docs[0], f.docs[1], f.docs[2] ? ["na", "Not available", f.docs[2]] : null, { show: is(id, "yes") }));
    return Object.assign({ id: id, num: num, sec: sec, title: title, plain: plain, controls: c }, x.step || {});
  }

  /* shared steps (identical answers feed the matching field on every form) */
  H.commonProperty = function (map) {
    return {
      id: "property", num: "1", sec: "s1", title: "Which property is being sold?",
      plain: "Enter the full address as it appears on your title documents or council tax bill. The same details are used on every form you complete here, so you only type them once.",
      controls: [
        area("c_address", { fieldBy: map.address }, "Address of the property", { need: true, rows: 4, ph: "Flat 2, 14 Example Road\nExample Town" }),
        txt("c_postcode", { fieldBy: map.postcode }, "Postcode", { need: true, maxLength: 8, upper: true, ph: "AB1 2CD" }),
        txt("c_uprn", { fieldBy: map.uprn || {} }, "UPRN (if known)", { opt: true, only: ["TA6", "TA7"], hint: "A Unique Property Reference Number is a number the council gives every address. Leave this blank if you don't know it; your solicitor can find it." })
      ]
    };
  };
  H.commonSellers = function (map) {
    return {
      id: "sellers", num: "1", sec: "s1", title: "Who is selling?",
      plain: "Give the full name of every owner, exactly as it appears on the title (for example, “Mr John Smith and Mrs Jane Smith”). If you are selling on behalf of someone else, give the name of the owner and tell us your role on the next screen.",
      controls: [area("c_sellers", { fieldBy: map.sellers }, "Full name(s) of the seller(s)", { need: true, rows: 3 })]
    };
  };
  H.commonSolicitor = function (map, withContact) {
    var c = [
      txt("c_sol_firm", { fieldBy: map.firm }, "Name of solicitor’s firm", { opt: true }),
      area("c_sol_address", { fieldBy: map.address }, "Firm’s address", { opt: true, rows: 3 })
    ];
    if (withContact) c.push(txt("c_sol_postcode", { fieldBy: map.postcode }, "Firm’s postcode", { opt: true, maxLength: 8, upper: true }), txt("c_sol_contact", { fieldBy: map.contact }, "Contact name", { opt: true }));
    c.push(txt("c_sol_email", { fieldBy: map.email }, "Email", { opt: true, type: "email" }), txt("c_sol_ref", { fieldBy: map.ref }, "Their reference number", { opt: true }));
    return {
      id: "solicitor", num: "1", sec: "s1", title: "Your solicitor’s details",
      plain: "Your solicitor will normally give you these details. If you don’t have them to hand, press “Skip for now”; your solicitor can add them later.",
      controls: c
    };
  };

  /* =========================================================
     TA6
     ========================================================= */
  var S = [
    { id: "s1", title: "Property and seller details" }, { id: "s2", title: "Boundaries" }, { id: "s3", title: "Disputes" },
    { id: "s4", title: "Notices" }, { id: "s5", title: "Alterations" }, { id: "s6", title: "Guarantees and warranties" },
    { id: "s7", title: "Insurance" }, { id: "s8", title: "Environmental matters" }, { id: "s9", title: "Rights and arrangements" },
    { id: "s10", title: "Parking" }, { id: "s11", title: "Services" }, { id: "s12", title: "Connection to services" },
    { id: "s13", title: "Transaction information" }, { id: "s14", title: "Completion" }, { id: "s15", title: "Additional information" }
  ];

  var st = [];

  /* ---- 1. Property and seller details ---- */
  st.push(H.commonProperty({ address: { TA6: "txt_addressproperty", TA7: "txt_addressproperty", TA10: "txt_address" }, postcode: { TA6: "txt_postcode", TA7: "txt_postcode", TA10: "txt_postcode" }, uprn: { TA6: "txt_UPRN", TA7: "txt_UPRN" } }));
  st.push(H.commonSellers({ sellers: { TA6: "txt_fullnameseller", TA7: "txt_fullnameseller", TA10: "txt_name_seller" } }));
  st.push({
    id: "role", num: "1", sec: "s1", title: "What is your role in the sale?",
    plain: "Most people are simply the owner (“seller”). Choose another option only if you are dealing with the sale on someone else’s behalf: an executor or administrator of an estate after a death, an attorney under a power of attorney, or a trustee.",
    controls: [{ kind: "multi", key: "role", options: [O_("seller", "Seller(s)", "chk_Role_seller"), O_("exec", "Executor(s) / Administrator(s)", "chk_Role_Executor"), O_("att", "Attorney(s)", "chk_Role_Attorney"), O_("trustee", "Trustee(s)", "chk_Role_trustee")], hint: "Tick the one that applies. Tick more than one only if you act in more than one role." }]
  });
  st.push({
    id: "owned", num: "1", sec: "s1", title: "When did you become the owner (or get authority to sell)?",
    plain: "This is the date you completed your purchase, inherited the property, or were given authority to sell it. Your completion statement or the title register will show it. If you cannot remember the exact day, give your best estimate (for example, “around June 2015”).",
    controls: [txt("date_owned", "txt_date_of_ownership", "Date (DD/MM/YYYY)", { ph: "DD/MM/YYYY" })]
  });
  st.push({
    id: "company", num: "1", sec: "s1", title: "Is the seller a company?",
    plain: "Say “No” if you are selling as an individual or as individuals. Answer “Yes” only if the property is owned by a limited company or similar organisation.",
    controls: [
      yn("is_company", null, null),
      txt("co_no", "txt_seller_Company_number", "Company number", { show: is("is_company", "yes") }),
      txt("co_dir", "txt_seller_Auth_Person", "Director or authorised person", { show: is("is_company", "yes") }),
      txt("co_country", "txt_seller_Country", "Country of incorporation", { show: is("is_company", "yes"), ph: "England and Wales" })
    ]
  });
  st.push(H.commonSolicitor({ firm: { TA6: "txt_namesolicitorsfirm", TA10: "txt_seller_solicitor" }, address: { TA6: "txt_addresssolicitorsfirm", TA10: "txt_seller_solicitor_address" }, postcode: { TA6: "txt_sol_postcode" }, contact: { TA6: "txt_sol_contact" }, email: { TA6: "txt_email", TA10: "txt_seller_solicitor_email" }, ref: { TA6: "txt_sol_ref", TA10: "txt_seller_solicitor_reference" } }, true));

  /* ---- 2. Boundaries ---- */
  var bsides = [["left", "(a) On the left", "Boundary left - "], ["right", "(b) On the right", "Boundary right - "], ["rear", "(c) At the rear", "Boundary rear - "], ["front", "(d) At the front", "Boundary front - "]];
  st.push({
    id: "q2_1", num: "2.1", sec: "s2", title: "Who owns or looks after the boundary features on each side?",
    plain: "Boundary features are the fences, walls and hedges around your plot. Stand in the road looking at the property: “left” and “right” are as you see them. For each side say who owns the boundary, or who accepts responsibility for repairing it. If you simply don’t know, choose “Not known”; that is an acceptable answer.",
    figure: "boundaries",
    controls: bsides.map(function (b) {
      return { kind: "choice", key: "b_" + b[0], label: b[1], variant: "seg", options: [O_("seller", "Seller", b[2] + "seller"), O_("neighbour", "Neighbour", b[2] + "neighbour"), O_("shared", "Shared", b[2] + "shared"), O_("nk", "Not known", b[2] + (b[0] === "right" ? " not known" : "not known"))] };
    })
  });
  st.push({
    id: "q2_2", num: "2.2", sec: "s2", title: "Is the shape of your boundary irregular?",
    plain: "Most plots are simple shapes with straight edges. If yours has an unusual shape (for example, a boundary that steps in or out, or a shared access strip), the buyer needs to know exactly who owns what. You can describe it in writing or give your solicitor a plan.",
    controls: [
      yn("irregular", null, null),
      area("q2_2_d", "txt_2_2_details", "Describe who owns which parts", { show: is("irregular", "yes") }),
      { kind: "choice", key: "q2_2_p", doc: true, variant: "docs", label: "Plan showing ownership", show: is("irregular", "yes"), options: [O_("attached", "Plan attached", "2.2 plan attached"), O_("follow", "To follow", "2.2 to follow")] }
    ]
  });
  st.push(yd("q2_3", "2.3", "s2", "Has any boundary been moved, any land added, or has a neighbour taken over part of your property?", "Think about fences that have been put up in a different place from the old one, extra land you have bought or been given, or a neighbour’s extension, shed or garden that has crept onto your land.", { y: "2.3 yes", n: "2.3 no", d: "txt_2_23_details" }));
  st.push(yd("q2_4", "2.4", "s2", "Does any part of the property or its buildings overhang or project under neighbouring land or the road?", "Examples: a cellar that runs under the pavement, eaves or a bay window that overhang next door, or a covered walkway. Choose “Not known” if you are not sure.", { y: "2.4 yes", n: "2.4 no", k: "2.4 not known", d: "txt_2_4_details" }));
  st.push({
    id: "q2_5", num: "2.5", sec: "s2", title: "Have you given or received a Party Wall notice?",
    plain: "The Party Wall etc. Act 1996 requires neighbours to be notified before certain building work near or on a shared wall or boundary. Say Yes if you, a previous owner (if you know), or a neighbour have sent or received one.",
    controls: [yn("q2_5", "2.5 yes", "2.5 No"), area("q2_5_d", "txt_2_5_details", "Give details of any works carried out or agreed", { show: is("q2_5", "yes") }), docs("q2_5_doc", "Copy of the Party Wall notice", "2.5 attached", "2.5 to follow", null, { show: is("q2_5", "yes") })]
  });

  /* ---- 3. Disputes ---- */
  st.push(yd("q3_1", "3.1", "s3", "Are you aware of any disputes or complaints about the property or one nearby?", "Include disagreements with neighbours (noise, parking, boundaries, trees) and complaints made by you or about you, even if they were settled. If something has happened, say when and who was involved.", { y: "3.1 yes", n: "3.1 no", d: "txt_3_1_details", dl: "Give details: when it happened and who was involved" }));
  st.push(yd("q3_2", "3.2", "s3", "Is there anything that might lead to a dispute?", "This is about problems that could develop into a dispute in future, even though nothing has been formally raised yet.", { y: "3.2 yes", n: "3.2 no", d: "txt_3_2_details" }));

  /* ---- 4. Notices ---- */
  st.push(yd("q4_1", "4.1", "s4", "Have you had any notices or discussions that affect the property or one nearby?", "Think about letters, emails or conversations with a neighbour, the council or a government department; for example, about planning, noise, trees, roadworks or a compulsory purchase.", { y: "4.1 yes", n: "4.1 no", d: "txt_4_1_details" }));
  st.push(yd("q4_2", "4.2", "s4", "Are you aware of plans to develop property or land nearby?", "For example, a new housing estate, a road scheme, or a neighbour’s large extension. Planning applications for nearby land can be found on the council’s website.", { y: "4.2 yes", n: "4.2 no", d: "txt_4_2_details" }));
  st.push(yd("q4_3", "4.3", "s4", "Are you aware of proposals to alter nearby buildings or change how they are used?", "For example, a nearby shop becoming flats, or a house becoming a business.", { y: "4.3 yes", n: "4.3 no", d: "txt_4_3_details" }));

  /* ---- 5. Alterations ---- */
  var alt = [["a", "(a) Replacement windows, roof windows, roof lights or glazed doors since 1 April 2002"], ["b", "(b) An extension"], ["c", "(c) A conservatory"], ["d", "(d) A loft conversion"], ["e", "(e) A garage conversion"], ["f", "(f) Removal of internal walls"], ["g", "(g) Removal of a chimney breast"], ["h", "(h) Insulation"], ["i", "(i) Other building works or changes to the property"]];
  st.push({
    id: "q5_1", num: "5.1", sec: "s5", title: "Has the property been altered in any of these ways?",
    plain: "Answer for the whole time you have owned the property, and for earlier owners if you know. Replacement windows installed since April 2002 normally needed building regulations approval or an installer’s certificate (such as FENSA). Gas and electrical work is covered later, in section 11, so leave it out here.",
    controls: alt.map(function (r) { return { kind: "choice", key: "a_" + r[0], label: r[1], variant: "seg", options: [O_("yes", "Yes", "5.1" + r[0] + " yes"), O_("no", "No", "5.1" + r[0] + " no")] }; })
  });
  var anyAlt = H.any(alt.map(function (r) { return "a_" + r[0]; }), "yes");
  st.push({ id: "q5_2a", num: "5.2(a)", sec: "s5", title: "What work was done, and when?", plain: "For each “Yes” in the last question, say briefly what was done and the year it was carried out. If you don’t know the date, write “not known”.", when: anyAlt, controls: [area("q5_2a_d", "txt_5_2a_details", "Details of the work and the date", { rows: 5 })] });
  st.push({ id: "q5_2b", num: "5.2(b)", sec: "s5", title: "Has all of this work been completed?", plain: "Say No if any job is unfinished (for example, a conversion that has not been signed off).", when: anyAlt, controls: [yn("q5_2b", "5.2b yes", "5.2b no"), area("q5_2b_d", "txt_5_2b_details", "What remains to be completed?", { show: is("q5_2b", "no") })] });
  st.push({
    id: "q5_2c", num: "5.2(c)", sec: "s5", title: "Do you have the paperwork for this work?",
    plain: "Please give your solicitor copies of any planning permissions, building regulations approvals, completion certificates and competent person certificates (for example, from FENSA, Gas Safe or NICEIC). If you don’t have them, choose “Not available”.",
    when: anyAlt, controls: [docs("q5_2c", "Planning and building regulations paperwork", "5.2c attached", "5.2c to follow", ["na", "Not available", "5.2c not available"])]
  });
  st.push({
    id: "q5_2d", num: "5.2(d)", sec: "s5", title: "Was any of the work done while you owned the property?",
    plain: "If it was, the buyer will want to know that you obtained the permissions or certificates when they were needed.", when: anyAlt,
    controls: [
      yn("own_period", null, null),
      { kind: "choice", key: "q5_2di", label: "Did you get the planning permissions, building regulations approvals, completion certificates or competent person certificates when needed?", show: is("own_period", "yes"), options: [O_("yes", "Yes", "5.2di yes"), O_("no", "No", "5.2di no")] },
      area("q5_2dii_d", "txt_5_2ii_details", "If they were not needed, explain why", { show: function (a) { return a.own_period === "yes" && a.q5_2di === "no"; } })
    ]
  });
  st.push({ id: "q5_3", num: "5.3", sec: "s5", title: "Is any part of the property used only for non-residential purposes?", plain: "For example, a shop, office or workshop. Say No if the whole property is used as a home (including working from home).", controls: [yn("q5_3", "5.3 yes", "5.3 no"), area("q5_3_d", "txt_5_3_details", "Give details", { show: is("q5_3", "yes") }), docs("q5_3_doc", "Planning permission for that use", "5.3 attached", "5.3 to follow", null, { show: is("q5_3", "yes") })] });
  st.push(yd("q5_4", "5.4", "s5", "Are you aware of any breach of planning or building regulations conditions, unfinished work, or work without the necessary consents?", "Be open here: it is far better to disclose a problem now than for the buyer to find it later.", { y: "5.4 yes", n: "5.4 no", d: "txt_5_4_details" }));
  st.push(yd("q5_5", "5.5", "s5", "Are there any planning or building control issues still to be resolved?", "For example, an enforcement letter, an outstanding completion certificate, or a retrospective application.", { y: "5.5 yes", n: "5.5 no", d: "txt_5_5_details" }));

  /* solar */
  st.push({ id: "q5_6", num: "5.6", sec: "s5", title: "Is there a solar power system at the property?", plain: "This covers solar panels (or similar) that make electricity, hot water or heating. If there is none, we’ll skip the follow-up solar questions.", controls: [yn("q5_6", "5.6 yes", "5.6 no")] });
  var solar = is("q5_6", "yes");
  st.push({ id: "q5_6a", num: "5.6(a)", sec: "s5", title: "Does it provide only hot water or heating (not electricity)?", plain: "Say Yes for a system that only heats water or the building, such as solar thermal panels.", when: solar, controls: [yn("q5_6a", "5.6a yes", "5.6a no")] });
  st.push({ id: "q5_6b", num: "5.6(b)", sec: "s5", title: "Which year was it installed?", plain: "Give the four-digit year. Check the installation certificate if you have one.", when: solar, controls: [txt("q5_6b", "txt_5_6_details", "Year (YYYY)", { ph: "2016", maxLength: 4, num: true })] });
  st.push({ id: "q5_6c", num: "5.6(c)", sec: "s5", title: "Do you own the system outright?", plain: "Say No if you rent it, or lease it from a solar company, or it is paid for through a finance agreement that is still running.", when: solar, controls: [yn("q5_6c", "5.6c yes", "5.6c no")] });
  st.push({ id: "q5_6d", num: "5.6(d)", sec: "s5", title: "Has a long lease of the roof or airspace been granted to a solar provider?", plain: "Some “rent-a-roof” schemes lease your roof to a company for around 20–25 years. If so, the buyer needs a copy of that lease.", when: solar, controls: [yn("q5_6d", "5.6d yes", "5.6d no"), docs("q5_6d_doc", "Copy of the roof lease", "5.6d attached", "5.6d to follow", null, { show: is("q5_6d", "yes") })] });
  st.push({ id: "q5_6e", num: "5.6(e)", sec: "s5", title: "Do you have a maintenance agreement for the system?", plain: "An agreement with a company to service or maintain the panels.", when: solar, controls: [yn("q5_6e", "5.6e yes", "5.6e no"), docs("q5_6e_doc", "Copy of the maintenance agreement", "5.6e attached", "5.6e to follow", null, { show: is("q5_6e", "yes") })] });
  st.push({ id: "q5_6f", num: "5.6(f)", sec: "s5", title: "Is there a battery for storing solar power?", plain: "Home batteries store spare solar electricity for later use.", when: solar, controls: [yn("q5_6f", "5.6f yes", "5.6f no"), area("q5_6f_d", "txt_5_6f_details", "Make, model and storage capacity (kWh)", { show: is("q5_6f", "yes"), rows: 2 })] });
  st.push({
    id: "q5_6g", num: "5.6(g)", sec: "s5", title: "Does the system feed electricity into the National Grid?", plain: "If your panels send spare electricity to the grid you may be paid for it under the Feed-in Tariff (FIT) or Smart Export Guarantee (SEG). The buyer needs to know whether those payments can be passed on to them. Give your solicitor a copy of the agreement and a recent energy bill.", when: solar,
    controls: [
      yn("q5_6g", "5.6g yes", "5.6g no"),
      { kind: "choice", key: "q5_6gi", label: "Is a Feed-in Tariff (FIT) or Smart Export Guarantee (SEG) in place?", show: is("q5_6g", "yes"), options: [O_("yes", "Yes", "5.6gi yes"), O_("no", "No", "5.6gi no")] },
      docs("q5_6gii", "Copy of the FIT/SEG agreement", "5.6gii attached", "5.6gii to follow", null, { show: function (a) { return a.q5_6g === "yes" && a.q5_6gi === "yes"; } }),
      docs("q5_6giii", "Electricity bill showing the credit paid for generation", "5.6giii attached", "5.6giii to follow", null, { show: function (a) { return a.q5_6g === "yes" && a.q5_6gi === "yes"; } }),
      docs("q5_6giv", "Details of how the FIT/SEG benefit passes to the buyer on completion", "5.6giv attached", "5.6giv to follow", null, { show: function (a) { return a.q5_6g === "yes" && a.q5_6gi === "yes"; } })
    ]
  });
  st.push({ id: "q5_6h", num: "5.6(h)", sec: "s5", title: "Do you have the building regulations or installation certificate?", plain: "The installer should have given you a completion or compliance certificate (for example, an MCS certificate). Your solicitor needs a copy.", when: solar, controls: [docs("q5_6h", "Installation certificate", "5.6h attached", "5.6h to follow", ["na", "Not available", "5.6h not available"])] });

  st.push({ id: "q5_7", num: "5.7", sec: "s5", title: "Is the property (or any part) a listed building?", plain: "Listed buildings are protected for their historic or architectural importance, which restricts the changes you can make. You can check on the National Heritage List for England (or Cadw in Wales).", controls: [ynk("q5_7", "5.7 yes", "5.7 no", "5.7 not known")] });
  st.push({ id: "q5_8", num: "5.8", sec: "s5", title: "Is the property (or any part) in a conservation area?", plain: "Conservation areas have extra planning controls. Your council’s website or your solicitor’s search results will confirm this.", controls: [ynk("q5_8", "5.8 yes", "5.8 no", "5.8 not known")] });
  st.push({
    id: "q5_9", num: "5.9", sec: "s5", title: "Is any tree on or overhanging the property protected by a Tree Preservation Order?", plain: "A Tree Preservation Order (TPO) is a council order protecting particular trees: it is usually an offence to cut or lop them without permission.",
    controls: [
      ynk("q5_9", "5.9 yes", "5.9 no", "5.9 not known"),
      { kind: "choice", key: "q5_9w", label: "Have any works been carried out on those trees?", show: is("q5_9", "yes"), options: [O_("yes", "Yes", "5.9 if yes, yes"), O_("no", "No", "5.9 if yes, no"), O_("nk", "Not known", "5.9 if yes, not known")] },
      area("q5_9_d", "txt_5_9_details", "Give details of the works", { show: function (a) { return a.q5_9 === "yes" && a.q5_9w === "yes"; } }),
      docs("q5_9_doc", "Copy of the TPO and any related documents", "5.9 attached", "5.9 to follow", null, { show: is("q5_9", "yes") })
    ]
  });

  /* ---- 6. Guarantees ---- */
  var gw = [["a", "(a) New home warranty (e.g. NHBC)"], ["b", "(b) Damp proofing"], ["c", "(c) Timber treatment"], ["d", "(d) Windows, roof lights, roof windows or glazed doors"], ["e", "(e) Roofing"], ["f", "(f) Boiler or heating systems"], ["g", "(g) Underpinning"], ["h", "(h) Insulation"], ["i", "(i) Other"]];
  st.push({
    id: "q6_1", num: "6.1", sec: "s6", title: "Does the property have any of these guarantees or warranties that are still valid?",
    plain: "Choose Yes only for guarantees that have not yet expired. For each one you have, say whether you are handing a copy over with this form or will send it later.",
    controls: gw.map(function (r) {
      var f = r[0];
      var ctrls = [
        { kind: "choice", key: "g_" + f, variant: "seg", options: [O_("yes", "Yes", "6.1" + f + " yes"), O_("no", "No", "6.1" + f + " no")] },
        docs("g_" + f + "_d", "Copy of the guarantee", "6.1" + f + " attached", f === "g" ? "5.1g to follow" : "6.1" + f + " to follow", null, { show: is("g_" + f, "yes") })
      ];
      if (f === "i") ctrls.push(txt("g_i_t", "txt_6_1_details", "What is it?", { show: is("g_i", "yes") }));
      return group(r[1], ctrls);
    })
  });
  st.push(yd("q6_2", "6.2", "s6", "Are you aware of any claims under these guarantees?", "Any claim made by you or an earlier owner, whether or not it was successful.", { y: "6.2 yes", n: "6.2 no", d: "txt_6_2_details" }));
  st.push(yd("q6_3", "6.3", "s6", "Is there anything that may breach the terms of these guarantees?", "For example, work that might void a guarantee, or a service that was missed.", { y: "6.3 yes", n: "6.3 no", d: "txt_6_3_details" }));

  /* ---- 7. Insurance ---- */
  st.push({ id: "q7_1", num: "7.1", sec: "s7", title: "Do you insure the property?", plain: "Say Yes if you arrange your own buildings insurance. Say No if someone else insures it (for example, in a flat the landlord or management company usually does). Keep your insurance in place until completion.", controls: [yn("q7_1", "7.1 yes", "7.1 no"), area("q7_1_d", "txt_7_1_details", "Who insures the property?", { show: is("q7_1", "no"), rows: 2 })] });
  st.push(yd("q7_2", "7.2", "s7", "Has insurance ever been difficult to obtain, or been subject to special conditions?", "For example, a higher excess, a refusal to cover subsidence or flooding, or extra premiums.", { y: "7.2 yes", n: "7.2 no ", d: "txt_7_2_details" }));
  st.push(yd("q7_3", "7.3", "s7", "Have you made any buildings insurance claims?", "Include claims for storm, escape of water, subsidence, fire and so on, even if small.", { y: "7.3 yes", n: "7.3 no", d: "txt_7_3_details", dl: "Give details, including dates and how each claim was resolved" }));

  /* ---- 8. Environmental ---- */
  var fl = [["gw", "Ground water"], ["sf", "Sewer flooding"], ["sw", "Surface water"], ["cf", "Coastal flooding"], ["rf", "River flooding"], ["other", "Other"]];
  st.push({
    id: "q8_1", num: "8.1", sec: "s8", title: "Has the property, or any part of it, ever been flooded?", plain: "“Flooding” means land or buildings that are not normally under water becoming covered by water (not a burst pipe or a leaking roof). Include flooding before your time if you know about it.",
    controls: [
      yn("q8_1", "8.1 yes", "8.1 no"),
      group("What type of flooding?", fl.map(function (r) { return { kind: "choice", key: "fl_" + r[0], label: r[1], variant: "seg", options: [O_("yes", "Yes", "8.1 " + r[0] + " yes"), O_("no", "No", "8.1 " + r[0] + " no")] }; }), { show: is("q8_1", "yes") }),
      area("q8_1_d", "txt_8_1_details", "When did it happen and which parts flooded?", { show: is("q8_1", "yes") })
    ]
  });
  st.push(yd("q8_2", "8.2", "s8", "Are there any flood defences at the property?", "For example, flood barriers, raised air bricks, sump pumps or non-return valves.", { y: "8.2 yes", n: "8.2 no", k: "8.2 not known", d: "txt_8_2_details" }));
  st.push({
    id: "q8_3", num: "8.3", sec: "s8", title: "Has the property been tested for radon?", plain: "Radon is a natural radioactive gas that can build up in buildings in some parts of the country. A test involves leaving small detectors in the property for a few months. If a test was done, say Yes, give your solicitor the report and say whether the result was below the recommended action level.",
    controls: [
      ynk("q8_3", "8.3 yes", "8.3 no", "8.3 not known"),
      docs("q8_3a", "Copy of the radon report", "8.3a attached", "8.3a to follow", null, { show: is("q8_3", "yes") }),
      { kind: "choice", key: "q8_3b", label: "Was the result below the “recommended action level”?", show: is("q8_3", "yes"), options: [O_("yes", "Yes", "8.3b yes"), O_("no", "No", "8.3b no")] }
    ]
  });
  st.push({ id: "q8_4", num: "8.4", sec: "s8", title: "Were any measures taken to reduce radon in the property?", plain: "These could have been taken when the property was built or extended, for example a radon sump or a membrane under the floor.", controls: [ynk("q8_4", "8.4 yes", "8.4 no", "8.4 not known")] });
  st.push({ id: "q8_5", num: "8.5", sec: "s8", title: "Have any installations been paid for under the Green Deal?", plain: "The Green Deal was a government scheme in which improvements (such as insulation or a boiler) were paid for through your electricity bill. If so, the buyer takes over responsibility for the repayments.", controls: [yn("q8_5", "8.5 yes", "8.5 no"), area("q8_5_d", "txt_8_5_details", "Details of all installations", { show: is("q8_5", "yes") }), docs("q8_5_doc", "Copy of your last electricity bill", "8.5 attached", "8.5 to follow", null, { show: is("q8_5", "yes") })] });
  st.push({
    id: "q8_6", num: "8.6", sec: "s8", title: "Is the property affected by Japanese knotweed?", plain: "Japanese knotweed is a fast-growing invasive plant that can damage structures and make it harder to get a mortgage. Its roots can spread underground where they cannot be seen, so “Not known” is often the honest answer if you are unsure.",
    controls: [
      ynk("q8_6", "8.6 yes", "8.6 no", "8.6 not known"),
      { kind: "choice", key: "q8_6p", label: "Is there a management and treatment plan in place?", show: is("q8_6", "yes"), options: [O_("yes", "Yes", "8.6 if yes, yes"), O_("no", "No", "8.6 if yes, no"), O_("nk", "Not known", "8.6 if yes, not known")] },
      docs("q8_6d", "Copy of the plan and any linked insurance", "8.6 if yes, attached", "8.6 if yes, to follow", null, { show: function (a) { return a.q8_6 === "yes" && a.q8_6p === "yes"; } })
    ]
  });
  st.push({ id: "q8_7", num: "8.7", sec: "s8", title: "Has a Japanese knotweed survey been carried out?", plain: "A survey is a specialist inspection report for knotweed on or near the property. If there is one, attach it, together with any management plan for treating the plant.", controls: [ynk("q8_7", "8.7 yes", "8.7 no", "8.7 not known"), docs("q8_7_doc", "Copy of the survey", "8.7 attached", "8.7 to follow", null, { show: is("q8_7", "yes") })] });

  /* ---- 9. Rights ---- */
  st.push(yd("q9_1", "9.1", "s9", "Do you use any rights or arrangements over other people’s property?", "For example, a shared driveway, a path across a neighbour’s land, a right to use a shared garden, or a right of access to maintain your wall. These are sometimes informal.", { y: "9.1 yes", n: "9.1 no", d: "txt_9_1_details" }));
  st.push(yd("q9_2", "9.2", "s9", "Have you been asked to contribute towards the cost of jointly used facilities?", "Examples: sharing the cost of resurfacing a private road or maintaining a shared drain. Choose “Not applicable” if there is nothing shared.", { y: "9.2 yes", n: "9.2 no", na: "9.2 not applicable", d: "txt_9_2_details", dl: "How much, how often and who do you pay?" }));
  st.push(yd("q9_3", "9.3", "s9", "Is there any disagreement or complaint about these rights or arrangements?", "Include anything raised in writing or in conversation.", { y: "9.3 yes", n: "9.3 no", k: "9.3 not known", d: "txt_9_3_details" }));
  st.push(yd("q9_4", "9.4", "s9", "Do owners of other properties use any rights or arrangements over your property?", "For example, a neighbour who walks across your land to reach theirs, or who parks on your drive.", { y: "9.4 yes", n: "9.4 no", d: "txt_9_4_details" }));
  st.push(yd("q9_5", "9.5", "s9", "Have you asked other owners to contribute towards the cost of jointly used facilities?", "For example, if you maintain a shared path and ask the neighbours to pay a share.", { y: "9.5 yes", n: "9.5 no", na: "9.5 not applicable", d: "txt_9_5_details", dl: "Do you receive the payment, or is it paid to someone else? How much, and how often?" }));
  st.push(yd("q9_6", "9.6", "s9", "Is there any disagreement or complaint about these rights or arrangements?", "Include anything raised in writing or in conversation.", { y: "9.6 yes", n: "9.6 no", k: "9.6 not known", d: "txt_9_6_details" }));
  st.push({ id: "q9_7", num: "9.7", sec: "s9", title: "Do any drains, pipes or wires serving your property cross someone else’s land?", plain: "For example, your sewer pipe running under next door’s garden to reach the road.", controls: [ynk("q9_7", "9.7 yes", "9.7 no", "9.7 not known")] });
  st.push({ id: "q9_8", num: "9.8", sec: "s9", title: "Do any drains, pipes or wires serving another property cross your land?", plain: "For example, a neighbour’s drain running through your back garden.", controls: [ynk("q9_8", "9.8 yes", "9.8 no", "9.8 not known ")] });
  st.push({ id: "q9_9", num: "9.9", sec: "s9", title: "Is there an agreement or arrangement about those drains, pipes or wires?", plain: "This might be a written agreement, a clause in your deeds or a verbal understanding. Tell your solicitor about informal arrangements too: a right that is not written down may need extra steps to protect the buyer.", controls: [ynk("q9_9", "9.9 yes", "9.9 no", "9.9 not known"), area("q9_9_d", "txt_9_9_details", "Give details", { show: is("q9_9", "yes") }), docs("q9_9_doc", "Copy of the agreement", "9.9 attached", "9.9 to follow", null, { show: is("q9_9", "yes") })] });

  /* ---- 10. Parking ---- */
  st.push({ id: "q10_1", num: "10.1", sec: "s10", title: "What are the parking arrangements?", plain: "Describe where vehicles park: for example, a private driveway for two cars, a single garage, an allocated space in a shared car park, or on-street parking only.", controls: [area("q10_1", "txt_10_1_details", "Describe the parking", { rows: 3 })] });
  st.push({ id: "q10_2", num: "10.2", sec: "s10", title: "Is a permit needed to park on the road?", plain: "Say Yes if the council operates a resident’s parking permit scheme in your street.", controls: [yn("q10_2", "10.2 yes", "10.2 no")] });
  st.push({
    id: "q10_3", num: "10.3", sec: "s10", title: "Does the property have an electric vehicle (EV) charging point?", plain: "A fixed charger installed at the property, not a portable charger plugged into a socket. If you have ever run a charging cable across the pavement, mention it: that can need a licence from the council.",
    controls: [
      yn("q10_3", "10.3 yes", "10.3 no"),
      area("q10_3_d", "txt_10_3_details", "Type of charger, connector and where it is", { show: is("q10_3", "yes") }),
      docs("q10_3a", "Building regulations approval for the charger", "10.3a attached", "10.3a to follow", null, { show: is("q10_3", "yes") }),
      { kind: "choice", key: "q10_3b", label: "Does the charging cable have to cross the public pavement?", show: is("q10_3", "yes"), options: [O_("yes", "Yes", "10.3b yes"), O_("no", "No", "10.3b no")] },
      area("q10_3b_d", "txt_10_3b_details", "Give details of any council licence, terms or conditions", { show: function (a) { return a.q10_3 === "yes" && a.q10_3b === "yes"; } })
    ]
  });

  /* ---- 11. Services ---- */
  st.push(yd("q11_1", "11.1", "s11", "Has any electrical installation work been carried out?", "For example, a rewire, a new consumer unit (fuse box), or new circuits for an extension or kitchen.", { y: "11.1 yes", n: "11.1 no", d: "txt_11_1_details", dl: "Give details, including when the work took place" }));
  st.push({ id: "q11_2", num: "11.2", sec: "s11", title: "Are there certificates for that electrical work?", plain: "Electricians registered with a scheme such as NICEIC or NAPIT provide certificates. Building regulations completion certificates count too. If you have a certificate, say Yes and give your solicitor a copy.", controls: [yn("q11_2", "11.2 yes", "11.2 no"), docs("q11_2d", "Copies of the certificates", "11.2 attached", "11.2 to follow", null, { show: is("q11_2", "yes") })] });
  st.push({ id: "q11_3", num: "11.3", sec: "s11", title: "Does the property have an Electrical Installation Condition Report (EICR)?", plain: "An EICR is an inspection report on the condition of the wiring, carried out by a qualified electrician. You do not need one to sell, but a buyer who plans to let the property will usually want one.", controls: [yn("q11_3", "11.3 yes", "11.3 no"), docs("q11_3d", "Copy of the EICR", "11.3 attached", "11.3 to follow", null, { show: is("q11_3", "yes") })] });
  st.push({
    id: "q11_4", num: "11.4", sec: "s11", title: "How is the property heated?", plain: "Tick every type of heating the property has.",
    controls: [
      { kind: "multi", key: "heat", options: [O_("mg", "Mains gas", "11.4 mg"), O_("oil", "Oil", "11.4 oil"), O_("hp", "Heat pumps", "11.4 hp"), O_("lg", "Liquid gas (LPG)", "11.4 lg"), O_("elec", "Electricity", "11.4 elec"), O_("uf", "Underfloor", "11.4 uf"), O_("wb", "Woodburning / multi-fuel stove", "11.4 wb"), O_("other", "Other", "11.4 other")] },
      area("heat_other", "txt_11_4_details", "Please give details of the other heating", { show: function (a) { return (a.heat || []).indexOf("other") > -1; }, rows: 2 })
    ]
  });
  st.push({ id: "q11_4a", num: "11.4(a)", sec: "s11", title: "When was the heating system installed?", plain: "Give the date if you know it; an approximate date (such as “2012”) is fine. Tick “Not known” if you can’t say.", controls: [txt("h_inst", "txt_11_4a_date", "Date (DD/MM/YYYY)", { ph: "DD/MM/YYYY", unknown: "11.4a not known" })] });
  st.push({ id: "q11_4b", num: "11.4(b)", sec: "s11", title: "If there is a boiler, when was it installed?", plain: "Check the boiler’s guarantee, a service record or the installation certificate for the date. Skip this if there is no boiler.", controls: [txt("h_boiler", "txt_11_4b_date", "Date (DD/MM/YYYY)", { ph: "DD/MM/YYYY", unknown: "11.4b not known" })] });
  st.push({ id: "q11_4c", num: "11.4(c)", sec: "s11", title: "Has any part of the heating system (other than the boiler) been replaced?", plain: "For example, new radiators, pipework or a new hot-water cylinder.", controls: [ynk("q11_4c", "11.4c yes", "11.4c no", "11.4c not known")] });
  st.push({ id: "q11_4d", num: "11.4(d)", sec: "s11", title: "Do you have compliance certificates for the heating installation?", plain: "For example, a building regulations completion certificate or a Gas Safe or OFTEC certificate for each system or alteration. A gas boiler fitted on or after 1 April 2005 should have one. Choose “None” if you have none.", controls: [docs("q11_4d", "Compliance certificates", "11.4d attached", "11.4d to follow", ["none", "None", "11.4d none"])] });
  st.push({ id: "q11_4e", num: "11.4(e)", sec: "s11", title: "Do you have the latest inspection report?", plain: "For example, a recent gas safety record or a boiler inspection report. Choose “None” if you have none.", controls: [docs("q11_4e", "Latest inspection report", "11.4e attached", "11.4e to follow", ["none", "None", "11.4e none"])] });
  st.push({ id: "q11_4f", num: "11.4(f)", sec: "s11", title: "Are the boiler and heating system working?", plain: "Answer from your own experience of using it.", controls: [ynk("q11_4f", "11.4f yes", "11.4f no", "11.4f not known")] });
  st.push({ id: "q11_4g", num: "11.4(g)", sec: "s11", title: "In what year was the boiler and heating last serviced?", plain: "Boilers should be serviced yearly. Check your service record or receipts.", controls: [txt("h_serv", "txt_11_4g_date", "Year (YYYY)", { ph: "2025", unknown: "11.4g not known" }), docs("q11_4g_d", "Copy of any service report", "11.4g attached", "11.4g to follow", null)] });
  st.push({
    id: "q11_4h", num: "11.4(h)", sec: "s11", title: "Is there more than one heating system?", plain: "For example, a gas boiler plus a separate woodburner with a back boiler, or different systems in an annexe. If so, your answers to 11.4(a)–(g) need to be given for each separately; send them as an attachment.",
    controls: [yn("h_multi", null, null), docs("q11_4h", "Separate answers to 11.4(a)–(g) for each system", "11.4h attached", "11.4h to follow", null, { show: is("h_multi", "yes") })]
  });
  st.push({
    id: "q11_5", num: "11.5", sec: "s11", title: "Is the property connected to mains drainage?", plain: "Foul water is waste from toilets, sinks and baths. Surface water is rainwater from roofs and drives. Some properties have a combined system. If you don’t know, say so.",
    controls: [
      { kind: "choice", key: "q11_5a", label: "(a) Mains foul water drainage", variant: "seg", options: [O_("yes", "Yes", "11.5a yes"), O_("no", "No", "11.5a no"), O_("nk", "Not known", "11.5a not known")] },
      { kind: "choice", key: "q11_5b", label: "(b) Mains surface water drainage", variant: "seg", options: [O_("yes", "Yes", "11.5b yes"), O_("no", "No", "11.5b no"), O_("nk", "Not known", "11.5b not known")] }
    ]
  });
  st.push({
    id: "q11_6", num: "11.6", sec: "s11", title: "Is sewerage provided by a septic tank, treatment plant or cesspool?", plain: "A septic tank or treatment plant treats waste on site and releases it to the ground or a watercourse. A cesspool is a sealed tank that must be emptied. If you are on mains drainage, answer No to all three.",
    controls: [
      { kind: "choice", key: "q11_6a", label: "(a) A septic tank", variant: "seg", options: [O_("yes", "Yes", "11.6a yes"), O_("no", "No", "11.6a no")] },
      { kind: "choice", key: "q11_6b", label: "(b) A sewage treatment plant", variant: "seg", options: [O_("yes", "Yes", "11.6b yes"), O_("no", "No", "11.6b no")] },
      { kind: "choice", key: "q11_6c", label: "(c) A cesspool", variant: "seg", options: [O_("yes", "Yes", "11.6c yes"), O_("no", "No", "11.6c no")] }
    ]
  });
  var anySewage = H.any(["q11_6a", "q11_6b", "q11_6c"], "yes");
  st.push({
    id: "q11_7abc", num: "11.7(a)–(c)", sec: "s11", title: "When was the private sewerage system installed and used?", plain: "Give month and year if you know them. Approximate dates are fine; write “not known” if you don’t know.", when: anySewage,
    controls: [
      txt("s_start", "txt_11_7a_date", "(a) When did the discharge begin? (MM/YYYY)", { ph: "MM/YYYY", unknown: "11.7a not known" }),
      txt("s_inst", "txt_11_7b_date", "(b) When was the system installed? (MM/YYYY)", { ph: "MM/YYYY" }),
      txt("s_repl", "txt_11_7c_date", "(c) When was it last replaced or upgraded? (MM/YYYY)", { ph: "MM/YYYY" })
    ]
  });
  st.push({
    id: "q11_7de", num: "11.7(d)–(e)", sec: "s11", title: "When was the cesspool or treatment plant last emptied or serviced?", plain: "Cesspools need emptying regularly; treatment plants need servicing.", when: function (a) { return a.q11_6c === "yes" || a.q11_6b === "yes"; },
    controls: [
      txt("s_empty", "txt_11_7d_date", "(d) Cesspool: when was it last emptied? (MM/YYYY)", { ph: "MM/YYYY", show: is("q11_6c", "yes") }),
      txt("s_plant", "11.7e date", "(e) Treatment plant: when was it last serviced? (MM/YYYY)", { ph: "MM/YYYY", show: is("q11_6b", "yes") })
    ]
  });
  st.push({ id: "q11_7f", num: "11.7(f)", sec: "s11", title: "Does the system discharge to the ground or to surface water?", plain: "“Surface water” means a ditch, stream or river. Your installation certificate or the permit will say which.", when: anySewage, controls: [{ kind: "choice", key: "q11_7f", options: [O_("ground", "Ground", "11.7f ground"), O_("sw", "Surface water", "11.7f sw")] }] });
  st.push({ id: "q11_7g", num: "11.7(g)", sec: "s11", title: "Does it have an infiltration system?", plain: "A drainage field (soakaway) that lets treated water soak into the ground.", when: function (a) { return anySewage(a) && a.q11_7f === "ground"; }, controls: [yn("q11_7g", "11.7g yes", "11.7g no")] });
  st.push({ id: "q11_7h", num: "11.7(h)", sec: "s11", title: "Is the system shared with other properties?", plain: "If so, explain how many properties use it, who looks after it and how costs are shared.", when: anySewage, controls: [yn("q11_7h", "11.7h yes", "11.7h no"), area("q11_7h_d", "txt_11_7h_details", "How many properties, how it is managed and how costs are shared", { show: is("q11_7h", "yes") })] });
  st.push({ id: "q11_7i", num: "11.7(i)", sec: "s11", title: "Is any part of the system, or the access to it, outside your boundary?", plain: "For example, a tank or drainage field in a neighbour’s field, or an access route across someone else’s land. Your solicitor needs a plan showing where it is.", when: anySewage, controls: [yn("q11_7i", "11.7i yes", "11.7i no"), docs("q11_7i_d", "Plan showing the system and how it is accessed", "11.7i attached", "11.7i to follow", null, { show: is("q11_7i", "yes") })] });
  st.push({ id: "q11_7j", num: "11.7(j)", sec: "s11", title: "Do you have any permit or documents about the sewerage system?", plain: "For example, an Environment Agency permit or registration, an installation certificate or service records.", when: anySewage, controls: [docs("q11_7j", "Permits and documents", "11.7j attached", "11.7j to follow", ["na", "Not applicable", "11.7j na"])] });

  /* ---- 12. Connection to services ---- */
  function svc(id, title, plain, yes, no, fields) {
    return {
      id: id, num: "12", sec: "s12", title: title, plain: plain,
      controls: [yn(id, yes, no)].concat(fields.map(function (f) { return txt(id + "_" + f[0], f[1], f[2], { show: is(id, "yes"), opt: true, ph: f[3] }); }))
    };
  }
  st.push(svc("sv_elec", "Is the property connected to mains electricity?", "If yes, give your supplier and where the meter is. Your MPAN (Meter Point Administration Number) is on your electricity bill.", "12 mains electricity yes", "12 mains electricity no", [["p", "txt_12_mains_electricity_provider", "Provider’s name"], ["m", "txt_12_mains_electricity_meter", "Location of meter", "e.g. under the stairs"], ["n", "txt_12_MPAN", "MPAN number"]]));
  st.push(svc("sv_gas", "Is the property connected to mains gas?", "Your MPRN (Meter Point Reference Number) is on your gas bill.", "12 mains gas yes", "12 mains gas no", [["p", "txt_12_gas_provider", "Provider’s name"], ["m", "txt_12_gas_meter", "Location of meter"], ["n", "txt_12_gas_MPRN", "MPRN number"]]));
  st.push(svc("sv_water", "Is the property connected to mains water?", "The stopcock is the tap that turns off the water supply, often under the kitchen sink or near the front door.", "11 mains water yes", "11 mains water no", [["p", "txt_12_water_provider", "Provider’s name"], ["s", "txt_12_water_stopcock", "Location of stopcock"], ["m", "txt_12_water_meter", "Location of meter (if any)"]]));
  st.push(svc("sv_sewer", "Is the property connected to mains sewerage?", "Your sewerage provider is usually the same company as your water supplier, but not always.", "12 mains sewerage yes", "12 mains sewerage no", [["p", "txt_12_sewerage_provider", "Provider’s name"]]));
  st.push(svc("sv_plant", "Is there a small sewage treatment plant?", "A small private plant that treats waste on site (not a septic tank or mains drain).", "12 small sewage treatment plant yes", "12 small sewage treatment plant no 2", [["p", "txt_12_sewage_provider", "Provider’s name"], ["m", "txt_12_sewage_plant_model", "Make / model"], ["s", "txt_12_sewage_service_provider", "Service provider’s name"]]));
  st.push(svc("sv_hp", "Are there shared ground or air source heat pumps?", "A heat pump system shared with other properties (for example in a new development). Say No if you have none or have your own private one.", "12 heat pump yes", "12 heat pump no", [["p", "txt_12_heat_pump_provider", "Provider’s name"], ["m", "txt_12_heat_pump_model", "Make / model"], ["s", "txt_12_heat_pump_service_provider", "Service provider’s name"]]));
  st.push({
    id: "sv_comms", num: "12", sec: "s12", title: "Telephone and broadband", plain: "Say whether each is connected and who provides it.",
    controls: [
      { kind: "choice", key: "sv_tel", label: "Telephone (landline)", variant: "seg", options: [O_("yes", "Yes", "12 telephone yes"), O_("no", "No", "12 telephone no")] },
      txt("sv_tel_p", "txt_12_phone_provider", "Telephone provider’s name", { show: is("sv_tel", "yes"), opt: true }),
      { kind: "choice", key: "sv_bb", label: "Broadband", variant: "seg", options: [O_("yes", "Yes", "12 broadband yes"), O_("no", "No", "12 broadband no")] },
      txt("sv_bb_p", "txt_12_broadband_provider", "Broadband provider’s name", { show: is("sv_bb", "yes"), opt: true })
    ]
  });
  st.push({ id: "sv_other", num: "12", sec: "s12", title: "Any other services?", plain: "For example, a shared private water supply, a gas tank or an oil tank supplier. Leave blank if there are none.", controls: [area("sv_other", "txt_12_other_services", "Details of any other services", { opt: true, rows: 3 })] });

  /* ---- 13. Transaction ---- */
  st.push({ id: "q13_1", num: "13.1", sec: "s13", title: "Does this sale depend on you completing the purchase of another property on the same day?", plain: "Say Yes if you are buying somewhere else and the two moves are linked (a “chain”).", controls: [yn("q13_1", "13.1 yes", "13.1 no")] });
  st.push(yd("q13_2", "13.2", "s13", "Do you have any special requirements about the moving date?", "For example, you can’t move before a certain date because of school terms, a work commitment or a holiday.", { y: "13.2 yes", n: "13.2 no", d: "txt_13_2_details" }));
  st.push({ id: "q13_3", num: "13.3", sec: "s13", title: "Do you live at the property?", plain: "Say No if it is empty, rented out, or you live elsewhere.", controls: [yn("q13_3", "13.3 yes", "13.3 no")] });
  st.push({
    id: "q13_4", num: "13.4", sec: "s13", title: "Does anyone else aged 17 or over live at the property?", plain: "This includes adult children, partners who are not on the title, lodgers and tenants. They may have rights that affect the sale.",
    controls: [
      yn("q13_4", "13.4 yes", "13.4 no"),
      area("q13_4a", "txt_13_4a_details", "Full names of occupiers (other than the sellers) aged 17 or over", { show: is("q13_4", "yes"), rows: 3 }),
      { kind: "choice", key: "q13_4b", label: "Are any of them your tenants or lodgers?", show: is("q13_4", "yes"), options: [O_("yes", "Yes", "13.4b yes"), O_("no", "No", "13.4b no")] }
    ]
  });
  st.push({ id: "q13_5", num: "13.5", sec: "s13", title: "Is the property being sold with vacant possession?", plain: "Vacant possession means the property will be completely empty on completion: no people, no rubbish and no belongings except items included in the sale.", controls: [yn("q13_5", "13.5 yes", "13.5 no")] });
  st.push({ id: "q13_6", num: "13.6", sec: "s13", title: "Have all occupiers aged 17 or over agreed to sign the sale contract and leave by completion?", plain: "Anyone living there who may have a right to stay usually has to sign the contract to confirm they will move out. They must leave before completion, and ideally before contracts are exchanged.", controls: [yn("q13_6", "13.6 yes", "13.6 no")] });
  st.push({ id: "q13_7", num: "13.7", sec: "s13", title: "Details of occupiers and their tenancy agreements", plain: "Because the property is not being sold with vacant possession, your solicitor needs details of everyone living there and a copy of any tenancy agreement.", when: is("q13_5", "no"), controls: [docs("q13_7", "Occupier details and tenancy agreements", "13.7 attached", "13.7 to follow", null)] });

  /* ---- 14. Completion ---- */
  st.push({ id: "q14_1", num: "14.1", sec: "s14", title: "Will the sale price be enough to repay all mortgages and loans secured on the property?", plain: "A mortgage must be repaid from the sale proceeds on completion, including any early repayment charge. Say “No” if the money may fall short. Say “No mortgage” if you own the property outright. Secured loans and second charges count too.", controls: [{ kind: "choice", key: "q14_1", options: [O_("yes", "Yes", "14.1 yes"), O_("no", "No", "14.1 no"), O_("nomort", "No mortgage", "14.1 no mortgage")] }] });
  var pr = [["a", "(a) All rubbish will be removed from the property (including the loft, garden, outbuildings, garages and sheds) and it will be left clean and tidy"], ["b", "(b) If light fittings are removed, they will be replaced with a ceiling rose, flex, bulb holder and bulb"], ["c", "(c) Reasonable care will be taken when removing any other fittings or contents"], ["d", "(d) Keys to all windows and doors, and details of codes for alarms and other equipment, will be left at the property or with the estate agent"]];
  st.push({ id: "q14_2", num: "14.2", sec: "s14", title: "Will you make sure that, before or on completion…", plain: "These are promises about leaving the property in good order: rubbish cleared, and contents and fittings taken away unless they are included in the sale (the TA10 records what stays). Answer Yes to each one you will do. Any repair you have agreed to carry out needs to be written into the contract.", controls: pr.map(function (r) { return { kind: "choice", key: "c_" + r[0], label: r[1], variant: "seg", options: [O_("yes", "Yes", "14.2" + r[0] + " yes"), O_("no", "No", "14.2" + r[0] + " no")] }; }) });

  /* ---- 15. Additional ---- */
  st.push({
    id: "q15_1", num: "15.1", sec: "s15", title: "Consents given under covenants or estate management rules", plain: "Some properties have restrictions in the title (called covenants) that require the landlord, developer or estate manager to consent to building work. Please give your solicitor copies of any consents for the work you mentioned in sections 5 (alterations), 8.5 (Green Deal), 10.3 (EV charging) and 11 (services). Tick everything that applies.",
    controls: [
      { kind: "multi", key: "q15_1", doc: true, options: [O_("attached", "Attached", "15.1 attached"), O_("follow", "To follow", "15.1 to follow"), O_("na", "Not applicable", "15.1 not applicable"), O_("unavail", "Not available", "15.1 not available")] },
      area("q15_1_att", "txt_15_1a_consents_attached", "Consents attached (list them)", { show: function (a) { return (a.q15_1 || []).indexOf("attached") > -1; }, rows: 2 }),
      area("q15_1_fol", "txt_15_1a_consents_follow", "Consents to follow (list them)", { show: function (a) { return (a.q15_1 || []).indexOf("follow") > -1; }, rows: 2 }),
      area("q15_1_nav", "15.1b details", "Consents that are not available (list them)", { show: function (a) { return (a.q15_1 || []).indexOf("unavail") > -1; }, rows: 2 })
    ]
  });
  st.push({ id: "q15_2", num: "15.2", sec: "s15", title: "Anything else you would like to add?", plain: "Use this box for any further information about any of your answers, or anything you think the buyer ought to know. Leave it blank if there is nothing to add.", controls: [area("q15_2", "15.2 details", "Additional information", { opt: true, rows: 5 }), docs("q15_2d", "Additional documents", "15.2 attached", "15.2 to follow", ["na", "Not applicable", "15.2 not applicable"], { opt: true })] });

  FORMS.TA6 = {
    id: "TA6", code: "TA6", title: "Property Information Form", edition: "6th edition (2025)", file: "assets/forms/TA6.pdf",
    pdfName: "TA6_Property_Information_Form",
    blurb: "Tells the buyer about the property: boundaries, disputes, alterations, services and more. Every seller completes this one.",
    who: "Needed for every sale", time: "30–45 min",
    guide: { label: "TA6 (6th edition) explanatory notes for sellers and buyers", url: "https://www.lawsociety.org.uk/topics/property/ta6-6th-edition-explanatory-notes" },
    overflow: { field: "15.2 details", label: "15.2" },
    sections: S, steps: st
  };
})(window);
