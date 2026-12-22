/**
 * Helpers de combat communs à la Tour et au Trou.
 */

function normalize(value) {
    return String(value ?? "").toLowerCase();
}

function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function toList(value) {
    if (Array.isArray(value)) return value;
    if (value == null) return [];
    return String(value)
        .split(/[,|]/)
        .map((item) => item.trim())
        .filter(Boolean);
}

function parseJson(value) {
    if (typeof value !== "string") {
        return value && typeof value === "object" ? value : null;
    }
    const trimmed = value.trim();
    if (!trimmed.startsWith("{")) return null;
    try {
        return JSON.parse(trimmed);
    } catch {
        return null;
    }
}

function matchesWord(text, words) {
    if (!text || !words) return false;
    const list = toList(words);
    const normalized = normalize(text);
    return list.some((word) => {
        const normalizedWord = normalize(word);
        if (!normalizedWord) return false;
        return new RegExp(`\\b${escapeRegExp(normalizedWord)}\\b`, "i").test(
            normalized,
        );
    });
}

function includesTag(tags, tagId) {
    const id = Number(tagId);
    return (tags ?? []).some((tag) => Number(tag.tagId) === id);
}

function includesGenre(genres, genreId) {
    const id = Number(genreId);
    return (genres ?? []).some((genre) => Number(genre.id) === id);
}

function computeDamage({
    base,
    bonus = 0,
    weaknessMatch = false,
    criticalBonus = 2,
    multiplier = 1,
}) {
    // `process.env.*` renvoie toujours une string : sans coercion explicite,
    // `"1" + 0 + 2` donne `"102"` (concaténation) au lieu de 3.
    return (
        (Number(base) +
            Number(bonus) +
            (weaknessMatch ? Number(criticalBonus) : 0)) *
        Number(multiplier)
    );
}

function matchesWeakness({
    weaknessType,
    weaknessValue,
    metadata,
    achievementMetadata,
}) {
    if (!weaknessType || !metadata) return false;

    switch (weaknessType) {
        case "TAG":
            return toList(weaknessValue).some((tagId) =>
                includesTag(metadata.tags, tagId),
            );
        case "GENRE":
            return toList(weaknessValue).some((genreId) =>
                includesGenre(metadata.genres, genreId),
            );
        case "TITLE":
            return matchesWord(metadata.name, weaknessValue);
        case "PUBLISHER":
            return (metadata.publishers ?? []).some(
                (publisher) =>
                    normalize(publisher) === normalize(weaknessValue),
            );
        case "DEVELOPER":
            return (metadata.developers ?? []).some(
                (developer) =>
                    normalize(developer) === normalize(weaknessValue),
            );
        case "LANGUAGE":
            return (metadata.languages ?? []).some(
                (language) => normalize(language) === normalize(weaknessValue),
            );
        case "RARE_ACHIEVEMENT":
            return !!achievementMetadata?.hasRareAchievement;
        case "SUCCESS_COUNT":
            return (metadata.achievementsTotal ?? 0) >= Number(weaknessValue);
        case "METACRITIC":
            return (metadata.metacritic ?? 0) >= Number(weaknessValue);
        case "DECADE": {
            const year = metadata.releaseYear;
            const decade = Number(weaknessValue);
            return (
                Number.isFinite(year) &&
                Number.isFinite(decade) &&
                year >= decade &&
                year < decade + 10
            );
        }
        case "ACHIEVEMENT":
            return matchesWord(
                (achievementMetadata?.achievementNames ?? []).join(" "),
                weaknessValue,
            );
        case "CATEGORY":
            return toList(weaknessValue).some((categoryId) =>
                (metadata.categories ?? []).some(
                    (category) => Number(category.id) === Number(categoryId),
                ),
            );
        default:
            return false;
    }
}

function matchesShieldCondition({
    shieldType,
    shieldValue,
    metadata,
    achievementMetadata,
    now = new Date(),
}) {
    if (!shieldType || !metadata) {
        return { matches: false, nextShieldValue: undefined };
    }

    switch (shieldType) {
        case "INDIE_COUNT":
            return {
                matches:
                    includesGenre(metadata.genres, 23) ||
                    includesTag(metadata.tags, 492),
            };
        case "PRE_2015_COUNT":
            return {
                matches:
                    metadata.releaseYear != null && metadata.releaseYear < 2015,
            };
        case "GENRE_COUNT":
            return {
                matches: toList(shieldValue).some((genreId) =>
                    includesGenre(metadata.genres, genreId),
                ),
            };
        case "TAG_COUNT":
            return {
                matches: toList(shieldValue).some((tagId) =>
                    includesTag(metadata.tags, tagId),
                ),
            };
        case "PUBLISHER_COUNT": {
            const publishers = metadata.publishers ?? [];
            if (publishers.length === 0) return { matches: false };
            if (!shieldValue) {
                return { matches: true, nextShieldValue: publishers[0] };
            }
            return {
                matches: publishers.some(
                    (publisher) =>
                        normalize(publisher) === normalize(shieldValue),
                ),
            };
        }
        case "DEVELOPER_COUNT": {
            const developers = metadata.developers ?? [];
            if (developers.length === 0) return { matches: false };
            if (!shieldValue) {
                return { matches: true, nextShieldValue: developers[0] };
            }
            return {
                matches: developers.some(
                    (developer) =>
                        normalize(developer) === normalize(shieldValue),
                ),
            };
        }
        case "LANGUAGE_COUNT":
            return {
                matches: (metadata.languages ?? []).some(
                    (language) =>
                        normalize(language) === normalize(shieldValue),
                ),
            };
        case "SUCCESS_COUNT":
            return {
                matches:
                    (metadata.achievementsTotal ?? 0) >= Number(shieldValue),
            };
        case "METACRITIC_COUNT":
            return {
                matches: (metadata.metacritic ?? 0) >= Number(shieldValue),
            };
        case "RARE_ACHIEVEMENT_COUNT":
            return { matches: !!achievementMetadata?.hasRareAchievement };
        case "TITLE_WORD_COUNT":
            return { matches: matchesWord(metadata.name, shieldValue) };
        case "DESCRIPTION_WORD_COUNT": {
            const config = parseJson(shieldValue);
            const words = config?.words ?? toList(shieldValue);
            const tagIds = config?.tagIds ?? [];
            const text = `${metadata.name} ${metadata.shortDescription}`;
            return {
                matches:
                    matchesWord(text, words) ||
                    tagIds.some((tagId) => includesTag(metadata.tags, tagId)),
            };
        }
        case "ACHIEVEMENT_WORD_COUNT":
            return {
                matches: matchesWord(
                    (achievementMetadata?.achievementNames ?? []).join(" "),
                    shieldValue,
                ),
            };
        case "ACHIEVEMENT_HOUR_COUNT": {
            const [start, end] = String(shieldValue).split("-").map(Number);
            const hours = (achievementMetadata?.playerAchievements ?? [])
                .filter(
                    (achievement) =>
                        achievement.achieved === 1 &&
                        achievement.unlocktime > 0,
                )
                .map((achievement) =>
                    new Date(achievement.unlocktime * 1000).getHours(),
                );
            const inRange = hours.some((hour) =>
                start <= end
                    ? hour >= start && hour <= end
                    : hour >= start || hour <= end,
            );
            return { matches: inRange };
        }
        case "CATEGORY_COUNT":
            return {
                matches: toList(shieldValue).some((categoryId) =>
                    (metadata.categories ?? []).some(
                        (category) =>
                            Number(category.id) === Number(categoryId),
                    ),
                ),
            };
        case "COMPLETION_DAY_COUNT":
            return { matches: matchesDay(now, shieldValue) };
        case "RELEASE_DAY_COUNT":
            return {
                matches: metadata.releaseDate
                    ? matchesDay(new Date(metadata.releaseDate), shieldValue)
                    : false,
            };
        default:
            return { matches: false };
    }
}

const DAYS = {
    SUNDAY: 0,
    MONDAY: 1,
    TUESDAY: 2,
    WEDNESDAY: 3,
    THURSDAY: 4,
    FRIDAY: 5,
    SATURDAY: 6,
};

function matchesDay(date, value) {
    if (!date || value == null) return false;
    const expected = DAYS[String(value).toUpperCase()];
    return expected != null && date.getDay() === expected;
}

/**
 * Fait avancer le bouclier collectif d'un boss si le jeu remplit sa condition.
 * Ne réduit jamais les dégâts du joueur : au seuil, renvoie juste les dégâts
 * bonus à appliquer au boss.
 */
async function applyShieldProgress({
    boss,
    shieldType,
    shieldValue,
    metadata,
    achievementMetadata,
    now = new Date(),
    // DEV uniquement : force la condition du bouclier pour tester sa
    // progression sans dépendre des métadonnées du jeu.
    forceMatch = false,
    // Incrément atomique fourni par le repository (Tour). Sans callback, on
    // garde l'ancien comportement pour les tests / usages hors DB.
    incrementShield = null,
}) {
    if (!boss?.shieldActive || !shieldType) {
        return {
            broke: false,
            matched: false,
            shieldCurrent: boss?.shieldCurrent ?? 0,
            shieldActive: !!boss?.shieldActive,
            breakDamage: 0,
        };
    }

    const { matches, nextShieldValue } = forceMatch
        ? { matches: true, nextShieldValue: undefined }
        : matchesShieldCondition({
              shieldType,
              shieldValue,
              metadata,
              achievementMetadata,
              now,
          });

    if (!matches) {
        return {
            broke: false,
            matched: false,
            shieldCurrent: boss.shieldCurrent ?? 0,
            shieldActive: true,
            breakDamage: 0,
        };
    }

    // Chemin normal en production : incrément atomique en base.
    if (typeof incrementShield === "function" && boss?.id) {
        const updated = await incrementShield(boss.id, { nextShieldValue });
        if (!updated) {
            // Un autre joueur a brisé le bouclier entre-temps.
            return {
                broke: false,
                matched: false,
                shieldCurrent: boss.shieldCurrent ?? 0,
                shieldActive: false,
                breakDamage: 0,
            };
        }

        boss.shieldCurrent = updated.shieldCurrent;
        boss.shieldActive = updated.shieldActive;
        if (updated.shieldValue !== undefined) {
            boss.shieldValue = updated.shieldValue;
        }

        return {
            broke: !updated.shieldActive,
            matched: true,
            shieldCurrent: updated.shieldCurrent,
            shieldActive: updated.shieldActive,
            breakDamage: updated.breakDamage,
        };
    }

    const threshold = boss.shieldThreshold ?? 0;
    const wasActive = boss.shieldActive;
    const shieldCurrent = Math.min((boss.shieldCurrent ?? 0) + 1, threshold);
    const shieldActive = shieldCurrent < threshold;
    const breakDamage =
        wasActive && !shieldActive
            ? Math.floor((boss.maxHp ?? 0) * (boss.shieldBreakPercent ?? 0.1))
            : 0;

    const patch = { shieldCurrent, shieldActive };
    if (nextShieldValue !== undefined && nextShieldValue !== boss.shieldValue) {
        patch.shieldValue = nextShieldValue;
    }

    await boss.$query().patch(patch);
    boss.shieldCurrent = shieldCurrent;
    boss.shieldActive = shieldActive;
    if (patch.shieldValue !== undefined) {
        boss.shieldValue = patch.shieldValue;
    }

    return {
        broke: wasActive && !shieldActive,
        matched: true,
        shieldCurrent,
        shieldActive,
        breakDamage,
    };
}

module.exports = {
    computeDamage,
    matchesWeakness,
    matchesShieldCondition,
    applyShieldProgress,
};
