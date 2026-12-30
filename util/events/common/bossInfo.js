/**
 * Champs d'embed décrivant les mécaniques d'un boss (faiblesse, bouclier).
 *
 * Partagé par `/tower info-boss` et par le feed de l'événement, pour que les
 * deux affichent exactement la même chose — notamment le masquage `???` tant
 * que la mécanique n'a pas été découverte collectivement.
 *
 * Les types techniques (`PUBLISHER_COUNT`, `ACHIEVEMENT_HOUR_COUNT`, …) sont
 * traduits en libellés lisibles, avec la valeur associée quand elle existe
 * (nom de l'éditeur, plage horaire, note Metacritic, mots-clés, etc.).
 */

// Quelques tags Steam utilisés par les boss de la saison 2.
const KNOWN_TAGS = {
    1637: "Chiens",
    1685: "Co-op",
    3841: "Local Co-Op",
    17894: "Chats",
};

const DAYS_FR = {
    SUNDAY: "dimanche",
    MONDAY: "lundi",
    TUESDAY: "mardi",
    WEDNESDAY: "mercredi",
    THURSDAY: "jeudi",
    FRIDAY: "vendredi",
    SATURDAY: "samedi",
};

function parseList(value) {
    if (Array.isArray(value)) return value.map(String);
    if (value == null) return [];
    return String(value)
        .split(/[,|]/)
        .map((item) => item.trim())
        .filter(Boolean);
}

function parseJson(value) {
    if (typeof value !== "string") return null;
    const trimmed = value.trim();
    if (!trimmed.startsWith("{")) return null;
    try {
        return JSON.parse(trimmed);
    } catch {
        return null;
    }
}

function formatWords(value, max = 3) {
    const words = parseList(value);
    if (words.length === 0) return "";
    const shown = words
        .slice(0, max)
        .map((word) => `« ${word} »`)
        .join(", ");
    return words.length > max ? `${shown}…` : shown;
}

function formatTags(value) {
    const tags = parseList(value);
    if (tags.length === 0) return "";
    return tags.map((tag) => KNOWN_TAGS[Number(tag)] ?? `#${tag}`).join(", ");
}

function formatHourRange(value) {
    const [start, end] = String(value ?? "")
        .split("-")
        .map(Number);
    if (!Number.isFinite(start) || !Number.isFinite(end)) return "";
    return `entre ${start} h et ${end} h`;
}

function formatDay(value) {
    return DAYS_FR[String(value ?? "").toUpperCase()] ?? String(value ?? "");
}

function formatWeakness(type, value) {
    switch (type) {
        case "TAG":
            return `Tag Steam : **${formatTags(value)}**`;
        case "GENRE":
            return `Genre Steam : **${formatTags(value)}**`;
        case "PUBLISHER":
            return `Éditeur : **${value}**`;
        case "DEVELOPER":
            return `Développeur : **${value}**`;
        case "TITLE":
            return `Titre contenant ${formatWords(value)}`;
        case "LANGUAGE":
            return `Langue : **${value}**`;
        case "DECADE":
            return `Sorti dans les années ${value}`;
        case "RARE_ACHIEVEMENT":
            return "Au moins un succès rare (< 1 %)";
        case "SUCCESS_COUNT":
            return `${value} succès ou plus`;
        case "METACRITIC":
            return `Note Metacritic ≥ ${value}`;
        case "CATEGORY":
            return `Catégorie Steam : **${formatTags(value)}**`;
        case "ACHIEVEMENT":
            return `Succès contenant ${formatWords(value)}`;
        default:
            return value ? `${type} : ${value}` : type;
    }
}

function formatShield(type, value) {
    switch (type) {
        case "PUBLISHER_COUNT":
            return `Éditeur commun : ${
                value ? `**${value}**` : "le premier éditeur validé"
            }`;
        case "DEVELOPER_COUNT":
            return `Développeur commun : ${
                value ? `**${value}**` : "le premier développeur validé"
            }`;
        case "ACHIEVEMENT_HOUR_COUNT":
            return `Succès débloqués ${formatHourRange(value)}`;
        case "METACRITIC_COUNT":
            return `Jeux notés ${value}+ sur Metacritic`;
        case "SUCCESS_COUNT":
            return `${value} succès ou plus`;
        case "RARE_ACHIEVEMENT_COUNT":
            return "Succès rare (< 1 %)";
        case "TITLE_WORD_COUNT":
            return `Titre contenant ${formatWords(value)}`;
        case "ACHIEVEMENT_WORD_COUNT":
            return `Succès contenant ${formatWords(value)}`;
        case "DESCRIPTION_WORD_COUNT": {
            const config = parseJson(value);
            if (config) {
                const words = formatWords(config.words ?? []);
                const tags = formatTags(config.tagIds ?? []);
                if (words && tags) return `Description : ${words} ou ${tags}`;
                if (words) return `Description contenant ${words}`;
                if (tags) return `Description taguée ${tags}`;
                return "Description du jeu";
            }
            return `Description contenant ${formatWords(value)}`;
        }
        case "GENRE_COUNT":
            return `Genre Steam : **${formatTags(value)}**`;
        case "TAG_COUNT":
            return `Tag Steam : **${formatTags(value)}**`;
        case "CATEGORY_COUNT":
            return `Catégorie Steam : **${formatTags(value)}**`;
        case "LANGUAGE_COUNT":
            return `Langue : **${value}**`;
        case "INDIE_COUNT":
            return "Jeu indépendant";
        case "PRE_2015_COUNT":
            return "Sorti avant 2015";
        case "COMPLETION_DAY_COUNT":
            return `Terminé un ${formatDay(value)}`;
        case "RELEASE_DAY_COUNT":
            return `Sorti un ${formatDay(value)}`;
        default:
            return value ? `${type} : ${value}` : type;
    }
}

/**
 * Construit les champs « Faiblesse » et « Bouclier » d'un boss.
 *
 * Une mécanique est révélée si elle a été découverte collectivement ou si le
 * boss est mort (un boss vaincu ne cache plus rien).
 *
 * @param {object} boss instance TowerBoss (peut aussi servir pour un HoleBoss)
 * @returns {Array<{name: string, value: string, inline: boolean}>}
 */
function buildBossInfoFields(boss) {
    const fields = [];
    if (!boss) return fields;

    const bossDead = Number(boss.hp) <= 0;

    if (boss.weaknessType) {
        const revealed = boss.weaknessDiscovered || bossDead;
        fields.push({
            name: "Faiblesse",
            value: revealed
                ? formatWeakness(boss.weaknessType, boss.weaknessValue)
                : "`???`",
            inline: true,
        });
    }

    if (boss.shieldType) {
        const revealed = boss.shieldDiscovered || bossDead;
        if (!revealed) {
            fields.push({
                name: "Bouclier",
                value: "`? / ?`",
                inline: true,
            });
        } else {
            const progress = `${boss.shieldCurrent ?? 0}/${
                boss.shieldThreshold ?? 0
            }`;
            const status = boss.shieldActive ? "actif" : "brisé";
            fields.push({
                name: "Bouclier",
                value: `${formatShield(
                    boss.shieldType,
                    boss.shieldValue,
                )}\n\`${progress}\` - ${status}`,
                inline: true,
            });
        }
    }

    return fields;
}

module.exports = {
    buildBossInfoFields,
    formatWeakness,
    formatShield,
};
