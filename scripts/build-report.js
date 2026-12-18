// Build the combined Q1 + Q2 PDF submission report from docs/report.html
// using headless Chrome/Edge (no extra dependencies).
// Usage: node scripts/build-report.js
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const repoRoot = path.resolve(__dirname, '..');
const htmlPath = path.join(repoRoot, 'docs', 'report.html');
const pdfName = 'SSED-ESE-Set-B_Report_Sharad-Krishna-Singh_202401100400170.pdf';
const pdfPath = path.join(repoRoot, 'docs', pdfName);

const candidates = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);

const browser = candidates.find(p => fs.existsSync(p));
if (!browser) {
  console.error('No Chrome/Edge browser found. Set CHROME_PATH and retry.');
  process.exit(1);
}
if (!fs.existsSync(htmlPath)) {
  console.error('Missing', htmlPath);
  process.exit(1);
}
if (fs.existsSync(pdfPath)) fs.unlinkSync(pdfPath);

const fileUrl = 'file:///' + htmlPath.replace(/\\/g, '/');
const res = spawnSync(browser, [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--no-pdf-header-footer',
  '--run-all-compositor-stages-before-draw', '--virtual-time-budget=8000',
  `--print-to-pdf=${pdfPath}`, fileUrl,
], { stdio: 'ignore', timeout: 120000 });

if (!fs.existsSync(pdfPath)) {
  console.error('PDF generation failed (browser exit code ' + res.status + ')');
  process.exit(1);
}
console.log('Generated', pdfPath, '(' + fs.statSync(pdfPath).size + ' bytes) using', browser);
