#!/usr/bin/env node
/**
 * Remplit (ou met à jour) les indices mensuels dans la base à partir de
 * `data/event/tower/monthlyClues.js`.
 *
 * Idempotent :
 * - `MessageClue` : une ligne par mois (créée si absente, description mise à jour) ;
 * - `ClueField` : upsert par (mois, type, value), `found` est conservé ;
 * - `Tower.msgClueId` : relié à l'indice du mois courant pour les saisons
 *   démarrées.
 *
 * Usage (dans le conteneur, qui voit la base) :
 *   node tools/seed-clues.js             # applique
 *   node tools/seed-clues.js --dry-run   # affiche sans écrire
 *   node tools/seed-clues.js --prune     # supprime les champs absents du fichier
 *
 * Hors conteneur, `DATABASE_URL` doit pointer vers un hôte accessible
 * (`localhost` et non `postgres`).
 */

require("dotenv").config();

const Knex = require("knex");
const { Model } = require("objection");
const moment = require("moment-timezone");

const knex = Knex(require("../knexfile"));
Model.knex(knex);

const { MessageClue, ClueField, Tower, Hole } = require("../models/objection");
const { MONTHLY_CLUES } = require("../data/event/tower/monthlyClues");

const DRY_RUN = process.argv.includes("--dry-run");
const PRUNE = process.argv.includes("--prune");
const TZ = "Europe/Paris";

function log(...args) {
    console.log(...args);
}

async function seedMonth(monthIndex, definition) {
    const month = Number(monthIndex);
    let clue = await MessageClue.query().where("month", month).first();

    if (!clue) {
        log(`  + MessageClue ${month} (${definition.theme}) à créer`);
        if (!DRY_RUN) {
            clue = await MessageClue.query().insertAndFetch({
                month,
                idMsg: null,
                description: definition.description,
            });
        }
    } else if (clue.description !== definition.description) {
        log(
            `  ~ MessageClue ${month} (${definition.theme}) description mise à jour`,
        );
        if (!DRY_RUN) {
            await MessageClue.query()
                .findById(clue.id)
                .patch({ description: definition.description });
        }
    }

    const existing = clue
        ? await ClueField.query().where("idMsgClue", clue.id)
        : [];
    const byKey = new Map(
        existing.map((field) => [`${field.type}:${field.value}`, field]),
    );

    for (const field of definition.fields) {
        const key = `${field.type}:${field.value}`;
        const current = byKey.get(key);
        if (!current) {
            log(`    + ${field.type} ${field.name} (${field.value})`);
            if (!DRY_RUN) {
                await ClueField.query().insert({
                    idMsgClue: clue.id,
                    type: field.type,
                    name: field.name,
                    value: field.value,
                    found: false,
                });
            }
        } else if (current.name !== field.name) {
            log(
                `    ~ ${field.type} ${field.value} : « ${current.name} » → « ${field.name} »`,
            );
            if (!DRY_RUN) {
                await ClueField.query()
                    .findById(current.id)
                    .patch({ name: field.name });
            }
        }
        byKey.delete(key);
    }

    if (PRUNE && byKey.size > 0) {
        for (const stale of byKey.values()) {
            log(`    - ${stale.type} ${stale.name} (${stale.value})`);
            if (!DRY_RUN) {
                await ClueField.query().deleteById(stale.id);
            }
        }
    }

    return clue;
}

async function linkCurrentMonth() {
    const monthIndex = moment().tz(TZ).month();
    const clue = await MessageClue.query().where("month", monthIndex).first();
    if (!clue) {
        log(`Aucun indice pour le mois courant (${monthIndex}).`);
        return;
    }

    // Une Tour terminée continue de porter l'indice du Trou tant que ce
    // dernier est ouvert : on relie donc aussi ces saisons.
    const startedHoles = await Hole.query().where("started", true);
    const openSeasons = new Set(
        startedHoles.map((hole) => `${hole.guildId}:${hole.season}`),
    );
    const towers = await Tower.query();
    const toLink = towers.filter(
        (tower) =>
            (tower.started ||
                openSeasons.has(`${tower.guildId}:${tower.season}`)) &&
            tower.msgClueId !== clue.id,
    );
    if (toLink.length === 0) {
        log(`Feed déjà relié à l'indice du mois ${monthIndex}.`);
        return;
    }

    log(
        `Liaison de ${toLink.length} saison(s) (Tour en cours ou Trou ouvert) à l'indice ${monthIndex} (MessageClue ${clue.id}).`,
    );
    if (!DRY_RUN) {
        await Tower.query()
            .whereIn(
                "id",
                toLink.map((tower) => tower.id),
            )
            .patch({ msgClueId: clue.id });
    }
}

async function main() {
    log(
        `${DRY_RUN ? "[dry-run] " : ""}Remplissage des ${Object.keys(MONTHLY_CLUES).length} indices mensuels`,
    );
    for (const [monthIndex, definition] of Object.entries(MONTHLY_CLUES)) {
        log(`Mois ${monthIndex} : ${definition.theme}`);
        await seedMonth(monthIndex, definition);
    }
    await linkCurrentMonth();
    log(DRY_RUN ? "Dry-run terminé, rien n'a été écrit." : "Terminé.");
}

main()
    .catch((err) => {
        console.error(err);
        process.exitCode = 1;
    })
    .finally(() => knex.destroy());
