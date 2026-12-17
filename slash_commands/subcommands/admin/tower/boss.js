const { EmbedBuilder, MessageFlags } = require("discord.js");
const { createError, createLogs } = require("../../../../util/envoiMsg");
const { TowerRepository } = require("../../../../repositories");

// Types réellement gérés par `util/events/tower/bossCombat.js`.
// Les autres types du plan (PLAYTIME, PRICE, DELISTED, BACKLOG, etc.) ne sont
// pas encore implémentés : on ne les propose pas pour éviter un `set` sans
// effet.
const WEAKNESS_TYPES = [
    "GENRE",
    "TAG",
    "PUBLISHER",
    "DEVELOPER",
    "DECADE",
    "LANGUAGE",
    "TITLE",
    "ACHIEVEMENT",
    "RARE_ACHIEVEMENT",
    "CATEGORY",
    "METACRITIC",
    "SUCCESS_COUNT",
];

const SHIELD_TYPES = [
    "INDIE_COUNT",
    "PRE_2015_COUNT",
    "GENRE_COUNT",
    "TAG_COUNT",
    "PUBLISHER_COUNT",
    "DEVELOPER_COUNT",
    "LANGUAGE_COUNT",
    "SUCCESS_COUNT",
    "METACRITIC_COUNT",
    "RARE_ACHIEVEMENT_COUNT",
    "TITLE_WORD_COUNT",
    "DESCRIPTION_WORD_COUNT",
    "ACHIEVEMENT_WORD_COUNT",
    "ACHIEVEMENT_HOUR_COUNT",
    "RELEASE_DAY_COUNT",
    "COMPLETION_DAY_COUNT",
    "CATEGORY_COUNT",
];

const INT_FIELDS = [
    "hp",
    "maxHp",
    "criticalBonus",
    "shieldThreshold",
    "shieldCurrent",
];
const FLOAT_FIELDS = ["shieldBreakPercent"];
const BOOL_FIELDS = ["shieldActive", "weaknessDiscovered", "shieldDiscovered"];
const STRING_FIELDS = [
    "weaknessType",
    "weaknessValue",
    "shieldType",
    "shieldValue",
];

const EDITABLE_FIELDS = [
    ...INT_FIELDS,
    ...FLOAT_FIELDS,
    ...BOOL_FIELDS,
    ...STRING_FIELDS,
];

function parseNullableString(value) {
    if (value == null) return null;
    const trimmed = value.trim();
    if (trimmed === "" || trimmed.toLowerCase() === "null") return null;
    return trimmed;
}

function parseBoolean(value) {
    const normalized = String(value).toLowerCase();
    if (["true", "1", "oui", "yes", "on"].includes(normalized)) return true;
    if (["false", "0", "non", "no", "off"].includes(normalized)) return false;
    return undefined;
}

function formatValue(value) {
    if (value == null) return "`null`";
    return `\`${value}\``;
}

function showBoss(interaction, towerBoss) {
    const embed = new EmbedBuilder()
        .setTitle(`🗼 ${towerBoss.name} (palier ${towerBoss.order + 1})`)
        .setColor("#fffb00")
        .addFields(
            { name: "HP", value: `${towerBoss.hp}`, inline: true },
            { name: "Max HP", value: `${towerBoss.maxHp}`, inline: true },
            {
                name: "Coup critique",
                value: `${towerBoss.criticalBonus ?? 2}`,
                inline: true,
            },
            {
                name: "Faiblesse",
                value: `${towerBoss.weaknessType ?? "aucune"}${
                    towerBoss.weaknessValue
                        ? ` (${towerBoss.weaknessValue})`
                        : ""
                }`,
            },
            {
                name: "Bouclier",
                value: `${towerBoss.shieldType ?? "aucun"}`,
            },
            {
                name: "Progression bouclier",
                value: `${towerBoss.shieldCurrent ?? 0}/${towerBoss.shieldThreshold ?? 0} — ${
                    towerBoss.shieldActive ? "actif" : "brisé"
                } (bris : ${towerBoss.shieldBreakPercent ?? 0.1})`,
            },
            {
                name: "Faiblesse découverte",
                value: towerBoss.weaknessDiscovered ? "oui" : "non",
                inline: true,
            },
            {
                name: "Bouclier découvert",
                value: towerBoss.shieldDiscovered ? "oui" : "non",
                inline: true,
            },
        );

    return interaction.reply({
        embeds: [embed],
        flags: MessageFlags.Ephemeral,
    });
}

async function setBoss(interaction, towerBoss, champ, valeur) {
    const oldValue = towerBoss[champ];
    let parsed;

    if (INT_FIELDS.includes(champ)) {
        parsed = Number(valeur);
        // `hp = 0` contournerait `killedBy`, la découverte et `endSeason` :
        // on laisse la mise à mort au flux de validation.
        const min = champ === "hp" ? 1 : 0;
        if (!Number.isInteger(parsed) || parsed < min) {
            return interaction.reply({
                embeds: [
                    createError(
                        champ === "hp"
                            ? "`hp` doit être un entier >= 1 : pour tuer le boss, utilise une validation de jeu."
                            : `\`${champ}\` doit être un entier positif ou nul.`,
                    ),
                ],
                flags: MessageFlags.Ephemeral,
            });
        }
    } else if (FLOAT_FIELDS.includes(champ)) {
        parsed = Number(valeur);
        if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1) {
            return interaction.reply({
                embeds: [
                    createError(
                        `\`${champ}\` doit être un nombre entre 0 et 1 (ex. 0.1 = 10 %).`,
                    ),
                ],
                flags: MessageFlags.Ephemeral,
            });
        }
    } else if (BOOL_FIELDS.includes(champ)) {
        parsed = parseBoolean(valeur);
        if (typeof parsed === "undefined") {
            return interaction.reply({
                embeds: [createError(`\`${champ}\` doit être un booléen.`)],
                flags: MessageFlags.Ephemeral,
            });
        }
    } else {
        parsed = parseNullableString(valeur);
        if (
            champ === "weaknessType" &&
            parsed &&
            !WEAKNESS_TYPES.includes(parsed)
        ) {
            return interaction.reply({
                embeds: [
                    createError(
                        `Type de faiblesse inconnu. Valeurs : ${WEAKNESS_TYPES.join(", ")}`,
                    ),
                ],
                flags: MessageFlags.Ephemeral,
            });
        }
        if (
            champ === "shieldType" &&
            parsed &&
            !SHIELD_TYPES.includes(parsed)
        ) {
            return interaction.reply({
                embeds: [
                    createError(
                        `Type de bouclier inconnu. Valeurs : ${SHIELD_TYPES.join(", ")}`,
                    ),
                ],
                flags: MessageFlags.Ephemeral,
            });
        }
    }

    // Cohérence HP
    const nextHp = champ === "hp" ? parsed : towerBoss.hp;
    const nextMaxHp = champ === "maxHp" ? parsed : towerBoss.maxHp;
    if (nextHp > nextMaxHp) {
        return interaction.reply({
            embeds: [
                createError(
                    `Impossible : hp (${nextHp}) > maxHp (${nextMaxHp}).`,
                ),
            ],
            flags: MessageFlags.Ephemeral,
        });
    }

    await TowerRepository.patchBoss(towerBoss.id, { [champ]: parsed });

    await createLogs(
        interaction.client,
        interaction.guildId,
        `🗼 ADMIN : boss modifié`,
        `${interaction.member} a modifié \`${champ}\` de **${towerBoss.name}** : ${formatValue(oldValue)} → ${formatValue(parsed)}`,
        "",
        "#DC8514",
    );

    const embed = new EmbedBuilder()
        .setTitle("Boss modifié")
        .setColor("#fffb00")
        .setDescription(
            `**${towerBoss.name}** — \`${champ}\` : ${formatValue(oldValue)} → ${formatValue(parsed)}`,
        );

    return interaction.reply({
        embeds: [embed],
        flags: MessageFlags.Ephemeral,
    });
}

async function boss(interaction, options) {
    const action = options.getString("action");
    const bossId = Number(options.getString("boss"));
    const currentTower = await TowerRepository.findCurrentSeason(
        interaction.guildId,
    );

    if (!Number.isInteger(bossId)) {
        return interaction.reply({
            embeds: [createError("Boss invalide.")],
            flags: MessageFlags.Ephemeral,
        });
    }

    if (!currentTower) {
        return interaction.reply({
            embeds: [createError("Aucune saison en cours.")],
            flags: MessageFlags.Ephemeral,
        });
    }

    const towerBoss = await TowerRepository.findBossById(bossId);
    if (
        !towerBoss ||
        towerBoss.towerId !== currentTower.id ||
        towerBoss.season !== currentTower.season
    ) {
        return interaction.reply({
            embeds: [createError("Boss introuvable pour la saison en cours.")],
            flags: MessageFlags.Ephemeral,
        });
    }

    if (action === "show") {
        return showBoss(interaction, towerBoss);
    }

    const champ = options.getString("champ");
    const valeur = options.getString("valeur");
    if (!champ || valeur == null) {
        return interaction.reply({
            embeds: [
                createError(
                    "Pour `set`, il faut renseigner `champ` et `valeur`.",
                ),
            ],
            flags: MessageFlags.Ephemeral,
        });
    }
    if (!EDITABLE_FIELDS.includes(champ)) {
        return interaction.reply({
            embeds: [
                createError(
                    `Champ non éditable. Valeurs : ${EDITABLE_FIELDS.join(", ")}`,
                ),
            ],
            flags: MessageFlags.Ephemeral,
        });
    }

    return setBoss(interaction, towerBoss, champ, valeur);
}

exports.boss = boss;
exports.EDITABLE_FIELDS = EDITABLE_FIELDS;
exports.parseBoolean = parseBoolean;
exports.parseNullableString = parseNullableString;
