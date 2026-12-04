# Relance terrassement

Page web gratuite pour relancer les clients sur le terrassement et l'implantation :
on dépose l'export Excel du rapport Salesforce « Suivi implantation terrassement »,
la page propose un SMS par client et construit les commentaires datés à recopier dans Salesforce.

En ligne : https://relance-terrassement.netlify.app

- `src/index.html` et `src/logic.js` : les sources.
- `index.html` : la page publiée, assemblée par `python build.py`.

Aucune donnée client n'est stockée ici ni envoyée par la page : tout reste dans le navigateur de chaque utilisateur.
