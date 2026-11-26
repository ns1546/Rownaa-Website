const fs = require('fs');

const files = [
  'driver-register.html',
  'netlify-driver-portal/index.html',
  'Rownaa-Frontend-Netlify/driver-register.html'
];

for (const file of files) {
  const content = fs.readFileSync(file, 'utf8');
  if (!content.includes('function validateAndNext(')) {
    console.error(`Missing validateAndNext in ${file}`);
    process.exit(1);
  }
  console.log(`✅ validateAndNext function confirmed in: ${file}`);
}
console.log('All files have validateAndNext!');

