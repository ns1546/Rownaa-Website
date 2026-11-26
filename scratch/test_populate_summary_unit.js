const fs = require('fs');
const vm = require('vm');

const htmlContent = fs.readFileSync('driver-register.html', 'utf8');

// Extract the script
const scriptMatch = htmlContent.match(/<script\b[^>]*>([\s\S]*?)<\/script>/i);
if (!scriptMatch) {
  console.error('No script found');
  process.exit(1);
}

// Create a mock DOM environment
const elements = {
  'drv-role-val': { value: 'rental_fleet_operator' },
  'drv-name': { value: 'Shahidul Alam' },
  'drv-phone': { value: '01712345678' },
  'drv-nid': { value: '1988273645' },
  'drv-license': { value: 'DL-88223344' },
  'drv-expiry': { value: '2029-05-10' },
  'drv-car-plate': { value: 'Dhaka Metro Ka 11-2233' },
  'drv-city': { value: 'Dhaka' },
  'drv-payout-method': { value: 'bKash' },
  'drv-payout-number': { value: '01712345678' },
  'chk-is-resubmission': { checked: false },
  'sum-name': { textContent: '—' },
  'sum-phone': { textContent: '—' },
  'sum-nid': { textContent: '—' },
  'sum-license': { textContent: '—' },
  'sum-role-area': { textContent: '—' },
  'sum-services': { textContent: '—' },
  'sum-payout': { textContent: '—' },
  'sum-docs': { textContent: '—' }
};

const sandbox = {
  document: {
    getElementById: (id) => elements[id] || null,
    querySelectorAll: () => [],
    querySelector: () => null,
    createElement: () => ({ style: {}, innerHTML: '' })
  },
  window: {},
  currentLang: 'en',
  fleetVehicles: [
    { plate: 'Dhaka Metro Ga 12-3456', model: 'Toyota Premio', carLicenseFront: 'doc1', carLicenseBack: 'doc2', carFitness: 'doc3' }
  ],
  fleetDrivers: [
    { name: 'Driver Kabir', photo: 'p1', licenseFront: 'l1', licenseBack: 'l2' }
  ],
  resolveFieldValue: (selId, customId) => elements[selId]?.value || '',
  console: console
};

vm.createContext(sandbox);

// Evaluate script partially or just the populateSummary function
const populateSummaryMatch = htmlContent.match(/function populateSummary\(\) \{[\s\S]*?\n    \}/);
if (!populateSummaryMatch) {
  console.error('populateSummary function not extracted');
  process.exit(1);
}

vm.runInContext(populateSummaryMatch[0], sandbox);

// Run populateSummary
sandbox.populateSummary();

console.log('Resulting summary elements after populateSummary():');
console.log('Applicant Name:', elements['sum-name'].textContent);
console.log('Mobile (WhatsApp):', elements['sum-phone'].textContent);
console.log('NID Number:', elements['sum-nid'].textContent);
console.log('BRTA License:', elements['sum-license'].textContent);
console.log('Role & Area:', elements['sum-role-area'].textContent);
console.log('Payout Wallet:', elements['sum-payout'].textContent);
console.log('Uploaded Documents:', elements['sum-docs'].textContent);

if (elements['sum-name'].textContent === 'Shahidul Alam' &&
    elements['sum-phone'].textContent === '01712345678' &&
    elements['sum-nid'].textContent === '1988273645') {
  console.log('\n🎉 UNIT TEST PASSED: Summary populated perfectly with NO dashes!');
} else {
  console.error('\n❌ UNIT TEST FAILED: Summary fields still show default dashes');
  process.exit(1);
}

