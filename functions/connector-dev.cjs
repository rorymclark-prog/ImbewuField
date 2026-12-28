// Starts the real connector HTTP handler against local emulators, without running render triggers.
if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST || !process.env.FIREBASE_STORAGE_EMULATOR_HOST) throw Error('All three emulators are required.');
// The isolated HTTP test cannot receive an actual private attachment from ChatGPT.
// Substitute one exact file at the transport boundary, leaving all import checks intact.
const fetchOriginal = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  if (String(input) === 'https://files.openai.com/synthetic-emulator-pdf') {
    return new Response('%PDF-1.4\n% Synthetic MCP import\n%%EOF', {headers:{'Content-Type':'application/pdf'}});
  }
  return fetchOriginal(input, init);
};
const { initializeApp } = require('firebase-admin/app');
initializeApp({ projectId: 'fieldproof-sa', storageBucket: 'fieldproof-sa.appspot.com' });
const { createConnectorApp } = require('./lib/functions/src/connector/http.js');
const { app } = createConnectorApp({ issuer: 'http://127.0.0.1:4246/api/assistant', appOrigin: 'http://127.0.0.1:4246', transferOrigin: 'http://127.0.0.1:5101' });
const express = require('express');
const host = express();
host.use((req, res, next) => {
  if (req.query.connector_path) {
    const url = new URL(req.url, 'http://localhost');
    req.url = req.query.connector_path; url.searchParams.delete('connector_path');
    if (url.search) req.url += url.search;
  }
  next();
});
host.use(app); host.listen(5101, '127.0.0.1', () => console.log('Connector emulator HTTP ready on 5101'));
