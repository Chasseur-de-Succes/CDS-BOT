const fs = require("node:fs");
const path = require("node:path");
const sharp = require("sharp");
const TOWER_BOSSES = require("../../../data/event/tower/bosses");
const HOLE_BOSSES = require("../../../data/event/hole/bosses");

const IMAGES_ROOT = path.join(__dirname, "../../../data/img/event");

// Taille carrée de la vignette envoyée dans l'embed Discord.
const THUMB_SIZE = 256;
// Tampon « BANNI » : proportion du côté de la vignette.
const STAMP_RATIO = 0.19;
// Formats acceptés pour l'image carrée fournie en amont.
const SOURCE_EXTENSIONS = ["png", "jpg", "jpeg", "webp"];

const EVENTS = {
    tower: {
        dir: "tower",
        definitions: (season) => TOWER_BOSSES[season] ?? TOWER_BOSSES[2] ?? [],
    },
    hole: {
        dir: "hole",
        definitions: (season) => HOLE_BOSSES[season] ?? [],
    },
};

function resolveDefinition(boss, event, order) {
    const config = EVENTS[event];
    if (!config) return null;
    const definitions = config.definitions(boss?.season);
    return (
        definitions.find((entry) => entry.slug === boss?.slug) ??
        definitions[order] ??
        null
    );
}

/** Cherche `<slug>.<ext>` dans le dossier de l'événement. */
function findSource(dir, slug, suffix = "") {
    for (const ext of SOURCE_EXTENSIONS) {
        const file = path.join(dir, `${slug}${suffix}.${ext}`);
        if (fs.existsSync(file)) return file;
    }
    return null;
}

/**
 * Tampon « BANNI » posé en diagonale sur la vignette d'un boss vaincu.
 * Le SVG est dessiné à la taille de la vignette pour rester net.
 */
function buildStamp() {
    const size = THUMB_SIZE;
    const fontSize = Math.round(size * STAMP_RATIO);
    const letterSpacing = Math.round(size * 0.03);
    const boxW = Math.round(size * 0.86);
    const boxH = Math.round(fontSize * 1.7);
    const stroke = Math.max(3, Math.round(size * 0.022));

    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <g transform="translate(${size / 2} ${size / 2}) rotate(-16)">
    <rect x="${-boxW / 2}" y="${-boxH / 2}" width="${boxW}" height="${boxH}" rx="${Math.round(size * 0.03)}"
          fill="#0b0e13" fill-opacity=".45" stroke="#d42a36" stroke-width="${stroke}"/>
    <text x="0" y="${Math.round(fontSize * 0.36)}" font-family="Oxanium, Arial, sans-serif"
          font-size="${fontSize}" font-weight="700" letter-spacing="${letterSpacing}"
          text-anchor="middle" fill="#e63946">BANNI</text>
  </g>
</svg>`;
}

/** Écrit la vignette si absente ou plus ancienne que sa source. */
function needsRender(thumbFile, ...sources) {
    if (!fs.existsSync(thumbFile)) return true;
    const thumbTime = fs.statSync(thumbFile).mtimeMs;
    return sources.some(
        (source) => source && fs.statSync(source).mtimeMs > thumbTime,
    );
}

async function renderThumb(source, thumbFile, { dead = false } = {}) {
    fs.mkdirSync(path.dirname(thumbFile), { recursive: true });

    let pipeline = sharp(source).resize(THUMB_SIZE, THUMB_SIZE, {
        fit: "cover",
    });

    if (dead) {
        pipeline = pipeline
            .modulate({ saturation: 0.15, brightness: 0.82 })
            .composite([{ input: Buffer.from(buildStamp()) }]);
    }

    await pipeline.png().toFile(thumbFile);
}

/**
 * Résout la vignette carrée d'un boss pour le feed.
 *
 * L'image carrée est fournie en amont dans `data/img/event/<event>/<slug>.<ext>`.
 * Pour un boss vaincu (`hp <= 0`), une variante `<slug>_dead.<ext>` est utilisée
 * si elle existe ; sinon la vignette normale est désaturée et tamponnée
 * « BANNI ».
 *
 * @param {object} boss instance TowerBoss / HoleBoss
 * @param {object} [options]
 * @param {"tower" | "hole"} [options.event]
 * @param {number} [options.order] repli si le slug est inconnu
 * @returns {Promise<{ file: string | null, name: string | null, state: string }>}
 */
async function getBossThumbnail(boss, { event = "tower", order } = {}) {
    const config = EVENTS[event];
    const definition = resolveDefinition(boss, event, order);
    if (!config || !definition) {
        return { file: null, name: null, state: "normal" };
    }

    const state = Number(boss?.hp) <= 0 ? "dead" : "normal";
    const slug = definition.slug ?? boss?.slug ?? "boss";
    const dir = path.join(IMAGES_ROOT, config.dir);
    const thumbDir = path.join(dir, "thumb");
    const thumbName = `${slug}${state === "dead" ? "_dead" : ""}.png`;
    const thumbFile = path.join(thumbDir, thumbName);

    const normalSource = findSource(dir, slug);
    const deadSource = findSource(dir, slug, "_dead");
    const source = state === "dead" ? (deadSource ?? normalSource) : normalSource;

    if (!source) {
        logger.warn({
            prefix: "BOSS",
            message: `image carrée introuvable pour ${slug} (${event})`,
        });
        return { file: null, name: null, state };
    }

    try {
        // Une source « dead » dédiée est déjà mise en scène : pas de tampon.
        const needsStamp = state === "dead" && !deadSource;
        if (needsRender(thumbFile, source, deadSource)) {
            await renderThumb(source, thumbFile, { dead: needsStamp });
        }
        return { file: thumbFile, name: thumbName, state };
    } catch (error) {
        logger.warn({
            prefix: "BOSS",
            message: `vignette impossible pour ${slug} (${event}) : ${error.message}`,
        });
        return { file: source, name: path.basename(source), state };
    }
}

module.exports = { getBossThumbnail };
