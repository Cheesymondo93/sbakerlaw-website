/* =========================================================
   Built-in letters for the Standard Letter Writer. The wording
   is this site's own. Words in {braces} are filled from each row.
   A blank line starts a new paragraph; a line starting "- " is
   a point in a list. Exposes window.SBL_LETTERS.
   ========================================================= */
(function () {
  "use strict";
  window.SBL_LETTERS = [
    {
      id: "instructions",
      title: "Acknowledging new instructions",
      to: "client",
      heading: "{Property one line}",
      body: [
        "Thank you for instructing us to act for you in connection with the above property. We are pleased to confirm that we will be acting for you.",
        "We enclose our client care letter and terms of business. They explain who will deal with your matter, how we will keep you informed and our estimate of the costs. Please read them carefully, then sign and return one copy of the terms to us.",
        "Before we can start work we must confirm your identity. Please send us the documents listed in the enclosed note, or complete the online identity check when you receive the link from us.",
        "If you have any questions, please contact us, quoting the reference above."
      ].join("\n\n")
    },
    {
      id: "identity",
      title: "Requesting proof of identity",
      to: "client",
      heading: "{Property one line}",
      body: [
        "Under the Money Laundering, Terrorist Financing and Transfer of Funds (Information on the Payer) Regulations 2017 we must confirm the identity and address of everyone we act for.",
        "Please let us have one document from each list below for each of you:",
        "- Photographic identity: a current passport or photocard driving licence.\n- Proof of address: a utility bill, council tax bill or bank statement dated within the last three months.",
        "Please do not send an original passport by post. You are welcome to bring the documents to our office, where we will copy them and hand them straight back.",
        "We cannot go further with your matter until this has been done. Thank you for your help."
      ].join("\n\n")
    },
    {
      id: "forms",
      title: "Sending the property forms to a seller",
      to: "client",
      heading: "{Property one line}",
      body: [
        "We enclose the Property Information Form (TA6) and the Fittings and Contents Form (TA10) for you to complete.",
        "Please answer every question as fully and accurately as you can. The buyer will rely on your answers, and an answer that turns out to be wrong could lead to a claim against you after completion. If you do not know the answer to a question, please say so rather than guess.",
        "Please also send us copies of any documents the forms ask for, such as guarantees, planning permissions, building regulations completion certificates and FENSA certificates for replacement windows.",
        "When you have completed and signed the forms, please return them to us with the documents. If anything in the forms is unclear, please telephone us and we will be happy to help."
      ].join("\n\n")
    },
    {
      id: "contract-pack",
      title: "Asking the seller\u2019s solicitors for the contract pack",
      to: "firm",
      heading: "{Property one line}",
      body: [
        "We have been instructed to act for {Our client} in the purchase of the above property, and understand that you act for the seller. Please confirm that this is correct.",
        "We should be grateful if you would send us the draft contract and supporting documents at your earliest convenience, together with the completed property forms and an up-to-date official copy of the register.",
        "Please let us know whether your client has a related purchase, and of any timescale they have in mind.",
        "We look forward to hearing from you."
      ].join("\n\n")
    },
    {
      id: "completion",
      title: "Confirming completion",
      to: "client",
      heading: "{Property one line}",
      body: [
        "We are pleased to confirm that your matter completed today.",
        "We will now deal with the remaining steps, including any registration at HM Land Registry, and will write to you again once everything has been finalised.",
        "Thank you for instructing us. It has been a pleasure to act for you."
      ].join("\n\n")
    },
    {
      id: "blank",
      title: "Blank letter",
      to: "client",
      heading: "{Property one line}",
      body: "Type the letter here. Words in braces, such as {Name}, are filled in from each row."
    }
  ];
})();
