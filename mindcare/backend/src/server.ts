import { createMindCareApp } from './app.js';
import { getEnv } from './config/env.js';

const { port } = getEnv();
const app = createMindCareApp({ serveFrontendDist: true });

app.listen(port, '0.0.0.0', () => {
  console.log(`YTS MindCare server listening on http://0.0.0.0:${port}/mindcare/`);
});
