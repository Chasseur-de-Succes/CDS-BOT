/**
 * Indices mensuels de l'événement Tour/Trou.
 *
 * Chaque entrée décrit un mois (index 0 = janvier, comme `moment().month()`
 * et `MessageClue.month`) :
 * - `theme` : repère interne, non stocké en base ;
 * - `description` : texte affiché dans l'embed `🏷️ Indice`. Le mois est déjà
 *   dans le titre de l'embed, le texte ne contient donc que le titre du
 *   chapitre et l'ambiance ;
 * - `fields` : champs à découvrir. `type` vaut `tag` ou `genre`, `value` est
 *   l'ID numérique Steam.
 *
 * Règle importante : les tags ne sont lus que dans le **top 5** Steam d'un jeu
 * (SteamHunters), alors que les genres sont lus dans la liste complète. Quand
 * le mot est aussi un genre Steam, on le déclare donc en `genre`.
 *
 * Les IDs viennent de `https://store.steampowered.com/tagdata/populartags/french`
 * et peuvent être retrouvés avec `node tools/steam-tags.js`.
 */

const MONTHLY_CLUES = {
    0: {
        theme: "Hiver",
        description: `**La salle du dernier souffle**

La porte se referme derrière vous. Un vent glacial traverse cette pièce délabrée. Quelques planches, des boîtes de conserve et du matériel abandonné jonchent le sol. Sur un écran, une silhouette tente de maintenir un feu allumé tandis que le monde autour d'elle semble vouloir sa disparition.

Aucun allié à l'horizon. Aucune aide à attendre. Seulement des ressources à trouver et un environnement qui ne pardonne aucune erreur.

Sur le mur, une phrase a été gravée à même le béton :

*"Celui qui tient jusqu'au matin mérite peut-être de voir le jour suivant."*`,
        fields: [
            { type: "tag", name: "Jeu solo", value: 4182 },
            { type: "tag", name: "Survie", value: 1662 },
            { type: "tag", name: "Atmosphère", value: 4166 },
        ],
    },
    1: {
        theme: "Saint-Valentin",
        description: `**Les cœurs corrompus**

La pièce est décorée de roses, de petits cœurs et de messages doux. Pourtant, quelque chose vous met mal à l'aise. Sur les écrans, des personnages semblent vivre des histoires différentes selon les paroles qu'on leur adresse.

Un simple message peut rapprocher deux êtres ou les séparer à jamais. Certains semblent cacher leurs véritables intentions derrière de beaux discours.

Sur un terminal, trois fins différentes sont affichées pour une même histoire.

*"Attention à ce que vous promettez. Ici, les mots ont des conséquences."*`,
        fields: [
            { type: "tag", name: "Romantique", value: 4947 },
            { type: "tag", name: "Scénario riche", value: 1742 },
            { type: "tag", name: "Choix multiples", value: 6426 },
        ],
    },
    2: {
        theme: "Printemps",
        description: `**Le monde oublié**

Vous découvrez une immense pièce dont les murs ont disparu sous une végétation luxuriante. Des arbres poussent au milieu des machines, des cours d'eau serpentent entre les racines et des sentiers s'enfoncent dans une brume légère.

Aucun panneau ne vous indique la direction à prendre. Aucun chronomètre ne vous presse. Pourtant, chaque recoin semble dissimuler quelque chose que personne n'a encore découvert.

Un vieux terminal fonctionne encore :

*"Certains cherchent la sortie. D'autres préfèrent voir ce qu'il y a derrière la prochaine colline."*`,
        fields: [
            { type: "tag", name: "Exploration", value: 3834 },
            { type: "tag", name: "Nature", value: 30358 },
            { type: "tag", name: "Détente", value: 1654 },
        ],
    },
    3: {
        theme: "Pâques",
        description: `**Les fragments du lapin**

Vous entrez dans une pièce remplie de petits mécanismes, de blocs suspendus et de passages qui semblent défier les lois de la gravité. Des formes étranges se cachent dans le décor et de minuscules créatures bondissent d'une plateforme à l'autre.

Au centre, un lapin mécanique tient une clé dans ses pattes. Pour l'atteindre, il faudra comprendre le fonctionnement de la pièce et franchir quelques obstacles.

Mais attention : certaines plateformes disparaissent dès qu'on pose le pied dessus.

Une inscription apparaît :

*"Ce qui semble simple à première vue ne l'est pas toujours une fois qu'on y joue."*`,
        fields: [
            { type: "tag", name: "Mignon", value: 4726 },
            { type: "tag", name: "Casse-tête", value: 1664 },
            { type: "tag", name: "Plateforme", value: 1625 },
        ],
    },
    4: {
        theme: "Star Wars Day",
        description: `**Le signal venu d'ailleurs**

Un grondement sourd résonne derrière la porte. Vous pénétrez dans une salle où le plafond semble avoir été remplacé par un ciel étoilé. Des machines inconnues projettent des cartes de galaxies et des appareils métalliques filent entre des astres lointains.

Une alarme retentit. Des lumières rouges s'allument et une silhouette prend les commandes d'un engin volant.

Sur son écran, une cible est verrouillée. Une explosion illumine soudain toute la pièce.

Un message s'affiche :

*"Une guerre ancienne se joue encore quelque part. Mais les règles ont peut-être changé."*`,
        fields: [
            { type: "tag", name: "Science-fiction", value: 3942 },
            { type: "tag", name: "Espace", value: 1755 },
            { type: "genre", name: "Action", value: 1 },
        ],
    },
    5: {
        theme: "Jeux entre amis",
        description: `**Les règles de la partie**

Des rires et des cris vous parviennent avant même d'ouvrir la porte. À l'intérieur, plusieurs postes sont occupés. Certains joueurs se font face, d'autres semblent coordonner leurs mouvements.

Au mur, un tableau affiche des scores qui changent constamment. Une équipe mène, puis se fait dépasser. Un joueur tombe, un autre vient le relever.

Plus loin, un terrain et un ballon occupent un écran entier : ici, la compétition se joue aussi avec les pieds.

Pourtant, une place reste toujours occupée, même lorsque son propriétaire semble absent.

Sur le tableau, une phrase clignote :

*"Seul, on peut gagner une manche. Mais à plusieurs, on peut peut-être battre le système."*`,
        fields: [
            { type: "tag", name: "Multijoueur", value: 3859 },
            { type: "tag", name: "Coop", value: 1685 },
            { type: "genre", name: "Sport", value: 18 },
        ],
    },
    6: {
        theme: "Vacances",
        description: `**La route des mirages**

La salle semble ne jamais avoir de fin. Une route traverse des paysages changeants : montagnes, plaines, villages et tunnels. Des véhicules passent à toute allure, disparaissent à l'horizon puis réapparaissent ailleurs.

Au loin, une silhouette semble vous attendre. Mais dès que vous approchez, elle s'éloigne.

Sur le tableau de bord d'un véhicule abandonné, vous trouvez une carte sans destination indiquée et un compteur bloqué sur une vitesse absurde.

*"Le chemin le plus court n'est pas toujours celui qui mène quelque part."*`,
        fields: [
            { type: "tag", name: "Monde ouvert", value: 1695 },
            { type: "genre", name: "Aventure", value: 25 },
            { type: "genre", name: "Course", value: 9 },
        ],
    },
    7: {
        theme: "Détente estivale",
        description: `**Les machines à rire**

Une lumière clignotante attire votre attention. La salle ressemble à un endroit où l'on viendrait oublier ses soucis. Des machines étranges, des personnages absurdes et des sons électroniques se mélangent dans un joyeux désordre.

Sur les écrans, les règles semblent changer à chaque partie. Certains jeux ne durent que quelques secondes, d'autres déclenchent des situations si ridicules qu'il est difficile de garder son sérieux.

Un ticket sort d'une borne :

*"Pas besoin d'être le meilleur pour s'amuser. Enfin... sauf si quelqu'un a truqué le score."*`,
        fields: [
            { type: "genre", name: "Casual", value: 4 },
            { type: "tag", name: "Comédie", value: 1719 },
            { type: "tag", name: "Humour", value: 4136 },
        ],
    },
    8: {
        theme: "Rentrée",
        description: `**Le bureau des maîtres du jeu**

La porte s'ouvre sur une salle ordonnée, presque trop propre pour cet endroit. Des plans couvrent les murs. Des chiffres défilent sur plusieurs écrans et des maquettes représentent des villes entières.

Un individu observe le tout depuis son bureau. Il déplace quelques éléments, réorganise ses ressources et semble prévoir chaque événement avant qu'il ne se produise.

Sur une étagère, une fiche de personnage couverte de statistiques attend encore d'être incarnée : niveau, expérience, quête en cours. Ici, on ne se contente pas de planifier, on joue aussi un rôle.

Sur son écran, une fenêtre est restée ouverte :

*"Ressources : illimitées"*

Il la ferme aussitôt.

*"Tout est une question de préparation. Le hasard n'a rien à faire ici."*`,
        fields: [
            { type: "genre", name: "Simulation", value: 28 },
            { type: "genre", name: "Stratégie", value: 2 },
            { type: "genre", name: "RPG", value: 3 },
        ],
    },
    9: {
        theme: "Halloween",
        description: `**Ce qui rôde derrière vous**

Le couloir est plongé dans le noir. Vos pas résonnent, mais un autre bruit semble leur répondre. Une porte grince au loin. Une ombre passe devant une fenêtre, puis plus rien.

Sur un écran de surveillance, vous apercevez une pièce identique à celle dans laquelle vous vous trouvez. Une silhouette y avance lentement, une lampe à la main. Elle traîne les pieds et penche la tête d'une façon qui n'a rien d'humain. Un gémissement sourd traverse le haut-parleur. Derrière elle, d'autres silhouettes sortent de l'ombre, guidées par le moindre bruit.

Vous remarquez alors un détail troublant : sur l'écran, la silhouette s'est arrêtée.

Elle semble vous regarder.

*"Vous pouvez fermer les yeux. Cela ne signifie pas que ce qui vous observe disparaîtra."*`,
        fields: [
            { type: "tag", name: "Horreur", value: 1667 },
            { type: "tag", name: "Zombies", value: 1659 },
            { type: "tag", name: "Mystère", value: 5716 },
        ],
    },
    10: {
        theme: "Combat",
        description: `**La dernière ligne de défense**

Des impacts recouvrent les murs. Des barricades ont été dressées et des douilles jonchent le sol. Plusieurs écrans diffusent des affrontements entre des silhouettes lourdement équipées.

Un joueur est assis devant l'un d'eux. Il ne semble jamais manquer sa cible. Son regard reste fixé sur l'écran, tandis que son curseur se déplace avec une précision presque inhumaine.

Sur une autre fenêtre, une liste de joueurs défile. Certains noms sont barrés, d'autres apparaissent puis disparaissent instantanément.

*"Dans cette salle, une seule erreur suffit. À moins de ne jamais en commettre."*`,
        fields: [
            { type: "tag", name: "Tir", value: 1774 },
            { type: "tag", name: "Combat", value: 3993 },
            { type: "genre", name: "Action", value: 1 },
        ],
    },
    11: {
        theme: "Noël",
        description: `**Le cadeau du maître**

Vous arrivez devant une immense porte décorée de lumières. Derrière, une salle semble tout droit sortie d'un autre monde. Des créatures étranges rôdent entre les sapins, des châteaux se dressent au loin et une magie ancienne semble imprégner les lieux.

Mais en vous approchant des écrans, vous remarquez quelque chose d'étrange : les mondes affichés sont composés de petits carrés colorés, comme si chaque image avait été construite bloc par bloc.

Certains semblent avoir été fabriqués par de minuscules équipes, voire par une seule personne, sans le soutien des grandes maisons de production.

Au fond de la pièce, une silhouette vous observe depuis son fauteuil, entourée de jeux aux apparences très différentes.

Elle finit par murmurer :

*"Il n'est pas nécessaire d'avoir une immense armée pour créer un monde merveilleux. Parfois, quelques pixels et beaucoup d'imagination suffisent..."*`,
        fields: [
            { type: "tag", name: "Fantasy", value: 1684 },
            { type: "genre", name: "Indépendant", value: 23 },
            { type: "tag", name: "Graphismes pixel", value: 3964 },
        ],
    },
};

module.exports = { MONTHLY_CLUES };
