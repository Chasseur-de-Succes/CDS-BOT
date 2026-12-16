const fs = require("node:fs");
const path = require("node:path");
const sharp = require("sharp");
const TOWER_BOSSES = require("../../../data/event/tower/bosses");
const HOLE_BOSSES = require("../../../data/event/hole/bosses");

const IMAGES_ROOT = path.join(__dirname, "../../../data/img/event");

// Carré de l'emblème dans les panneaux générés (cf. tools/boss-cards.js).
const ICON_RECT = { left: 142, top: 132, width: 500, height: 500 };
const THUMB_SIZE = 256;

const EVENTS = {
    tower: {
        dir: "tower",
        definitions: (season) => TOWER_BOSSES[season] ?? TOWER_BOSSES[2] ?? [],
        // La Tour n'a pas de fallback vers un état verrouillé : sans bouclier
        // découvert, le panneau verrouillé est toujours produit.
        fallback: { locked: "normal", dead: "normal" },
    },
    hole: {
        dir: "hole",
        definitions: (season) => HOLE_BOSSES[season] ?? [],
        // Le boss du Trou n'a pas de mécanique : pas d'état verrouillé.
        fallback: { locked: "normal", dead: "normal" },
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

/**
 * Résout le fichier image d'un boss pour un état donné.
 *
 * Priorité des états : `hp <= 0` force `dead`, sinon `shieldDiscovered === false`
 * force `locked`. Si le fichier de l'état demandé n'existe pas, on retombe sur
 * l'état `normal` (avec un avertissement) pour ne jamais casser un envoi.
 *
 * @param {object} boss instance TowerBoss / HoleBoss
 * @param {object} [options]
 * @param {"normal" | "locked" | "dead"} [options.state] état souhaité
 * @param {"tower" | "hole"} [options.event] événement concerné
 * @param {number} [options.order] repli si le slug est inconnu
 * @returns {{ file: string | null, name: string | null, state: string }}
 *   `file` : chemin absolu, `name` : nom de fichier pour `attachment://`
 */
function getBossImage(boss, { state = "normal", event = "tower", order } = {}) {
    const config = EVENTS[event];
    const definition = resolveDefinition(boss, event, order);
    const images = definition?.images ?? {};

    // État effectif : la mort prime sur le verrouillage.
    let effectiveState = state;
    if (Number(boss?.hp) <= 0) {
        effectiveState = "dead";
    } else if (
        event === "tower" &&
        boss?.shieldDiscovered === false &&
        images.locked
    ) {
        effectiveState = "locked";
    }

    let name = images[effectiveState] ?? null;
    let resolvedState = effectiveState;

    if (!name) {
        resolvedState = config.fallback[effectiveState] ?? "normal";
        name = images[resolvedState] ?? images.normal ?? null;
    }

    if (!name) {
        logger.warn({
            prefix: "BOSS",
            message: `aucune image définie pour ${boss?.name ?? "?"} (${event}, état ${state})`,
        });
        return { file: null, name: null, state: resolvedState };
    }

    const file = path.join(IMAGES_ROOT, config.dir, name);
    if (!fs.existsSync(file)) {
        logger.warn({
            prefix: "BOSS",
            message: `image manquante ${path.relative(process.cwd(), file)} (état ${effectiveState})`,
        });
        if (resolvedState !== "normal" && images.normal) {
            resolvedState = "normal";
            name = images.normal;
            const fallbackFile = path.join(IMAGES_ROOT, config.dir, name);
            if (fs.existsSync(fallbackFile)) {
                return { file: fallbackFile, name, state: resolvedState };
            }
        }
        return { file: null, name: null, state: resolvedState };
    }

    return { file, name, state: resolvedState };
}

/**
 * Résout la vignette carrée d'un boss (emblème seul) pour le feed.
 *
 * Priorité :
 * 1. `data/img/event/<event>/thumb/<slug>[_dead].png` (généré par
 *    `tools/boss-cards.js`) ;
 * 2. `data/img/event/<event>/raw/<slug>.png` (illustration source) ;
 * 3. recadrage de l'emblème depuis le panneau complet, puis mise en cache
 *    dans `thumb/`.
 *
 * @param {object} boss instance TowerBoss / HoleBoss
 * @param {object} [options]
 * @param {"tower" | "hole"} [options.event]
 * @param {number} [options.order]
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
    const suffix = state === "dead" ? "_dead" : "";
    const thumbDir = path.join(IMAGES_ROOT, config.dir, "thumb");
    const thumbName = `${slug}${suffix}.png`;
    const thumbFile = path.join(thumbDir, thumbName);

    if (fs.existsSync(thumbFile)) {
        return { file: thumbFile, name: thumbName, state };
    }

    const rawFile = path.join(IMAGES_ROOT, config.dir, "raw", `${slug}.png`);
    const card = getBossImage(boss, { state, event, order });
    const hasRaw = fs.existsSync(rawFile);
    const source = hasRaw ? rawFile : card.file;
    if (!source) {
        return { file: null, name: null, state };
    }

    try {
        fs.mkdirSync(thumbDir, { recursive: true });
        const pipeline = hasRaw
            ? sharp(rawFile)
            : sharp(source).extract(ICON_RECT);
        await pipeline
            .resize(THUMB_SIZE, THUMB_SIZE, { fit: "cover" })
            .png()
            .toFile(thumbFile);
        return { file: thumbFile, name: thumbName, state };
    } catch (error) {
        logger.warn({
            prefix: "BOSS",
            message: `vignette impossible pour ${slug} (${event}) : ${error.message}`,
        });
        return { file: source, name: path.basename(source), state };
    }
}

module.exports = { getBossImage, getBossThumbnail };
