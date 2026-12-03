const BaseRepository = require("./BaseRepository");
const { Job } = require("../models/objection");

class JobRepository extends BaseRepository {
    constructor() {
        super(Job);
    }

    findByName(name) {
        return this.Model.query().where("name", name);
    }

    findPending() {
        return this.Model.query().where("pending", true);
    }

    /**
     * Jobs à nettoyer :
     * - les jobs terminés (`pending = false`) ;
     * - les jobs encore pending mais dont l'heure est dépassée depuis plus de
     *   `graceMinutes`, pour éviter de supprimer un rappel qui vient de tomber
     *   (ex. rappel de 00:00 pendant le nettoyage de minuit).
     */
    findObsolete(graceMinutes = 60) {
        const threshold = new Date(Date.now() - graceMinutes * 60 * 1000);

        return this.Model.query().where((builder) => {
            builder.where("pending", false).orWhere((sub) => {
                sub.where("pending", true).where("when", "<", threshold);
            });
        });
    }
}

module.exports = new JobRepository();
