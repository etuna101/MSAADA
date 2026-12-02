import express, { type Router } from 'express';

export function createHealthRouter(): Router {
  const router = express.Router();
  router.get('/health', (_req, res) => {
    res.status(200).json({ status: 'ok', service: 'msaada-webhook' });
  });
  return router;
}

if (process.env.NODE_ENV !== 'test') {
  const app = express();
  app.use(createHealthRouter());
  const port = Number(process.env.PORT ?? 3001);
  app.listen(port, () => {
    console.log(`MSaada webhook server listening on port ${port}`);
  });
}
