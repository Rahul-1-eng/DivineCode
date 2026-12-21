const nextJest = require('next/jest');
module.exports = nextJest({dir: __dirname})({
  roots: ['<rootDir>/lib'],
  testEnvironment: 'node'
});
