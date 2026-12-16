#!/usr/bin/env node
/**
 * Génère une galerie HTML des vignettes carrées utilisées par le feed.
 *
 * Usage :
 *   node tools/thumb-preview.js             # galerie des vignettes existantes
 *   node tools/thumb-preview.js --generate  # (re)génère toutes les vignettes
 *
 * Ouvre ensuite `preview-thumbs.html` (à la racine) dans un navigateur.
 */

const fs = require("node:fs");
const path = require("node:path");
const { getBossThumbnail } = require("../util/events/common/bossImage");
const TOWER_BOSSES = require("../data/event/tower/bosses");
const HOLE_BOSSES = require("../data/event/hole/bosses");

const ROOT = path.resolve(__dirname, "..");
// Le HTML est écrit à la racine du dépôt : le navigateur intégré ne peut
// charger que les fichiers situés sous le dossier du document.
const OUT = path.join(ROOT, "preview-thumbs.html");
const EVENTS = ["tower", "hole"];

function listThumbs(event) {
    const dir = path.join(ROOT, "data", "img", "event", event, "thumb");
    if (!fs.existsSync(dir)) return [];
    return fs
        .readdirSync(dir)
        .filter((file) => file.endsWith(".png"))
        .sort();
}

function buildSections() {
    return EVENTS.map((event) => {
        const files = listThumbs(event);
        if (files.length === 0) return "";

        const cards = files
            .map((file) => {
                const rel = `data/img/event/${event}/thumb/${file}`;
                return `<figure>
    <img src="${rel}" alt="${file}" loading="lazy">
    <figcaption>${file}</figcaption>
</figure>`;
            })
            .join("\n");

        return `<section>
<h2>${event === "tower" ? "🗼 Tour" : "🕳️ Trou"}</h2>
<div class="grid">${cards}</div>
</section>`;
    }).join("\n");
}

function buildHtml() {
    return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Vignettes des boss — CDS-BOT</title>
<style>
  :root {
    color-scheme: dark;
    --bg: #0b0e13;
    --panel: #121a23;
    --line: #223343;
    --text: #eef3f8;
    --muted: #8aa0b4;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 32px;
    background: var(--bg);
    color: var(--text);
    font-family: system-ui, "Segoe UI", sans-serif;
  }
  h1 { margin: 0 0 8px; font-size: 22px; }
  p { margin: 0 0 32px; color: var(--muted); }
  h2 { margin: 0 0 16px; font-size: 16px; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); }
  section { margin-bottom: 40px; }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
    gap: 20px;
  }
  figure {
    margin: 0;
    padding: 14px;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 12px;
    text-align: center;
  }
  img {
    width: 100%;
    aspect-ratio: 1;
    border-radius: 8px;
    display: block;
    background: #000;
  }
  figcaption {
    margin-top: 10px;
    font-size: 12px;
    color: var(--muted);
    word-break: break-all;
  }
</style>
</head>
<body>
<h1>Vignettes des boss</h1>
<p>Images 256×256 utilisées dans le thumbnail du feed, générées à la demande par <code>util/events/common/bossImage.js</code>.</p>
${buildSections()}
</body>
</html>
`;
}

/**
 * Force la génération des vignettes `normal` et `dead` de tous les boss S2.
 * Utile pour contrôler les tampons avant le lancement de la saison.
 */
async function generateAll() {
    global.logger = global.logger ?? { warn: console.warn };
    const jobs = [
        ["tower", TOWER_BOSSES[2] ?? []],
        ["hole", HOLE_BOSSES[2] ?? []],
    ];
    for (const [event, definitions] of jobs) {
        for (const definition of definitions) {
            for (const hp of [definition.hp, 0]) {
                const thumb = await getBossThumbnail(
                    { ...definition, season: 2, hp },
                    { event, order: definition.order },
                );
                console.log(
                    `✔ ${path.relative(ROOT, thumb.file ?? "")} (${
                        thumb.state
                    })`,
                );
            }
        }
    }
}

async function main() {
    if (process.argv.includes("--generate")) {
        await generateAll();
    }

    fs.writeFileSync(OUT, buildHtml(), "utf8");
    console.log(`✔ ${path.relative(ROOT, OUT)}`);
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
