// An isolated UI fixture server. Never imported by the app or included in its routes.
import { build } from "esbuild";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const root = process.cwd();
const bundle = await build({
  entryPoints: ["tests/browser/entry.tsx"],
  bundle: true,
  write: false,
  format: "esm",
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"development"' },
  plugins: [
    {
      name: "next-fixture-adapters",
      setup(build) {
        for (const [module, file] of [
          ["next/navigation", "navigation.ts"],
          ["next/link", "link.tsx"],
          ["next/image", "image.tsx"],
        ])
          build.onResolve({ filter: new RegExp(`^${module}$`) }, () => ({
            path: path.join(root, "tests/browser", file),
          }));
      },
    },
  ],
});
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Checked UI test fixture</title><link rel="stylesheet" href="/app/globals.css"><style>@font-face{font-family:Inter;src:url('/app/fonts/inter.ttf')}@font-face{font-family:Anton;src:url('/app/fonts/anton.ttf')}body{--font-inter:Inter;--font-anton:Anton}</style></head><body><div id="root"></div><script type="module" src="/bundle.js"></script></body></html>`;
const server = createServer(async (req, res) => {
  const pathname = new URL(req.url, "http://localhost").pathname;
  try {
    if (pathname === "/bundle.js") {
      res.setHeader("Content-Type", "text/javascript");
      res.end(bundle.outputFiles[0].contents);
      return;
    }
    if (pathname.startsWith("/api/")) {
      res.setHeader("Content-Type", "application/json");
      res.end("[]");
      return;
    }
    if (
      pathname === "/app/globals.css" ||
      pathname.startsWith("/app/fonts/") ||
      pathname.startsWith("/brand/")
    ) {
      const relative = pathname.startsWith("/brand/")
        ? `public${pathname}`
        : pathname.slice(1);
      const file = path.resolve(root, relative);
      if (!file.startsWith(root + path.sep)) {
        res.writeHead(403).end();
        return;
      }
      res.setHeader(
        "Content-Type",
        pathname.endsWith(".css")
          ? "text/css"
          : pathname.endsWith(".ttf")
            ? "font/ttf"
            : "image/png",
      );
      res.end(await readFile(file));
      return;
    }
    res.setHeader("Content-Type", "text/html");
    res.end(html);
  } catch {
    res.writeHead(404).end();
  }
});
server.listen(3013, "127.0.0.1", () =>
  process.stdout.write("UI fixture ready at http://127.0.0.1:3013\n"),
);
