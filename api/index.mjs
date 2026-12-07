/**
 * Vercel Node adapter. Persistence follows createRuntimeStore() precedence
 * (Blob, KV, Postgres/Neon, or file); /tmp and in-memory stores do not survive
 * isolate recycling.
 */
import { createHttpHandler, createRuntimeStore } from "../http.mjs";

export const config = {
  api: {
    bodyParser: false,
  },
};

const store = createRuntimeStore();
const handler = createHttpHandler({ store });

export default handler;
