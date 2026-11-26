const fs = require('fs');

const files = [
  'driver-register.html',
  'netlify-driver-portal/index.html',
  'Rownaa-Frontend-Netlify/driver-register.html'
];

const targetPattern = /if \(targetWebhook\) \{\s*try \{\s*await fetch\(targetWebhook, \{\s*method: 'POST',\s*mode: 'no-cors',\s*headers: \{ 'Content-Type': 'application\/json' \},\s*body: JSON\.stringify\(applicationPayload\)\s*\}\);\s*\} catch \(fetchErr\) \{/g;

const replacement = `if (targetWebhook) {
        try {
          btn.innerHTML = '<i class="ph-bold ph-cloud-arrow-up" style="animation:pulse 1s infinite;"></i> ' + (currentLang === 'bn' ? 'গুগল ড্রাইভে সংরক্ষণ হচ্ছে...' : 'Saving to Drive Vault...');
          // Fast network dispatch with 4.5s ceiling so user is never blocked or left waiting
          await Promise.race([
            fetch(targetWebhook, {
              method: 'POST',
              mode: 'no-cors',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(applicationPayload)
            }),
            new Promise(resolve => setTimeout(resolve, 4500))
          ]);
        } catch (fetchErr) {`;

for (const file of files) {
  let content = fs.readFileSync(file, 'utf8');
  if (targetPattern.test(content)) {
    content = content.replace(targetPattern, replacement);
    fs.writeFileSync(file, content, 'utf8');
    console.log(`✅ Applied submission speedup to: ${file}`);
  } else {
    console.log(`⚠️ Target not matched in: ${file}, checking if already applied`);
  }
}

