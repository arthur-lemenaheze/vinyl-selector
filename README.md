# vinyl-selector
Sélecteur aléatoire d'album à écouter parmi ma collection de vinyles. L'application lit la collection directement depuis l'API Discogs : pas de base de données, pas d'hébergement, et aucun identifiant écrit dans le code.

## Fonctionnement

- Au premier lancement, saisis ton **nom d'utilisateur Discogs** et un **token personnel**. Ils sont stockés dans le stockage sécurisé du téléphone (Android Keystore).
- La collection (dossier « Tous ») est téléchargée depuis Discogs et gardée en cache pour un affichage immédiat. Le bouton **Actualiser** la recharge.
- **Ma collection** : liste des disques avec recherche par artiste ou titre.
- **Tirer au sort** : choisit un disque au hasard dans toute la collection, sans reproposer le précédent.

### Générer un token Discogs

Discogs → Paramètres → Developers → **Generate new token**. Le token donne accès à ton compte : ne le partage pas, et révoque-le depuis Discogs si besoin.

## Développement

```bash
npm install
npm run dev      # version web locale
npm test         # tests unitaires (Vitest)
npm run build    # vérification des types + build web
```

## Application Android (APK)

Prérequis : Android Studio avec le SDK Android installé (premier lancement terminé), JDK 21.

```bash
npm run android      # build web + copie dans le projet Android
npx cap open android # ouvre le projet dans Android Studio
```

Dans Android Studio : **Build → Build App Bundle(s) / APK(s) → Build APK(s)**. L'APK de debug se trouve dans `android/app/build/outputs/apk/debug/`. Transfère-le sur le téléphone et installe-le (autorise l'installation depuis une source inconnue).

Le projet Android est dans `android/` et est généré par Capacitor. Modifie le code dans `src/`, puis relance `npm run android`.
