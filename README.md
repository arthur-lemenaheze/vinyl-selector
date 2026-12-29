# vinyl-selector
Sélecteur aléatoire d'album à écouter parmi ma collection de vinyles. L'application lit la collection directement depuis l'API Discogs : pas de base de données, pas d'hébergement, et aucun identifiant écrit dans le code.

## Fonctionnement

- Au premier lancement, saisis ton **nom d'utilisateur Discogs** et un **token personnel**. Ils sont stockés dans le stockage sécurisé du téléphone (Android Keystore).
- La collection (dossier « Tous ») est téléchargée depuis Discogs et gardée en cache pour un affichage immédiat. Le bouton **Actualiser** la recharge.
- **Ma collection** : liste des disques, triée par artiste (bouton A → Z / Z → A), groupée par lettre avec une barre de navigation, et recherche par artiste ou titre. Les filtres (genre, style, décennie, format) restreignent la liste et le tirage.
- Un clic sur un disque ouvre sa **fiche** : pochette, label, pays, date de sortie, genres, styles, format et tracklist (chargée à la demande, puis mise en cache). Des liens ouvrent la fiche Discogs et la page de l'album sur Deezer (une recherche Deezer sert de secours si l'album n'est pas trouvé).
- **Écoutés** : chaque disque peut être marqué comme écouté (badge sur la liste). Le tirage privilégie les disques jamais écoutés, sauf si tous l'ont été.
- **Tirer au sort** : choisit un disque au hasard parmi les disques filtrés, sans reproposer le précédent. Échap ferme la fenêtre.
- **Statistiques** : répartition par genre, décennie, label et format, et progression des écoutés (remise à zéro possible).

### Générer un token Discogs

Discogs sur navigateur → Paramètres → Developers → **Generate new token**. Le token donne accès à ton compte : ne le partage pas, et révoque-le depuis Discogs si besoin.

## Développement

```bash
npm install
npm run dev      # version web locale
npm test         # tests unitaires (Vitest)
npm run build    # vérification des types + build web
```

## Application Android (APK)

Prérequis sur le PC : Android Studio avec le SDK Android installé (premier lancement terminé), JDK 21.

```bash
npm run android      # build web + copie dans le projet Android
npx cap open android # ouvre le projet dans Android Studio
```

Dans Android Studio : **Build → Build App Bundle(s) / APK(s) → Build APK(s)**, ou en ligne de commande dans `android/` : `gradlew assembleDebug`. L'APK se trouve dans `android/app/build/outputs/apk/debug/app-debug.apk`. Copie-le dans `releases/` (dossier ignoré par Git) sous un nom qui indique la version, par exemple `vinyl-selector-3.0.apk`, puis transfère-le sur le téléphone et installe-le (autorise l'installation depuis une source inconnue).

**Mise à jour** : installe le nouvel APK par-dessus l'ancien. Android remplace l'application sans supprimer les données (identifiants, cache, écoutés), à condition que le `versionCode` soit supérieur à celui installé et que l'APK soit signé avec la même clé. Le `versionCode` et le `versionName` se règlent dans `android/app/build.gradle` (`versionCode 3`, `versionName "3.0"` pour cette version).

Le projet Android est dans `android/` et est généré par Capacitor. Modifie le code dans `src/`, puis relance `npm run android`.
