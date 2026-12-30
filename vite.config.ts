import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const ALLOWED_ARTWORK_HOSTS = new Set([
  "is1-ssl.mzstatic.com",
  "is2-ssl.mzstatic.com",
  "is3-ssl.mzstatic.com",
  "is4-ssl.mzstatic.com",
  "is5-ssl.mzstatic.com",
  "mzstatic.com",
]);

function isAllowedArtworkUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") {
      return false;
    }
    return (
      ALLOWED_ARTWORK_HOSTS.has(url.hostname) ||
      url.hostname.endsWith(".mzstatic.com")
    );
  } catch {
    return false;
  }
}

function artworkProxyPlugin(): Plugin {
  return {
    name: "artwork-proxy",
    configureServer(server) {
      server.middlewares.use("/api/artwork", async (req, res) => {
        const requestUrl = new URL(req.url ?? "", "http://127.0.0.1");
        const source = requestUrl.searchParams.get("url");
        if (!source || !isAllowedArtworkUrl(source)) {
          res.statusCode = 400;
          res.end("Invalid artwork URL");
          return;
        }

        try {
          const response = await fetch(source);
          if (!response.ok) {
            res.statusCode = response.status;
            res.end("Artwork request failed");
            return;
          }
          const contentType =
            response.headers.get("content-type") ?? "image/jpeg";
          const buffer = Buffer.from(await response.arrayBuffer());
          res.setHeader("Content-Type", contentType);
          res.setHeader("Cache-Control", "public, max-age=86400");
          res.statusCode = 200;
          res.end(buffer);
        } catch {
          res.statusCode = 502;
          res.end("Artwork request failed");
        }
      });
    },
  };
}

export default defineConfig({
  base: process.env.VITE_BASE_PATH || "/",
  plugins: [react(), artworkProxyPlugin()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      "/api/search": {
        target: "https://itunes.apple.com",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/search/, "/search"),
      },
      "/api/deezer": {
        target: "https://api.deezer.com",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/deezer/, ""),
      },
    },
  },
});
