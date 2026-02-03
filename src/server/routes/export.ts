import { Router, Request, Response } from 'express';
import { generateCertificate, generateNotificationLetter, generateRegisterPage } from '../services/pdf.js';

const router = Router();

// Generate sacramental certificate
router.get('/certificate/:type/:personId', async (req: Request, res: Response) => {
  try {
    const { type, personId } = req.params;
    const { eventId } = req.query;

    const validTypes = ['baptism', 'first_communion', 'confirmation', 'marriage'];
    if (!validTypes.includes(type)) {
      return res.status(400).json({ error: 'Invalid certificate type' });
    }

    const pdfBuffer = await generateCertificate(
      type as any,
      personId,
      eventId as string | undefined
    );

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${type}_certificate_${personId}.pdf"`);
    res.send(pdfBuffer);
  } catch (error: any) {
    console.error('Error generating certificate:', error);
    res.status(500).json({ error: error.message || 'Failed to generate certificate' });
  }
});

// Generate notification letter
router.get('/notification-letter/:notificationId', async (req: Request, res: Response) => {
  try {
    const { notificationId } = req.params;

    const pdfBuffer = await generateNotificationLetter(notificationId);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="notification_${notificationId}.pdf"`);
    res.send(pdfBuffer);
  } catch (error: any) {
    console.error('Error generating notification letter:', error);
    res.status(500).json({ error: error.message || 'Failed to generate notification letter' });
  }
});

// Generate register page
router.get('/register/:type/:year', async (req: Request, res: Response) => {
  try {
    const { type, year } = req.params;
    const { startEntry, endEntry } = req.query;

    const validTypes = ['baptism', 'first_communion', 'confirmation', 'marriage', 'death'];
    if (!validTypes.includes(type)) {
      return res.status(400).json({ error: 'Invalid register type' });
    }

    const pdfBuffer = await generateRegisterPage(
      type,
      parseInt(year),
      startEntry ? parseInt(startEntry as string) : undefined,
      endEntry ? parseInt(endEntry as string) : undefined
    );

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${type}_register_${year}.pdf"`);
    res.send(pdfBuffer);
  } catch (error: any) {
    console.error('Error generating register page:', error);
    res.status(500).json({ error: error.message || 'Failed to generate register page' });
  }
});

export default router;
