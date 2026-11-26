const fs = require('fs');
const vm = require('vm');

const files = [
  'driver-register.html',
  'netlify-driver-portal/index.html',
  'Rownaa-Frontend-Netlify/driver-register.html'
];

let allPassed = true;

for (const file of files) {
  console.log(`\nValidating scripts in: ${file}`);
  const content = fs.readFileSync(file, 'utf8');
  
  // Extract all <script>...</script> blocks
  const scriptRegex = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  let scriptIndex = 1;

  while ((match = scriptRegex.exec(content)) !== null) {
    const scriptContent = match[1];
    // Skip empty or purely external scripts
    if (!scriptContent.trim()) continue;

    try {
      new vm.Script(scriptContent, { filename: `${file}#script${scriptIndex}` });
      console.log(`  ✅ Script block #${scriptIndex}: Syntax Valid`);
    } catch (err) {
      console.error(`  ❌ SYNTAX ERROR in ${file} (Script #${scriptIndex}):`, err.message);
      console.error(err.stack);
      allPassed = false;
    }
    scriptIndex++;
  }
}

if (!allPassed) {
  console.error('\nValidation failed!');
  process.exit(1);
} else {
  console.log('\n🎉 ALL SCRIPT BLOCKS ACROSS ALL HTML FILES ARE 100% SYNTAX VALID!');
}

