import { createVerifierApp } from './app.js';
import { getConfig } from './config.js';

const cfg = getConfig();
const app = createVerifierApp(cfg);

app.listen(cfg.port, () => {
  console.log(`[AtCoderVerifier] Running on http://localhost:${cfg.port} (${cfg.nodeEnv})`);
});
