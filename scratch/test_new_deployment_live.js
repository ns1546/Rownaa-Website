const https = require('https');

const NEW_URL = 'https://script.google.com/macros/s/AKfycbxdX4MS7brwNAnEy3i63mo4X2BTKWi-B91AL3p-MA4qEUVUzp9kfkZehIMLqwmn3sBCvA/exec';

function fetchUrl(url, options = {}) {
  return new Promise((resolve, reject) => {
    const req = https.request(url, options, (res) => {
      // Follow redirects
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        // When redirected, follow with GET as standard for Google Apps Script redirects
        return fetchUrl(res.headers.location, { method: 'GET' }).then(resolve).catch(reject);
      }

      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        resolve({
          statusCode: res.statusCode,
          headers: res.headers,
          body: data
        });
      });
    });

    req.on('error', reject);

    if (options.body) {
      req.write(options.body);
    }
    req.end();
  });
}

async function runHealthCheck() {
  console.log('Testing GET request to new deployment:');
  console.log(NEW_URL);

  try {
    const res = await fetchUrl(NEW_URL, { method: 'GET' });
    console.log(`Status Code: ${res.statusCode}`);
    console.log(`Response Body preview: ${res.body.slice(0, 300)}`);

    let json;
    try {
      json = JSON.parse(res.body);
      console.log('Parsed JSON:', json);
    } catch(e) {
      console.log('Non-JSON response (could be HTML status page or redirect target)');
    }
  } catch (err) {
    console.error('Request failed:', err.message);
  }
}

runHealthCheck();

