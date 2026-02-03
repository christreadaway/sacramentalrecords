import PDFDocument from 'pdfkit';
import db from '../db/index.js';

// Generate a sacramental certificate
export function generateCertificate(
  type: 'baptism' | 'first_communion' | 'confirmation' | 'marriage',
  personId: string,
  eventId?: string
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    try {
      const person = db.prepare('SELECT * FROM persons WHERE id = ?').get(personId) as any;
      if (!person) {
        throw new Error('Person not found');
      }

      const parish = db.prepare('SELECT * FROM parishes WHERE is_on_platform = 1 LIMIT 1').get() as any;

      let event: any;
      if (eventId) {
        event = db.prepare('SELECT * FROM sacramental_events WHERE id = ?').get(eventId);
      } else {
        event = db.prepare(`
          SELECT * FROM sacramental_events
          WHERE person_id = ? AND sacrament_type = ?
          ORDER BY date DESC LIMIT 1
        `).get(personId, type);
      }

      if (!event) {
        throw new Error('Sacramental event not found');
      }

      const details = event.details ? JSON.parse(event.details) : {};

      const doc = new PDFDocument({
        size: 'LETTER',
        margins: { top: 72, bottom: 72, left: 72, right: 72 },
      });

      const chunks: Buffer[] = [];
      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));

      // Header
      doc.fontSize(12).text(parish?.name || 'Catholic Parish', { align: 'center' });
      doc.fontSize(10).text(parish?.diocese || 'Diocese', { align: 'center' });
      doc.text(`${parish?.address || ''}, ${parish?.city || ''}, ${parish?.state || ''} ${parish?.zip_code || ''}`, { align: 'center' });
      doc.moveDown(2);

      // Certificate title
      const titles: Record<string, string> = {
        baptism: 'CERTIFICATE OF BAPTISM',
        first_communion: 'CERTIFICATE OF FIRST HOLY COMMUNION',
        confirmation: 'CERTIFICATE OF CONFIRMATION',
        marriage: 'CERTIFICATE OF MARRIAGE',
      };

      doc.fontSize(18).font('Helvetica-Bold').text(titles[type], { align: 'center' });
      doc.moveDown(2);

      // Certificate content
      doc.fontSize(12).font('Helvetica');

      const fullName = `${person.first_name} ${person.middle_name || ''} ${person.last_name}`.replace(/\s+/g, ' ');

      switch (type) {
        case 'baptism':
          doc.text('This is to certify that');
          doc.moveDown(0.5);
          doc.font('Helvetica-Bold').fontSize(14).text(fullName, { align: 'center' });
          doc.moveDown(0.5);
          doc.font('Helvetica').fontSize(12);
          doc.text(`Child of ${person.father_name} and ${person.mother_maiden_name}`);
          doc.text(`Born on ${formatDate(person.date_of_birth)} in ${person.place_of_birth}`);
          doc.moveDown();
          doc.text(`Was baptized on ${formatDate(event.date)}`);
          doc.text(`At ${event.church}${event.church_city ? ', ' + event.church_city : ''}`);
          doc.text(`By ${event.minister}`);
          if (person.baptism_sponsors) {
            doc.text(`Sponsors: ${person.baptism_sponsors}`);
          }
          break;

        case 'first_communion':
          doc.text('This is to certify that');
          doc.moveDown(0.5);
          doc.font('Helvetica-Bold').fontSize(14).text(fullName, { align: 'center' });
          doc.moveDown(0.5);
          doc.font('Helvetica').fontSize(12);
          doc.text(`Born on ${formatDate(person.date_of_birth)}`);
          if (person.baptism_date) {
            doc.text(`Baptized on ${formatDate(person.baptism_date)} at ${person.baptism_church || 'unknown'}`);
          }
          doc.moveDown();
          doc.text(`Received First Holy Communion on ${formatDate(event.date)}`);
          doc.text(`At ${event.church}${event.church_city ? ', ' + event.church_city : ''}`);
          doc.text(`By ${event.minister}`);
          break;

        case 'confirmation':
          doc.text('This is to certify that');
          doc.moveDown(0.5);
          const confirmationName = person.confirmation_name || details.confirmationName;
          const displayName = confirmationName
            ? `${person.first_name} ${confirmationName} ${person.last_name}`
            : fullName;
          doc.font('Helvetica-Bold').fontSize(14).text(displayName, { align: 'center' });
          doc.moveDown(0.5);
          doc.font('Helvetica').fontSize(12);
          doc.text(`Born on ${formatDate(person.date_of_birth)}`);
          if (person.baptism_date) {
            doc.text(`Baptized on ${formatDate(person.baptism_date)} at ${person.baptism_church || 'unknown'}`);
          }
          doc.moveDown();
          doc.text(`Was confirmed on ${formatDate(event.date)}`);
          doc.text(`At ${event.church}${event.church_city ? ', ' + event.church_city : ''}`);
          doc.text(`By ${details.bishopName || event.minister}`);
          if (details.sponsor) {
            doc.text(`Sponsor: ${details.sponsor}`);
          }
          break;

        case 'marriage':
          doc.text('This is to certify that');
          doc.moveDown(0.5);
          doc.font('Helvetica-Bold').fontSize(14).text(fullName, { align: 'center' });
          doc.text('and', { align: 'center' });
          doc.text(details.spouseName || 'Spouse', { align: 'center' });
          doc.moveDown(0.5);
          doc.font('Helvetica').fontSize(12);
          doc.text(`Were united in Holy Matrimony on ${formatDate(event.date)}`);
          doc.text(`At ${event.church}${event.church_city ? ', ' + event.church_city : ''}`);
          doc.text(`By ${event.minister}`);
          if (details.witnesses) {
            doc.text(`Witnesses: ${details.witnesses}`);
          }
          if (details.marriageType === 'convalidation') {
            doc.text('(Convalidation of Civil Marriage)');
          }
          break;
      }

      // Entry number
      doc.moveDown(2);
      doc.fontSize(10).text(`Register Entry: ${event.entry_number}`, { align: 'left' });

      // Signature lines
      doc.moveDown(3);
      doc.text('_'.repeat(40), 200, doc.y);
      doc.text('Pastor/Administrator', 200, doc.y + 5);

      doc.moveDown(2);
      doc.text(`Date Issued: ${new Date().toLocaleDateString()}`, { align: 'left' });

      // Seal placeholder
      doc.moveDown();
      doc.fontSize(8).text('(Parish Seal)', { align: 'center' });

      doc.end();
    } catch (error) {
      reject(error);
    }
  });
}

// Generate cross-parish notification letter
export function generateNotificationLetter(notificationId: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    try {
      const notification = db.prepare(`
        SELECT n.*,
          p.first_name, p.last_name, p.date_of_birth,
          p.baptism_date, p.baptism_church, p.baptism_church_city,
          p.father_name, p.mother_maiden_name,
          sp.name as sending_parish_name, sp.address as sending_parish_address,
          sp.city as sending_parish_city, sp.state as sending_parish_state,
          sp.zip_code as sending_parish_zip, sp.phone as sending_parish_phone
        FROM notifications n
        JOIN persons p ON n.person_id = p.id
        LEFT JOIN parishes sp ON n.sending_parish_id = sp.id
        WHERE n.id = ?
      `).get(notificationId) as any;

      if (!notification) {
        throw new Error('Notification not found');
      }

      const eventDetails = JSON.parse(notification.event_details);

      const doc = new PDFDocument({
        size: 'LETTER',
        margins: { top: 72, bottom: 72, left: 72, right: 72 },
      });

      const chunks: Buffer[] = [];
      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));

      // Sending parish header
      doc.fontSize(12).font('Helvetica-Bold').text(notification.sending_parish_name || 'Catholic Parish', { align: 'center' });
      doc.fontSize(10).font('Helvetica').text(
        `${notification.sending_parish_address || ''}, ${notification.sending_parish_city || ''}, ${notification.sending_parish_state || ''} ${notification.sending_parish_zip || ''}`,
        { align: 'center' }
      );
      if (notification.sending_parish_phone) {
        doc.text(`Phone: ${notification.sending_parish_phone}`, { align: 'center' });
      }

      doc.moveDown(2);

      // Date
      doc.text(new Date().toLocaleDateString(), { align: 'right' });
      doc.moveDown();

      // Recipient
      doc.text('To: The Pastor/Administrator');
      doc.text(notification.receiving_parish_name || 'Receiving Parish');
      doc.moveDown(2);

      // Subject
      doc.font('Helvetica-Bold').text('RE: SACRAMENTAL NOTIFICATION', { underline: true });
      doc.moveDown();

      // Body
      doc.font('Helvetica');
      doc.text('Dear Father,');
      doc.moveDown();

      const sacramentNames: Record<string, string> = {
        baptism: 'Baptism',
        first_communion: 'First Holy Communion',
        confirmation: 'Confirmation',
        marriage: 'Marriage',
        death: 'Death',
        profession_of_faith: 'Profession of Faith',
      };

      doc.text(
        `This is to notify you that the following person, who was baptized at your parish, has received the Sacrament of ${sacramentNames[notification.sacrament_type] || notification.sacrament_type} at our parish:`
      );
      doc.moveDown();

      // Person details
      doc.font('Helvetica-Bold').text('PERSON INFORMATION:');
      doc.font('Helvetica');
      doc.text(`Name: ${notification.first_name} ${notification.last_name}`);
      doc.text(`Date of Birth: ${formatDate(notification.date_of_birth)}`);
      doc.text(`Father: ${notification.father_name}`);
      doc.text(`Mother (maiden name): ${notification.mother_maiden_name}`);
      doc.moveDown();

      // Baptism reference
      doc.font('Helvetica-Bold').text('BAPTISM INFORMATION:');
      doc.font('Helvetica');
      doc.text(`Date of Baptism: ${formatDate(notification.baptism_date)}`);
      doc.text(`Church of Baptism: ${notification.baptism_church}${notification.baptism_church_city ? ', ' + notification.baptism_church_city : ''}`);
      doc.moveDown();

      // Sacrament details
      doc.font('Helvetica-Bold').text('SACRAMENT RECEIVED:');
      doc.font('Helvetica');
      doc.text(`Sacrament: ${sacramentNames[notification.sacrament_type] || notification.sacrament_type}`);
      doc.text(`Date: ${formatDate(notification.event_date)}`);
      doc.text(`Church: ${eventDetails.church || notification.sending_parish_name}`);
      doc.text(`Minister: ${eventDetails.minister || 'Not recorded'}`);
      doc.text(`Entry Number: ${eventDetails.entryNumber || 'N/A'}`);
      doc.moveDown();

      // Request
      doc.text(
        'Please record this sacrament in the margin of the baptismal register entry for this person, in accordance with Canon Law.'
      );
      doc.moveDown(2);

      // Closing
      doc.text('In Christ,');
      doc.moveDown(3);
      doc.text('_'.repeat(40));
      doc.text('Pastor/Administrator');
      doc.text(notification.sending_parish_name || '');

      doc.end();
    } catch (error) {
      reject(error);
    }
  });
}

// Generate register page for printing
export function generateRegisterPage(
  registerType: string,
  year: number,
  startEntry?: number,
  endEntry?: number
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    try {
      const parish = db.prepare('SELECT * FROM parishes WHERE is_on_platform = 1 LIMIT 1').get() as any;

      let query = `
        SELECT se.*, p.*,
          p.id as person_id,
          se.id as event_id
        FROM sacramental_events se
        JOIN persons p ON se.person_id = p.id
        WHERE se.sacrament_type = ?
        AND strftime('%Y', se.date) = ?
      `;
      const params: any[] = [registerType, String(year)];

      if (startEntry !== undefined && endEntry !== undefined) {
        query += ` AND CAST(SUBSTR(se.entry_number, -3) AS INTEGER) BETWEEN ? AND ?`;
        params.push(startEntry, endEntry);
      }

      query += ` ORDER BY se.entry_number ASC`;

      const entries = db.prepare(query).all(...params) as any[];

      const doc = new PDFDocument({
        size: 'LETTER',
        layout: 'landscape',
        margins: { top: 36, bottom: 36, left: 36, right: 36 },
      });

      const chunks: Buffer[] = [];
      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));

      // Header
      const registerNames: Record<string, string> = {
        baptism: 'BAPTISMAL REGISTER',
        first_communion: 'FIRST COMMUNION REGISTER',
        confirmation: 'CONFIRMATION REGISTER',
        marriage: 'MARRIAGE REGISTER',
        death: 'DEATH REGISTER',
      };

      doc.fontSize(14).font('Helvetica-Bold').text(parish?.name || 'Catholic Parish', { align: 'center' });
      doc.fontSize(12).text(registerNames[registerType] || 'REGISTER', { align: 'center' });
      doc.fontSize(10).font('Helvetica').text(`Year: ${year}`, { align: 'center' });
      doc.moveDown();

      // Table headers based on register type
      const headers = getRegisterHeaders(registerType);
      const colWidths = getColumnWidths(registerType);
      const startX = 36;
      let currentY = doc.y;

      // Draw header row
      doc.font('Helvetica-Bold').fontSize(8);
      let x = startX;
      headers.forEach((header, i) => {
        doc.text(header, x, currentY, { width: colWidths[i], align: 'left' });
        x += colWidths[i];
      });

      currentY += 20;
      doc.moveTo(startX, currentY).lineTo(756, currentY).stroke();
      currentY += 5;

      // Draw data rows
      doc.font('Helvetica').fontSize(7);

      for (const entry of entries) {
        if (currentY > 550) {
          doc.addPage();
          currentY = 36;

          // Repeat header on new page
          doc.font('Helvetica-Bold').fontSize(8);
          x = startX;
          headers.forEach((header, i) => {
            doc.text(header, x, currentY, { width: colWidths[i], align: 'left' });
            x += colWidths[i];
          });
          currentY += 20;
          doc.moveTo(startX, currentY).lineTo(756, currentY).stroke();
          currentY += 5;
          doc.font('Helvetica').fontSize(7);
        }

        const rowData = getRowData(entry, registerType);
        x = startX;
        rowData.forEach((cell, i) => {
          doc.text(cell || '', x, currentY, { width: colWidths[i], align: 'left' });
          x += colWidths[i];
        });

        currentY += 25;
        doc.moveTo(startX, currentY - 5).lineTo(756, currentY - 5).stroke();
      }

      doc.end();
    } catch (error) {
      reject(error);
    }
  });
}

function formatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return 'N/A';
  const date = new Date(dateStr);
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

function getRegisterHeaders(type: string): string[] {
  switch (type) {
    case 'baptism':
      return ['Entry #', 'Name', 'Date of Birth', 'Place of Birth', 'Father', 'Mother', 'Date of Baptism', 'Minister', 'Sponsors', 'Remarks'];
    case 'first_communion':
      return ['Entry #', 'Name', 'DOB', 'Age', 'Baptism Date', 'Baptism Church', 'FC Date', 'Residence', 'Minister'];
    case 'confirmation':
      return ['Entry #', 'Name', 'Conf. Name', 'DOB', 'Age', 'Baptism Date', 'Baptism Church', 'Conf. Date', 'Minister', 'Sponsor'];
    case 'marriage':
      return ['Entry #', 'Party 1', 'Party 2', 'Marriage Date', 'Minister', 'Witnesses', 'Remarks'];
    case 'death':
      return ['Entry #', 'Name', 'DOB', 'Death Date', 'Burial Date', 'Burial Place', 'Remarks'];
    default:
      return ['Entry #', 'Name', 'Date', 'Details'];
  }
}

function getColumnWidths(type: string): number[] {
  switch (type) {
    case 'baptism':
      return [50, 80, 60, 70, 70, 70, 60, 70, 80, 100];
    case 'first_communion':
      return [50, 90, 60, 30, 60, 90, 60, 100, 80];
    case 'confirmation':
      return [50, 80, 60, 60, 30, 60, 80, 60, 70, 80];
    case 'marriage':
      return [50, 100, 100, 70, 80, 150, 150];
    case 'death':
      return [50, 100, 70, 70, 70, 150, 150];
    default:
      return [60, 150, 80, 400];
  }
}

function getRowData(entry: any, type: string): string[] {
  const details = entry.details ? JSON.parse(entry.details) : {};

  const formatShortDate = (d: string | null) => d ? new Date(d).toLocaleDateString() : '';

  switch (type) {
    case 'baptism':
      return [
        entry.entry_number,
        `${entry.last_name}, ${entry.first_name}`,
        formatShortDate(entry.date_of_birth),
        entry.place_of_birth || '',
        entry.father_name || '',
        entry.mother_maiden_name || '',
        formatShortDate(entry.date),
        entry.minister,
        entry.baptism_sponsors || details.sponsors || '',
        entry.remarks || '',
      ];
    case 'first_communion':
      return [
        entry.entry_number,
        `${entry.last_name}, ${entry.first_name}`,
        formatShortDate(entry.date_of_birth),
        details.age?.toString() || '',
        formatShortDate(entry.baptism_date),
        entry.baptism_church || '',
        formatShortDate(entry.date),
        details.residence || entry.current_address || '',
        entry.minister,
      ];
    case 'confirmation':
      return [
        entry.entry_number,
        `${entry.last_name}, ${entry.first_name}`,
        entry.confirmation_name || details.confirmationName || '',
        formatShortDate(entry.date_of_birth),
        details.age?.toString() || '',
        formatShortDate(entry.baptism_date),
        entry.baptism_church || '',
        formatShortDate(entry.date),
        entry.minister,
        details.sponsor || '',
      ];
    case 'marriage':
      return [
        entry.entry_number,
        `${entry.last_name}, ${entry.first_name}`,
        details.spouseName || '',
        formatShortDate(entry.date),
        entry.minister,
        details.witnesses || '',
        entry.remarks || '',
      ];
    case 'death':
      return [
        entry.entry_number,
        `${entry.last_name}, ${entry.first_name}`,
        formatShortDate(entry.date_of_birth),
        formatShortDate(details.deathDate || entry.date),
        formatShortDate(details.burialDate),
        details.burialPlace || '',
        entry.remarks || '',
      ];
    default:
      return [entry.entry_number, `${entry.last_name}, ${entry.first_name}`, formatShortDate(entry.date), ''];
  }
}
