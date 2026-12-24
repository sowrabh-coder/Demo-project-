/* Builds the standalone, offline intel.html from the live site source files. */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const publicDir = path.join(root, "public");

const readText = (relativePath) => readFile(path.join(root, relativePath), "utf8");
const toDataUri = (buffer, mime) => `data:${mime};base64,${buffer.toString("base64")}`;

const [htmlSource, cssSource, appSource, offlineSource, avatar, qr, favicon] = await Promise.all([
  readText("public/index.html"),
  readText("public/styles.css"),
  readText("public/app.js"),
  readText("scripts/offline-wall.js"),
  readFile(path.join(publicDir, "avatar.svg")),
  readFile(path.join(publicDir, "id-qr.svg")),
  readFile(path.join(publicDir, "favicon.svg")),
]);

for (const [name, source] of [
  ["styles.css", cssSource],
  ["app.js", appSource],
  ["offline-wall.js", offlineSource],
]) {
  if (/<\/script/i.test(source)) throw new Error(`${name} contains a closing script tag.`);
}

const fontFiles = [
  "dm-sans-latin.woff2",
  "fraunces-latin.woff2",
  "fraunces-italic-latin.woff2",
];

let css = cssSource;
for (const fontFile of fontFiles) {
  const font = await readFile(path.join(publicDir, "fonts", fontFile));
  const placeholder = `url("/fonts/${fontFile}")`;
  if (!css.includes(placeholder)) throw new Error(`Missing font reference: ${fontFile}`);
  css = css.replaceAll(placeholder, () => `url("${toDataUri(font, "font/woff2")}")`);
}

const avatarUri = toDataUri(avatar, "image/svg+xml");
const qrUri = toDataUri(qr, "image/svg+xml");
const faviconUri = toDataUri(favicon, "image/svg+xml");

const replaceOnce = (text, from, to) => {
  if (!text.includes(from)) throw new Error(`Expected text not found: ${from.slice(0, 80)}`);
  return text.replace(from, () => to);
};

let html = htmlSource;

html = replaceOnce(
  html,
  '<link rel="icon" href="/favicon.svg" type="image/svg+xml">',
  `<link rel="icon" href="${faviconUri}" type="image/svg+xml">`
);

html = replaceOnce(
  html,
  '  <link rel="stylesheet" href="/styles.css">\n  <script src="/supabase-config.js" defer></script>\n  <script src="/backend.js" defer></script>\n  <script src="/app.js" defer></script>',
  `  <style>\n${css}\n  </style>`
);

html = html.replaceAll('src="/avatar.svg"', () => `src="${avatarUri}"`);
html = html.replaceAll('src="/id-qr.svg"', () => `src="${qrUri}"`);

html = replaceOnce(html, "Demo student portal", "Offline demo copy");
html = replaceOnce(html, "Live from campus", "Offline copy");
html = replaceOnce(
  html,
  "Private. Used only to follow up. Never shown on the wall.",
  "Private. Saved only in this browser. Never shown on the wall."
);
html = replaceOnce(
  html,
  '<p class="wall__foot">Notes are written by the campus community. Phone numbers are stored privately and never shown here.</p>',
  '<p class="wall__foot" id="wallStoreNote">Offline copy: notes and phone numbers stay in this browser. Phone numbers are never shown on the wall.</p>'
);
html = replaceOnce(
  html,
  "<title>CampusPass — Your student digital ID</title>",
  "<title>CampusPass — Your student digital ID (offline copy)</title>"
);

html = replaceOnce(
  html,
  "</body>",
  `  <script>\n${offlineSource}\n  </script>\n  <script>\n${appSource}\n  </script>\n</body>`
);

const banner =
  "<!-- CampusPass standalone offline copy. Built from public/index.html, public/styles.css, public/app.js and scripts/offline-wall.js. The offline wall replaces the Supabase backend (public/backend.js). -->\n";
const output = banner + html;
await Promise.all([
  writeFile(path.join(root, "intel.html"), output, "utf8"),
  writeFile(path.join(publicDir, "intel.html"), output, "utf8"),
]);

const size = Buffer.byteLength(output, "utf8");
console.log(`Built intel.html (${(size / 1024).toFixed(1)} KB)`);
