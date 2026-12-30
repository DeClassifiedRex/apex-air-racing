import { defineConfig, loadEnv } from 'vite';
import { handleRoomRequest } from './server/rooms';

export default defineConfig(({ mode }) => {
  Object.assign(process.env, loadEnv(mode, process.cwd(), ''));
  return {
    plugins: [{
      name: 'local-room-server',
      configureServer(server) {
        server.middlewares.use('/api/room', async (req, res) => {
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Cache-Control', 'no-store');
          if (req.method !== 'POST') { res.statusCode = 405; res.end(JSON.stringify({ error: 'Use POST' })); return; }
          let raw = '';
          try {
            for await (const chunk of req) { raw += chunk; if (raw.length > 8192) throw new Error('Request too large'); }
            const result = await handleRoomRequest(JSON.parse(raw), true);
            res.statusCode = result.status;
            res.end(JSON.stringify(result.body));
          } catch { res.statusCode = 400; res.end(JSON.stringify({ error: 'Invalid request' })); }
        });
      }
    }],
    build: { chunkSizeWarningLimit: 800, rollupOptions: { output: { manualChunks: { three: ['three'] } } } }
  };
});
