/* ==========================================================================
   ClearForm — Local In-Browser Sample PDF Generator (Zero Network Needed)
   Builds two realistic sample PDFs on demand so users can test both:
     1. Flat blank-line forms (like typical clinic/intake Word-to-PDF packets)
     2. Interactive AcroForm fillable PDFs (text, checkboxes, dropdown, radio)
   ========================================================================== */

window.ClearFormDemos = (function () {
  'use strict';

  /**
   * Generates a 3-page flat blank-line clinic intake packet (no AcroForms)
   */
  async function createSampleFlatPdf() {
    const { PDFDocument, StandardFonts, rgb } = window.PDFLib;
    const pdfDoc = await PDFDocument.create();
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const black = rgb(0, 0, 0);

    // --- Page 1: Welcome Letter ---
    const p1 = pdfDoc.addPage([612, 792]);
    const drawCenter = (page, text, y, size, f = bold) => {
      const w = f.widthOfTextAtSize(text, size);
      page.drawText(text, { x: (612 - w) / 2, y, size, font: f, color: black });
    };

    drawCenter(p1, 'ClearView Wellness Clinic', 730, 14, bold);
    drawCenter(p1, '1420 Oak Ridge Rd. Suite 200 Ann Arbor, MI 48104', 712, 11, font);

    p1.drawText('Your provider: Dr. Jordan Ellis, LMSW', { x: 72, y: 660, size: 11, font, color: black });
    p1.drawText('Work Cell: 734-555-0192', { x: 72, y: 644, size: 11, font, color: black });
    p1.drawText('Email: intake@clearviewdemo.org', { x: 72, y: 628, size: 11, font, color: black });

    p1.drawText('Welcome! Thank you for scheduling your intake appointment with our practice.', { x: 72, y: 584, size: 11, font, color: black });
    p1.drawText('Sessions are 50 minutes in length and there is a late cancellation or no-show', { x: 72, y: 550, size: 11, font, color: black });
    p1.drawText('fee of $50 for appointments not cancelled at least 24 hours ahead of time.', { x: 72, y: 534, size: 11, font, color: black });

    p1.drawText('If you have billing questions, contact Sam in billing at 517-555-0148 or pay', { x: 72, y: 496, size: 11, font, color: black });
    p1.drawText('online anytime at pay.clearviewdemo.org. In an emergency, please call 911.', { x: 72, y: 480, size: 11, font, color: black });

    // --- Page 2: Flat Client Information Form ---
    const p2 = pdfDoc.addPage([612, 792]);
    drawCenter(p2, 'ClearView Wellness Clinic', 742, 13, bold);
    drawCenter(p2, 'Client Information Sheet', 722, 12, bold);

    const linesP2 = [
      { y: 688, text: 'First:______________________ Middle:______________ Last:_______________________' },
      { y: 660, text: 'Address:_________________________________ City:_____________ State:_____ Zip:________' },
      { y: 632, text: 'Phone Number:_______________________ Email:___________________________________' },
      { y: 604, text: 'Birth Date:____/____/________ Gender:_____________ Marital Status:________________' }
    ];
    linesP2.forEach(l => p2.drawText(l.text, { x: 64, y: l.y, size: 10.5, font, color: black }));

    drawCenter(p2, 'Primary Insurance Information', 566, 11.5, bold);
    p2.drawText('Name of Insurance Company:___________________________________________________', { x: 64, y: 540, size: 10.5, font, color: black });
    p2.drawText('ID Number:____________________________ Group Number:__________________________', { x: 64, y: 514, size: 10.5, font, color: black });

    // Real-world checkboxes ([ ] text style + drawn vector square checkboxes + drawn input box!)
    p2.drawText('Reminders: [ ] Text Reminders   [ ] Email Reminders', { x: 64, y: 484, size: 10.5, font, color: black });
    p2.drawText('May we leave a voicemail?', { x: 64, y: 458, size: 10.5, font, color: black });
    p2.drawRectangle({ x: 205, y: 456, width: 12, height: 12, borderColor: black, borderWidth: 1 });
    p2.drawText('Yes', { x: 222, y: 458, size: 10.5, font, color: black });
    p2.drawRectangle({ x: 260, y: 456, width: 12, height: 12, borderColor: black, borderWidth: 1 });
    p2.drawText('No', { x: 277, y: 458, size: 10.5, font, color: black });

    p2.drawText('Emergency Contact:', { x: 64, y: 428, size: 10.5, font, color: black });
    p2.drawRectangle({ x: 170, y: 422, width: 320, height: 18, borderColor: black, borderWidth: 1 });

    drawCenter(p2, 'Payment Authorization (Optional)', 390, 11.5, bold);
    p2.drawText('Credit__________ Debit__________ Health Savings__________', { x: 105, y: 364, size: 10.5, font, color: black });
    p2.drawText('Client Name:___________________________ Zip Code:____________', { x: 105, y: 338, size: 10.5, font, color: black });
    p2.drawText('Card Number:________________________________________', { x: 105, y: 312, size: 10.5, font, color: black });
    p2.drawText('Expiration Date:____________ Security Code:____________', { x: 105, y: 286, size: 10.5, font, color: black });

    p2.drawText('I authorize the release of medical information necessary to process claims.', { x: 64, y: 244, size: 10.5, font, color: black });
    p2.drawText('Signed:_________________________________________ Date:____/____/________', { x: 64, y: 214, size: 10.5, font, color: black });
    p2.drawText('Therapists Signature:__________________________________ Date:____/____/________', { x: 64, y: 184, size: 10.5, font, color: black });
    p2.drawText('Diagnosis Code: 1.______.____ 2.______.____', { x: 64, y: 154, size: 10.5, font, color: black });

    // --- Page 3: Privacy Notice & Vector Signature Lines ---
    const p3 = pdfDoc.addPage([612, 792]);
    drawCenter(p3, 'NOTICE OF PRIVACY PRACTICES', 734, 13, bold);
    p3.drawText('Your Protected Health Information (PHI) is kept private in accordance with state', { x: 72, y: 690, size: 11, font, color: black });
    p3.drawText('and federal law. We never sell your personal information to any third party.', { x: 72, y: 674, size: 11, font, color: black });

    p3.drawText('PLEASE SIGN BELOW TO ACKNOWLEDGE THAT YOU HAVE READ THIS NOTICE', { x: 72, y: 616, size: 10.5, font: bold, color: black });

    // Draw vector horizontal lines with labels placed BELOW them (just like real-world forms!)
    p3.drawLine({ start: { x: 72, y: 545 }, end: { x: 270, y: 545 }, thickness: 1, color: black });
    p3.drawLine({ start: { x: 350, y: 545 }, end: { x: 475, y: 545 }, thickness: 1, color: black });
    p3.drawText('(Signature)', { x: 72, y: 528, size: 11, font, color: black });
    p3.drawText('(Date)', { x: 350, y: 528, size: 11, font, color: black });

    const bytes = await pdfDoc.save();
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  }

  /**
   * Generates an Interactive Fillable AcroForm PDF with text, checkboxes, radio & dropdown
   */
  async function createSampleAcroFormPdf() {
    const { PDFDocument, StandardFonts, rgb } = window.PDFLib;
    const pdfDoc = await PDFDocument.create();
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const black = rgb(0, 0, 0);

    const page = pdfDoc.addPage([612, 792]);
    const form = pdfDoc.getForm();

    page.drawText('Community Accessibility Grant Application', { x: 72, y: 734, size: 16, font: bold, color: black });
    page.drawText('Please complete the fillable fields below. Applications are due within 10 days.', { x: 72, y: 710, size: 11, font, color: black });
    page.drawText('Questions? Call 800-555-0199 or email grants@accessibledemo.org.', { x: 72, y: 694, size: 11, font, color: black });

    const addLabeledText = (name, label, y, xField = 210, w = 320) => {
      page.drawText(label, { x: 72, y: y + 6, size: 11, font: bold, color: black });
      const tf = form.createTextField(name);
      tf.addToPage(page, { x: xField, y, width: w, height: 22 });
    };

    addLabeledText('FirstName', 'First Name:', 640);
    addLabeledText('LastName', 'Last Name:', 604);
    addLabeledText('EmailAddress', 'Email Address:', 568);
    addLabeledText('PhoneNumber', 'Phone Number:', 532);
    addLabeledText('BirthDate', 'Birth Date:', 496, 210, 160);

    // Dropdown
    page.drawText('Preferred Contact:', { x: 72, y: 458, size: 11, font: bold, color: black });
    const dd = form.createDropdown('PreferredContactMethod');
    dd.addOptions(['Email', 'Phone Call', 'Text Message', 'Large Print Mail']);
    dd.addToPage(page, { x: 210, y: 452, width: 220, height: 22 });

    // Checkbox
    page.drawText('Request Large Print Confirmation:', { x: 72, y: 414, size: 11, font: bold, color: black });
    const cb = form.createCheckBox('RequestLargePrintCopy');
    cb.addToPage(page, { x: 280, y: 410, width: 18, height: 18 });

    // Signature + Date
    addLabeledText('ApplicantSignature', 'Applicant Signature:', 348);
    addLabeledText('SignatureDate', 'Date:', 312, 210, 160);

    const bytes = await pdfDoc.save();
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  }

  return {
    createSampleFlatPdf,
    createSampleAcroFormPdf
  };
})();
