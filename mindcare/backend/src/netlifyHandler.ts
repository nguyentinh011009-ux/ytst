import serverless from 'serverless-http';
import { createMindCareApp } from './app.js';

const app = createMindCareApp({ serveFrontendDist: false });

export const handler = serverless(app, {
  binary: ['image/*', 'video/*', 'application/octet-stream']
});

export default app;
