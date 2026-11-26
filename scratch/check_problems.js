const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

function checkDir(dir) {
  const files = fs.readdirSync(dir);
  for (const f of files) {
    if (f === 'node_modules' || f === '.git' || f === '.gemini') continue;
    const full = path.join(dir, f);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) {
      checkDir(full);
    } else if (f.endsWith('.js')) {
      try {
        execSync(`node -c "${full}"`);
      } catch (err) {
        console.log('SYNTAX ERROR IN JS:', full, err.message);
      }
    }
  }
}

checkDir('.');
console.log('Scan complete.');

