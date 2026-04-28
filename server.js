const express = require('express');
const puppeteer = require('puppeteer');

const app = express();
app.use(express.json());

app.post('/extract-pdf', async (req, res) => {
  const { link } = req.body;
  if (!link) return res.status(400).json({ error: 'Missing link' });

  let browser;
  try {
    browser = await puppeteer.launch({
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu'
      ]
    });

    const page = await browser.newPage();
    let pdfUrl = null;

    // Intercept all network requests to find the real PDF URL
    page.on('requestfinished', request => {
      const url = request.url();
      if (url.includes('.pdf') || url.includes('/pdf')) {
        pdfUrl = url;
      }
    });

    // Also check iframes — GHL often loads the PDF inside an iframe
    page.on('framenavigated', frame => {
      const url = frame.url();
      if (url.includes('.pdf') || url.includes('/pdf')) {
        pdfUrl = url;
      }
    });

    await page.goto(link, { waitUntil: 'networkidle2', timeout: 60000 });

    // Extra wait to let any lazy-loaded PDF requests fire
    await new Promise(r => setTimeout(r, 7000));

    // Last-ditch: check all iframes on the page
    if (!pdfUrl) {
      const frames = page.frames();
      for (const frame of frames) {
        const url = frame.url();
        if (url.includes('.pdf') || url.includes('/pdf')) {
          pdfUrl = url;
          break;
        }
      }
    }

    await browser.close();

    if (!pdfUrl) {
      return res.status(404).json({ error: 'PDF URL not found on page' });
    }

    res.json({ pdfUrl });

  } catch (err) {
    if (browser) await browser.close();
    res.status(500).json({ error: err.message });
  }
});

// Health check
app.get('/health', (req, res) => res.json({ status: 'ok' }));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Puppeteer server running on port ${PORT}`));