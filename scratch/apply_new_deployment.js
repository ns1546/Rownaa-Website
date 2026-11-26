const fs = require('fs');

const OLD_URL = 'https://script.google.com/macros/s/AKfycbwgSv5OXT-z0dKr06cWRs5r1T-lrT3OYhVmvLQHbwQ7DuteyRoKrjMvAjrfRv9X35dW/exec';
const NEW_URL = 'https://script.google.com/macros/s/AKfycbxdX4MS7brwNAnEy3i63mo4X2BTKWi-B91AL3p-MA4qEUVUzp9kfkZehIMLqwmn3sBCvA/exec';

const filesToUpdate = [
  'driver-register.html',
  'netlify-driver-portal/index.html',
  'Rownaa-Frontend-Netlify/driver-register.html'
];

for (const file of filesToUpdate) {
  if (fs.existsSync(file)) {
    let content = fs.readFileSync(file, 'utf8');
    if (content.includes(OLD_URL)) {
      content = content.replaceAll(OLD_URL, NEW_URL);
      fs.writeFileSync(file, content, 'utf8');
      console.log(`✅ Successfully updated webhook URL in: ${file}`);
    } else {
      console.log(`⚠️ OLD_URL not found in ${file}, checking if already updated...`);
      if (content.includes(NEW_URL)) {
        console.log(`  -> Already points to NEW_URL!`);
      }
    }
  }
}

console.log('Update finished.');

