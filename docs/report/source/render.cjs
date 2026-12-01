// Renders an HTML file to an A4 PDF with Chromium, adding a footer with the title and page numbers (not on the cover).
const { chromium } = require(process.env.PW);
const [input, output, title] = process.argv.slice(2);
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto('file://' + input, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.pdf({
    path: output,
    format: 'A4',
    printBackground: true,
    displayHeaderFooter: true,
    headerTemplate: '<span></span>',
    footerTemplate: `<div style="width:100%;font:7.5pt Helvetica,Arial;color:#6b6458;padding:0 17mm;display:flex;justify-content:space-between">
      <span>${title}</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`,
    margin: { top: '18mm', bottom: '20mm', left: '17mm', right: '17mm' },
    outline: true,
    tagged: true,
  });
  await browser.close();
  console.log('pdf', output);
})();
