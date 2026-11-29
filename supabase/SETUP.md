# Mise en service de l'espace membre

## 1. Créer le projet Supabase

Créez un projet Supabase, puis ouvrez **SQL Editor** et exécutez le contenu de [`schema.sql`](./schema.sql). Le script crée les profils, les articles, les règles RLS, les fonctions de modération et le profil automatique des comptes invités.

Gardez les inscriptions publiques désactivées dans **Authentication → Settings**. Les comptes des assistantes et de l'administratrice doivent être invités depuis **Authentication → Users**.

## 2. Configurer l'accès public

Dans **Project Settings → API**, copiez le Project URL et la clé publique **publishable** (ou l'ancienne clé `anon`) dans `supabase-config.js` :

```js
window.RIRE_SUPABASE_CONFIG = {
  url: "https://VOTRE-PROJET.supabase.co",
  anonKey: "VOTRE-CLE-PUBLIQUE"
};
```

Cette clé est destinée au navigateur. N'ajoutez jamais la clé `service_role` ou une autre clé secrète dans les fichiers du site.

## 3. Créer le compte administrateur

Invitez d'abord votre propre adresse e-mail depuis **Authentication → Users**. Ensuite, dans **SQL Editor**, exécutez la requête ci-dessous en remplaçant l'adresse :

```sql
insert into public.user_roles (user_id, role)
select id, 'admin'
from auth.users
where email = 'vous@example.com'
on conflict (user_id) do update set role = excluded.role;
```

Depuis la page **Espace membre**, l'administratrice pourra publier les profils et approuver ou renvoyer en brouillon les articles soumis. Invitez ensuite les assistantes depuis **Authentication → Users**.

## 4. Autoriser les liens d'authentification

Dans **Authentication → URL Configuration**, ajoutez les adresses de redirection utilisées par l'application, par exemple :

- `http://127.0.0.1:8000/espace-membre.html`
- `http://localhost:8000/espace-membre.html`
- l'URL de production du site, une fois celui-ci hébergé en HTTPS

L'e-mail de réinitialisation de mot de passe renvoie vers cette page.

## 5. Données publiques

Les profils ne sont pas publiés avant validation par une administratrice. Les articles passent par un brouillon puis une file de modération. Les modifications d'un article déjà publié le remettent en attente de validation.

Les champs « téléphone public » et « e-mail public » sont visibles par tous lorsqu'un profil est publié. Les images doivent être fournies par des URL HTTPS publiquement accessibles. Pour la carte, indiquez une position approximative, jamais une adresse personnelle précise.

## 6. Importer les données de démonstration

Dans **SQL Editor**, exécutez [`demo-data.sql`](./demo-data.sql). Les trois profils fictifs sont stockés séparément des comptes Auth et apparaissent avec un badge « EXEMPLE »; ils ne peuvent pas être modifiés comme de vrais profils membres. Les quatre articles sont ajoutés en brouillon sous le compte ayant le rôle administrateur et ne sont donc pas visibles publiquement. Leur contenu est seulement le résumé de démonstration : complétez et validez les textes avant publication.

Si le résultat de la requête indique `admin_account_found = false`, attribuez d'abord le rôle administrateur (étape 3), puis réexécutez `demo-data.sql` pour ajouter les articles. Le script peut être relancé sans dupliquer les profils ou les articles.

## Test local

À la racine du site, lancez le serveur de développement :

```powershell
python -m http.server 8000 --bind 127.0.0.1
```

Puis ouvrez `http://127.0.0.1:8000/`. Tant que la configuration Supabase est vide, la page publique reste en mode démonstration et l'espace membre indique les étapes de configuration.
