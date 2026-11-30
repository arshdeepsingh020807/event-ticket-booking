import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import type { Booking } from '@houseful/shared';

/** The QR carries only the random ticket code: no names, emails or prices. */
export const qrPayload = (booking: Pick<Booking, 'ticketCode'>) => `HOUSEFUL:${booking.ticketCode}`;

export const qrSvg = (booking: Pick<Booking, 'ticketCode'>) =>
  QRCode.toString(qrPayload(booking), {
    type: 'svg',
    errorCorrectionLevel: 'M',
    margin: 1,
    color: { dark: '#17140F', light: '#FFFFFF' },
  });

// PDFKit's built-in fonts have no rupee glyph, so tickets spell the currency out.
const inr = (paise: number) =>
  `INR ${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: paise % 100 ? 2 : 0 })}`;
const ist = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

export async function ticketPdf(booking: Booking): Promise<Buffer> {
  const qr = await QRCode.toBuffer(qrPayload(booking), { errorCorrectionLevel: 'M', margin: 1, width: 360 });
  const doc = new PDFDocument({
    size: 'A5',
    layout: 'landscape',
    margin: 32,
    info: { Title: `Houseful ticket ${booking.reference}` },
  });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const ink = '#17140F';
  const accent = '#C8341B';
  const muted = '#5E574C';
  const { width, height } = doc.page;
  const stubX = width - 200;

  doc.rect(0, 0, width, height).fill('#FAF7F2');
  doc.rect(0, 0, width, 6).fill(accent);
  doc.fillColor(accent).font('Helvetica-Bold').fontSize(11).text('HOUSEFUL', 32, 28, { characterSpacing: 2 });
  doc
    .fillColor(ink)
    .font('Helvetica-Bold')
    .fontSize(22)
    .text(booking.event.title, 32, 50, { width: stubX - 64 });
  doc
    .font('Helvetica')
    .fontSize(11)
    .fillColor(muted)
    .text(`${ist(booking.event.startsAt)} IST`, { width: stubX - 64 });
  doc.text(`${booking.event.venue}, ${booking.event.city}`, { width: stubX - 64 });

  doc.moveDown(1.2).fillColor(ink).font('Helvetica-Bold').fontSize(10).text('SEATS', { characterSpacing: 1 });
  doc.font('Courier-Bold').fontSize(12);
  for (const s of booking.seats) doc.text(`${s.section}  Row ${s.row}  Seat ${s.number}   ${s.tier}`);

  doc
    .moveDown(1)
    .font('Helvetica')
    .fontSize(10)
    .fillColor(muted)
    .text(`Total paid ${inr(booking.price.total)} - demo payment, no money was charged`);
  if (booking.status === 'CANCELLED') {
    doc
      .moveDown(0.5)
      .fillColor(accent)
      .font('Helvetica-Bold')
      .fontSize(14)
      .text('CANCELLED - NOT VALID FOR ENTRY');
  }

  // Perforation between the ticket body and the stub.
  doc
    .save()
    .moveTo(stubX, 24)
    .lineTo(stubX, height - 24)
    .dash(3, { space: 4 })
    .strokeColor('#BDB4A6')
    .stroke()
    .restore();
  doc.image(qr, stubX + 24, 48, { width: 152 });
  doc
    .fillColor(muted)
    .font('Helvetica')
    .fontSize(8)
    .text('BOOKING REFERENCE', stubX + 24, 212, { width: 152, align: 'center' });
  doc
    .fillColor(ink)
    .font('Courier-Bold')
    .fontSize(16)
    .text(booking.reference, stubX + 24, 224, { width: 152, align: 'center' });
  doc
    .fillColor(muted)
    .font('Helvetica')
    .fontSize(8)
    .text('Show this QR code at the gate', stubX + 24, 250, { width: 152, align: 'center' });

  doc.end();
  return done;
}
