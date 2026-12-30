const { createLogs } = require("../../../../util/envoiMsg");
const {
    TowerRepository,
    HoleRepository,
    EventFeedRepository,
} = require("../../../../repositories");
const { createEventFeed } = require("../../../../util/events/common/eventFeed");
const {
    Tower,
    TowerBoss,
    Hole,
    HoleBoss,
} = require("../../../../models/objection");
const TOWER_BOSSES = require("../../../../data/event/tower/bosses");
const HOLE_BOSSES = require("../../../../data/event/hole/bosses");

/**
 * Les valeurs de mécanique peuvent être des scalaires ou des objets
 * (ex. `{ words, tagIds }` pour `DESCRIPTION_WORD_COUNT`). On les stocke en
 * texte : JSON pour les objets, `String()` sinon.
 */
function serializeMechanicValue(value) {
    if (value == null) return null;
    return typeof value === "object" ? JSON.stringify(value) : String(value);
}

function buildTowerBosses(towerId, season, definitions) {
    return definitions.map((boss, index) => ({
        towerId,
        season,
        name: boss.name,
        hp: boss.hp,
        maxHp: boss.hp,
        hidden: false,
        order: boss.order ?? index,
        isDiscovered: false,
        slug: boss.slug ?? null,
        weaknessType: boss.weakness?.type ?? null,
        weaknessValue: serializeMechanicValue(boss.weakness?.value),
        criticalBonus: boss.criticalBonus ?? 2,
        shieldType: boss.shield?.type ?? null,
        shieldValue: serializeMechanicValue(boss.shield?.value),
        shieldThreshold: boss.shield?.threshold ?? 0,
        shieldCurrent: 0,
        shieldActive: !!boss.shield?.type,
        shieldBreakPercent: boss.shield?.breakPercent ?? 0.1,
        // Un boss sans mécanique n'a rien à découvrir : on le révèle d'emblée.
        weaknessDiscovered: !boss.weakness?.type,
        shieldDiscovered: !boss.shield?.type,
    }));
}

function buildHoleBosses(holeId, season, definitions) {
    return definitions.map((boss, index) => ({
        holeId,
        season,
        name: boss.name,
        slug: boss.slug ?? null,
        hp: boss.hp,
        maxHp: boss.hp,
        order: boss.order ?? index,
        isDiscovered: false,
        // Le boss du Trou n'a pas de mécanique à découvrir (saison 2).
        weaknessDiscovered: true,
        shieldDiscovered: true,
    }));
}

async function start(interaction) {
    const guildId = interaction.guildId;

    // La création du feed et l'envoi/épinglage peuvent dépasser les 3 s
    // accordées à une réponse d'interaction.
    await interaction.deferReply();

    // si une tour est déjà en cours, on skip
    const currentTower = await TowerRepository.findCurrentSeason(guildId);
    if (currentTower) {
        return await interaction.editReply({
            content: "Événement déjà commencé !",
        });
    }

    // La Tour et le Trou sont lancés ensemble : un Trou encore ouvert (Tour
    // terminée plus tôt) doit être fermé avant d'ouvrir une nouvelle saison,
    // sinon deux Trou `started` cohabitent et les validations divergent.
    const currentHole = await HoleRepository.findCurrentSeason(guildId);
    if (currentHole) {
        return await interaction.editReply({
            content: `Le Trou de la saison ${currentHole.season} est encore ouvert. Termine-le (ou utilise \`/admin tower stop\`) avant de démarrer une nouvelle saison.`,
        });
    }

    logger.info(".. lancement event tower");

    // nouvelle saison = dernière saison connue + 1 (0 si aucune)
    const latestTower = await TowerRepository.findLatestByGuildId(guildId);
    let season = latestTower ? latestTower.season + 1 : 0;

    // sur une base neuve, on démarre directement sur la plus ancienne saison réellement définie.
    if (!latestTower) {
        const definedSeasons = Object.keys(TOWER_BOSSES)
            .map(Number)
            .filter((s) => Array.isArray(HOLE_BOSSES[s]))
            .sort((a, b) => a - b);

        if (definedSeasons.length > 0) {
            logger.warn(
                `.. aucune saison en base, démarrage sur la saison ${definedSeasons[0]}`,
            );
            season = definedSeasons[0];
        }
    }

    // Définitions des boss de la saison
    const towerBosses = TOWER_BOSSES[season];
    const holeBosses = HOLE_BOSSES[season];
    if (!Array.isArray(towerBosses) || towerBosses.length === 0) {
        return await interaction.editReply({
            content: `Aucune définition de boss Tour pour la saison ${season}.. impossible de démarrer.`,
        });
    }
    if (!Array.isArray(holeBosses) || holeBosses.length === 0) {
        return await interaction.editReply({
            content: `Aucune définition de boss Trou pour la saison ${season}.. impossible de démarrer.`,
        });
    }

    // Création des deux événements dans une transaction
    await Tower.transaction(async (trx) => {
        const tower = await Tower.query(trx).insert({
            guildId,
            season,
            start: new Date(),
            started: true,
            finished: false,
        });

        await TowerBoss.query(trx).insert(
            buildTowerBosses(tower.id, season, towerBosses),
        );

        const hole = await Hole.query(trx).insert({
            guildId,
            season,
            start: new Date(),
            started: true,
            finished: false,
            currentDepth: 0,
        });

        await HoleBoss.query(trx).insert(
            buildHoleBosses(hole.id, season, holeBosses),
        );
    });

    // Logs
    await createLogs(
        interaction.client,
        guildId,
        `🗼 TOWER : Saison ${season} commencée ✅`,
        `Évènement commencé par ${interaction.member} !`,
        "",
        "#DC8514",
    );
    await createLogs(
        interaction.client,
        guildId,
        `🕳️ TROU : Saison ${season} commencée ✅`,
        `Évènement commencé par ${interaction.member} !`,
        "",
        "#6B4F2A",
    );

    // Feed épinglé de la saison (il contient aussi l'intro) : journal vierge.
    // Le feed de la saison précédente est supprimé pour n'en garder qu'un seul.
    await EventFeedRepository.clearSeason(guildId, season);
    await createEventFeed(
        interaction.client,
        guildId,
        season,
        latestTower?.feedMsgId ?? null,
    );

    return await interaction.editReply({ content: "Événement commencé !" });
}

exports.start = start;
exports.buildTowerBosses = buildTowerBosses;
exports.buildHoleBosses = buildHoleBosses;
