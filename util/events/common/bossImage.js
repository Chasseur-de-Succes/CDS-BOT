const fs = require("node:fs");
const path = require("node:path");
const sharp = require("sharp");
const TOWER_BOSSES = require("../../../data/event/tower/bosses");
const HOLE_BOSSES = require("../../../data/event/hole/bosses");

const IMAGES_ROOT = path.join(__dirname, "../../../data/img/event");

// Côté maximal de l'image envoyée dans l'embed Discord (affichage large).
// L'image source peut être carrée ou portrait : ses proportions sont conservées.
const IMAGE_MAX_SIDE = 512;
// Tampon « BANNI » : proportion du plus petit côté de l'image.
const STAMP_RATIO = 0.19;
// Formats acceptés pour l'image fournie en amont.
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
 * « BANNI » converti en tracé vectoriel depuis `data/fonts/Oxanium-SemiBold.ttf`.
 * sharp (resvg) ne rend pas le texte SVG dans l'image Docker : le tracé est donc
 * embarqué tel quel, sans dépendance à une police au runtime.
 */
const STAMP_TEXT = {
    path: "M20.92 0L4.17 0L4.17-33.81L19.94-33.81Q27.93-33.81 27.93-25.82L27.93-22.74Q27.93-21.07 26.95-19.89L25.23-17.84L27.29-16.12Q28.91-14.80 28.91-12.20L28.91-7.99Q28.91 0 20.92 0M10.14-14.80L10.14-5.44L20.78-5.44Q22.93-5.44 22.93-7.55L22.93-12.69Q22.93-14.80 20.78-14.80L10.14-14.80M10.14-28.37L10.14-20.24L19.80-20.24Q21.95-20.24 21.95-22.39L21.95-26.26Q21.95-28.37 19.80-28.37L10.14-28.37M41.52 0L40.73-1.18L51.17-33.81L60.48-33.81L70.87-1.18L70.13 0L65.09 0L62.78-7.45L48.82-7.45L46.47 0L41.52 0M55.33-28.37L50.48-12.89L61.17-12.89L56.27-28.37L55.33-28.37M89.94 0L83.96 0L83.96-33.81L90.48-33.81L105.47-9.70L105.47-33.81L111.45-33.81L111.45 0L104.98 0L89.94-24.11L89.94 0M133.76 0L127.78 0L127.78-33.81L134.30-33.81L149.29-9.70L149.29-33.81L155.27-33.81L155.27 0L148.80 0L133.76-24.11L133.76 0M177.58 0L171.60 0L171.60-33.81L177.58-33.81",
    // Centre du tracé, à ramener sur l'origine du tampon.
    cx: 90.872,
    cy: -16.905,
};

// Espace de dessin de référence du tampon.
const STAMP_BASE = 256;

/**
 * Tampon « BANNI » posé en diagonale sur l'image d'un boss vaincu.
 * Le SVG est dessiné à la taille de l'image pour rester net.
 */
function buildStamp(width, height) {
    const size = Math.min(width, height);
    const scale = size / STAMP_BASE;
    // Dimensions dans l'espace de référence ; le groupe applique `scale`.
    const boxW = Math.round(STAMP_BASE * 0.9);
    const boxH = Math.round(STAMP_BASE * STAMP_RATIO * 1.7);
    const stroke = Math.max(3, Math.round(STAMP_BASE * 0.022));

    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <g transform="translate(${width / 2} ${height / 2}) rotate(-16) scale(${scale})">
    <rect x="${-boxW / 2}" y="${-boxH / 2}" width="${boxW}" height="${boxH}" rx="${Math.round(STAMP_BASE * 0.03)}"
          fill="#0b0e13" fill-opacity=".45" stroke="#d42a36" stroke-width="${stroke}"/>
    <path transform="translate(${-STAMP_TEXT.cx} ${-STAMP_TEXT.cy})" d="${STAMP_TEXT.path}" fill="#e63946"/>
  </g>
</svg>`;
}

/** Écrit l'image si absente ou plus ancienne que sa source. */
function needsRender(thumbFile, ...sources) {
    if (!fs.existsSync(thumbFile)) return true;
    const thumbTime = fs.statSync(thumbFile).mtimeMs;
    return sources.some(
        (source) => source && fs.statSync(source).mtimeMs > thumbTime,
    );
}

async function renderThumb(source, thumbFile, { dead = false } = {}) {
    fs.mkdirSync(path.dirname(thumbFile), { recursive: true });

    // Conserve les proportions : l'image peut être carrée ou portrait.
    const { data, info } = await sharp(source)
        .resize({
            width: IMAGE_MAX_SIDE,
            height: IMAGE_MAX_SIDE,
            fit: "inside",
        })
        .png()
        .toBuffer({ resolveWithObject: true });

    let pipeline = sharp(data);
    if (dead) {
        pipeline = pipeline
            .modulate({ saturation: 0.15, brightness: 0.82 })
            .composite([
                {
                    input: Buffer.from(
                        buildStamp(info.width, info.height),
                    ),
                },
            ]);
    }

    await pipeline.png().toFile(thumbFile);
}

/**
 * Résout l'image carrée d'un boss pour le feed.
 *
 * L'image est fournie en amont dans `data/img/event/<event>/<slug>.<ext>`.
 * Ses proportions sont conservées (carré ou portrait).
 * Pour un boss vaincu (`hp <= 0`), une variante `<slug>_dead.<ext>` est utilisée
 * si elle existe ; sinon l'image normale est désaturée et tamponnée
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
        // `__filename` invalide le cache quand le rendu du tampon change.
        if (needsRender(thumbFile, source, deadSource, __filename)) {
            await renderThumb(source, thumbFile, { dead: needsStamp });
        }
        return { file: thumbFile, name: thumbName, state };
    } catch (error) {
        logger.warn({
            prefix: "BOSS",
            message: `image impossible pour ${slug} (${event}) : ${error.message}`,
        });
        return { file: source, name: path.basename(source), state };
    }
}

module.exports = { getBossThumbnail };
