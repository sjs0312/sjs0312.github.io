import 'dotenv/config';

import { createApp } from './app.js';

const { app, PORT } = createApp();

app.listen(PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`auth server listening on :${PORT}`);
});
