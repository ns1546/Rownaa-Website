const fs = require('fs');
const path = require('path');

const rootFiles = [
  'index.html',
  'driver-register.html',
  'find-cars.html',
  'owner-register.html',
  'customer-panel.html',
  'owner-panel.html',
  'admin-panel.html',
  'checkout.html',
  'login-sliding.html',
  'login.html',
  'register.html',
  'invoice.html'
];

for (const f of rootFiles) {
  const rootPath = path.join('.', f);
  const netlifyPath = path.join('Rownaa-Frontend-Netlify', f);

  if (fs.existsSync(rootPath) && fs.existsSync(netlifyPath)) {
    const rootSize = fs.statSync(rootPath).size;
    const netlifySize = fs.statSync(netlifyPath).size;
    const isSame = fs.readFileSync(rootPath).equals(fs.readFileSync(netlifyPath));
    console.log(`${f.padEnd(25)}: Root=${rootSize} bytes | Netlify=${netlifySize} bytes | Identical=${isSame}`);
  } else {
    console.log(`${f.padEnd(25)}: Missing in one of the locations`);
  }
}

