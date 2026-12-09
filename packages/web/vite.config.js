// base '/' => the app lives at the ROOT of a domain (real URLs like /new and /r/<cid> need absolute asset paths).
// Mirrors must therefore be served from the root of a domain or subdomain, not from a sub-path.
// The CSP is injected only into production builds (the dev server needs inline scripts). It limits SCRIPTS to
// this site's own files, so a CDN, proxy or browser add-on cannot slip extra code into the page.
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https: http:",
  "media-src 'self' blob: https: http:",
  "font-src 'self'",
  "connect-src 'self' https: http:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');
const csp = { name: 'chronicle-csp', apply: 'build', transformIndexHtml: (html) => html.replace('<head>', `<head>\n  <meta http-equiv="Content-Security-Policy" content="${CSP}">`) };
export default { base: '/', plugins: [csp], build: { target: 'es2022', outDir: 'dist' } };
