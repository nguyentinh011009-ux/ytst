import { createMindCareApp } from './app.js';

// Netlify / Serverless adapter helper without adding external adapter dependencies.
// When deployed via Netlify Functions, map /mindcare/api/* -> /.netlify/functions/mindcare-api
const app = createMindCareApp({ serveFrontendDist: false });

export default app;
