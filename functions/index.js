const { onRequest } = require('firebase-functions/v2/https');
const { initializeApp } = require('firebase-admin/app');

initializeApp();

const app = require('./app');

exports.apiV2 = onRequest({
    region: 'us-central1',
    timeoutSeconds: 60,
    memory: '256MiB',
}, app);
