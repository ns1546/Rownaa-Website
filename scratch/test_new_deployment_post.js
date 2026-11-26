const https = require('https');

const NEW_URL = 'https://script.google.com/macros/s/AKfycbxdX4MS7brwNAnEy3i63mo4X2BTKWi-B91AL3p-MA4qEUVUzp9kfkZehIMLqwmn3sBCvA/exec';

function postJson(url, payload) {
  return new Promise((resolve, reject) => {
    const dataStr = JSON.stringify(payload);
    
    // In Google Apps Script Web App, POST returns a 302 redirect.
    // The redirect location contains the JSON response when fetched via GET.
    const req = https.request(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(dataStr)
      }
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        // Follow redirect via GET
        https.get(res.headers.location, (redirectRes) => {
          let body = '';
          redirectRes.on('data', chunk => body += chunk);
          redirectRes.on('end', () => {
            try {
              resolve({ statusCode: redirectRes.statusCode, json: JSON.parse(body) });
            } catch(e) {
              resolve({ statusCode: redirectRes.statusCode, raw: body });
            }
          });
        }).on('error', reject);
      } else {
        let body = '';
        res.on('data', chunk => body += chunk);
        res.on('end', () => {
          try {
            resolve({ statusCode: res.statusCode, json: JSON.parse(body) });
          } catch(e) {
            resolve({ statusCode: res.statusCode, raw: body });
          }
        });
      }
    });

    req.on('error', reject);
    req.write(dataStr);
    req.end();
  });
}

async function runTest() {
  console.log('Sending Test Application to New Deployment...');

  const testPayload = {
    fullName: 'Kamal Ahmed (Live Test V7)',
    phone: '01711998877',
    nidNumber: '8291029384',
    baseCity: 'Dhaka',
    emergencyPhone: '01811223344',
    role: 'rental_fleet_operator',
    businessName: 'Apex Luxury Fleet Ltd',
    tradeLicense: 'TRAD/DNCC/2026/0991',
    fleetCars: [
      {
        model: 'Toyota Premio 2022',
        plate: 'Dhaka Metro Ga 45-8910',
        seats: 4,
        year: 2022,
        fitnessExpiry: '2027-08-15',
        carLicenseFront: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP...',
        carLicenseBack: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP...',
        carFitness: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP...'
      },
      {
        model: 'Toyota HiAce Super GL',
        plate: 'Dhaka Metro Cha 12-3456',
        seats: 11,
        year: 2023,
        fitnessExpiry: '2028-01-20',
        carLicenseFront: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP...',
        carLicenseBack: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP...',
        carFitness: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP...'
      }
    ],
    fleetDrivers: [
      {
        name: 'Sazzad Hossain',
        phone: '01911223344',
        nid: '5566778899',
        license: 'DL-99001122',
        vehicleIndex: 0,
        photo: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP...',
        licenseFront: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP...',
        licenseBack: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP...'
      },
      {
        name: 'Rafiqul Islam',
        phone: '01611223344',
        nid: '2233445566',
        license: 'DL-33445566',
        vehicleIndex: 1,
        photo: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP...',
        licenseFront: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP...',
        licenseBack: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP...'
      }
    ],
    payoutMethod: 'bkash',
    payoutNumber: '01711998877',
    bankName: 'BRAC Bank Gulshan',
    accountNumber: '1501204899201001',
    submittedAt: new Date().toISOString()
  };

  try {
    const res = await postJson(NEW_URL, testPayload);
    console.log('Submission Response:');
    console.log(JSON.stringify(res, null, 2));

    if (res.json && res.json.status === 'success') {
      console.log('\n🎉 SUCCESS! Test application successfully logged into Google Sheet!');
      console.log('Application ID:', res.json.applicationId);
      console.log('Row Index:', res.json.row);
      console.log('Vault Folder:', res.json.vaultFolderUrl);
    } else {
      console.error('Submission failed or unexpected format:', res);
    }
  } catch (err) {
    console.error('Error sending test POST:', err.message);
  }
}

runTest();

