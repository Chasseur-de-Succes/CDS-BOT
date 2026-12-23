#!/usr/bin/env node
/**
 * Outil de recherche des IDs Steam (tags et genres) pour remplir les indices
 * mensuels (`MessageClue` / `ClueField`).
 *
 * Usage :
 *   node tools/steam-tags.js search <terme>
 *       Cherche un tag dans la liste officielle française (429 tags) et
 *       affiche son `tagId`.
 *
 *   node tools/steam-tags.js game <appid>
 *       Affiche les genres et les tags (top 5 Steam) du jeu, avec leurs IDs.
 *
 *   node tools/steam-tags.js sql <appid> <idMsgClue>
 *       Génère les INSERT `ClueField` prêts à coller pour ce jeu.
 *
 * Rappel : dans `ClueField`, `type` vaut `genre` ou `tag` et `value` doit
 * contenir l'ID numérique Steam (genre id / tagId), pas le libellé.
 */

const TAGS_URL = "https://store.steampowered.com/tagdata/populartags/french";
const DETAILS_URL =
    "https://store.steampowered.com/api/appdetails?appids={appid}&l=french&cc=FR";
const STEAMHUNTERS_URL = "https://steamhunters.com/api/apps/{appid}";

let tagCache = null;

async function fetchFrenchTags() {
    if (tagCache) return tagCache;
    const res = await fetch(TAGS_URL);
    if (!res.ok) throw new Error(`tags Steam: HTTP ${res.status}`);
    tagCache = await res.json();
    return tagCache;
}

async function fetchGame(appid) {
    const res = await fetch(DETAILS_URL.replace("{appid}", appid));
    if (!res.ok) throw new Error(`appdetails: HTTP ${res.status}`);
    const json = await res.json();
    const data = json?.[String(appid)]?.data;
    if (!data) throw new Error(`appid ${appid} introuvable`);

    let tags = [];
    try {
        const hunt = await fetch(STEAMHUNTERS_URL.replace("{appid}", appid));
        if (hunt.ok) {
            const json = await hunt.json();
            const raw = json?.tags ?? [];
            tags = raw.map((tag) => ({
                id: Number(tag.tagId),
                name: tag.name,
            }));
        }
    } catch {
        // Les tags sont optionnels : on garde au moins les genres.
    }

    return {
        appid: Number(appid),
        name: data.name,
        genres: (data.genres ?? []).map((genre) => ({
            id: Number(genre.id),
            name: genre.description,
        })),
        tags,
    };
}

/** Traduit un tag anglais en libellé français quand l'ID est connu. */
function frenchName(tagId, fallback, frenchTags) {
    return (
        frenchTags.find((tag) => Number(tag.tagid) === tagId)?.name ?? fallback
    );
}

function sqlEscape(value) {
    return String(value).replace(/'/g, "''");
}

async function main() {
    const [command, ...args] = process.argv.slice(2);

    if (command === "search") {
        const term = (args.join(" ") ?? "").toLowerCase();
        if (!term) {
            console.error("Usage : node tools/steam-tags.js search <terme>");
            process.exit(1);
        }
        const tags = await fetchFrenchTags();
        const matches = tags.filter((tag) =>
            tag.name.toLowerCase().includes(term),
        );
        if (matches.length === 0) {
            console.log(`Aucun tag ne contient « ${term} ».`);
            return;
        }
        for (const tag of matches) {
            console.log(`${String(tag.tagid).padStart(6)}  ${tag.name}`);
        }
        return;
    }

    if (command === "game") {
        const appid = Number(args[0]);
        if (!Number.isFinite(appid)) {
            console.error("Usage : node tools/steam-tags.js game <appid>");
            process.exit(1);
        }
        const [game, frenchTags] = await Promise.all([
            fetchGame(appid),
            fetchFrenchTags(),
        ]);
        console.log(`${game.name} (${game.appid})\n`);
        console.log("Genres (ClueField.type = genre) :");
        for (const genre of game.genres) {
            console.log(`  ${String(genre.id).padStart(4)}  ${genre.name}`);
        }
        console.log("\nTags (ClueField.type = tag) :");
        for (const tag of game.tags) {
            const fr = frenchName(tag.id, tag.name, frenchTags);
            console.log(`  ${String(tag.id).padStart(6)}  ${fr} (${tag.name})`);
        }
        return;
    }

    if (command === "sql") {
        const appid = Number(args[0]);
        const idMsgClue = Number(args[1]);
        if (!Number.isFinite(appid) || !Number.isFinite(idMsgClue)) {
            console.error(
                "Usage : node tools/steam-tags.js sql <appid> <idMsgClue>",
            );
            process.exit(1);
        }
        const [game, frenchTags] = await Promise.all([
            fetchGame(appid),
            fetchFrenchTags(),
        ]);
        console.log(`-- ${game.name} (${game.appid})`);
        for (const genre of game.genres) {
            console.log(
                `INSERT INTO "ClueField" ("idMsgClue", type, name, value, found) VALUES (${idMsgClue}, 'genre', '${sqlEscape(genre.name)}', ${genre.id}, false);`,
            );
        }
        for (const tag of game.tags) {
            const fr = frenchName(tag.id, tag.name, frenchTags);
            console.log(
                `INSERT INTO "ClueField" ("idMsgClue", type, name, value, found) VALUES (${idMsgClue}, 'tag', '${sqlEscape(fr)}', ${tag.id}, false);`,
            );
        }
        return;
    }

    console.log(
        [
            "Usage :",
            "  node tools/steam-tags.js search <terme>",
            "  node tools/steam-tags.js game <appid>",
            "  node tools/steam-tags.js sql <appid> <idMsgClue>",
        ].join("\n"),
    );
}

main().catch((err) => {
    console.error(err.message);
    process.exit(1);
});
