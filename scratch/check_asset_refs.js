const fs = require('fs');
const html = fs.readFileSync('netlify-driver-portal/index.html', 'utf8');
const regex = /(?:src|href)=["']([^"']+)["']/g;
let match;
const localRefs = new Set();
while ((match = regex.exec(html)) !== null) {
  const url = match[1];
  if (!url.startsWith('http') && !url.startsWith('data:') && !url.startsWith('#') && !url.startsWith('javascript:')) {
    localRefs.add(url);
  }
}
console.log('Local asset references:', Array.from(localRefs));

