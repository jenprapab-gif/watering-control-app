const surge = require('surge')();
const domain = 'watering-control-' + Math.floor(Math.random() * 900000 + 100000) + '.surge.sh';
const email = 'water-sim-' + Math.floor(Math.random() * 90000 + 10000) + '@example.com';
const password = 'WaterSimPass123!';

console.log('Starting programmatic deployment to Surge...');
console.log('Domain: http://' + domain);

// Surge programmatic API
const options = {
  project: '.',
  domain: domain,
  email: email,
  password: password
};

surge.publish(options, function (err, addon) {
  if (err) {
    console.error('Deployment failed:', err);
    process.exit(1);
  } else {
    console.log('=== Deployment Success ===');
    console.log('URL: http://' + domain);
    process.exit(0);
  }
});
