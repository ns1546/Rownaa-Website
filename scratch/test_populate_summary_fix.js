const fs = require('fs');

const testHtml = fs.readFileSync('driver-register.html', 'utf8');

// Check that the TDZ bug exists in the current file
const hasTdzBug = testHtml.includes("const carPlateVal = (role === 'car_owner_driver'") &&
                  testHtml.indexOf("const carPlateVal = (role === 'car_owner_driver'") < testHtml.indexOf("const role = document.getElementById('drv-role-val').value;");

console.log('TDZ Bug detected in driver-register.html:', hasTdzBug);
if (hasTdzBug) {
  console.log('Confirmed: role was used before its declaration in populateSummary()!');
}

