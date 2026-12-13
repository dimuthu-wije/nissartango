# Faire tourner l'agenda — le guide de l'administrateur

Écrit le 2026-10-03, en pendant de `editor/public/aide/` (le guide de
l'organisateur, lisible sur editor.nissartango.fr/aide/). Celui-là dit à un
organisateur ce qu'il peut faire. Celui-ci dit ce que vous seul pouvez faire, et
où chaque chose se trouve réellement.

En français, comme l'éditeur et comme l'autre guide. Le reste de `docs/` est en
anglais : ce sont des passations techniques, destinées à quelqu'un qui reprend
le code. Un guide d'exploitation que vous relirez dans six mois n'a pas de
raison de l'être.

---

## Ce qu'« administrateur » veut dire

Trois choses différentes décident de ce que quelqu'un peut faire, et on les
confond facilement :

| | Ce que c'est | Ce que ça donne |
|---|---|---|
| **administrateur** | une ligne dans `public.user_roles` avec `role = 'admin'` | la file d'attente, et le droit d'administrer **n'importe quel** organisateur |
| **propriétaire** | `organizer_members.role = 'owner'` pour un organisateur | modifier la fiche de cet organisateur, gérer ses membres |
| **éditeur** | `organizer_members.role = 'editor'` | créer et modifier les événements de cet organisateur |

Ils ne s'emboîtent pas. Être administrateur ne vous permet **pas** de créer un
événement : cela exige `is_member(organizer_id)`, et il n'existe pas de
politique d'insertion pour l'administrateur. Pour saisir un événement à la place
de quelqu'un, ajoutez-vous d'abord comme membre de son organisateur — vous le
pouvez, justement parce que vous êtes administrateur.

Aujourd'hui : `dimuthu.wije@outlook.com` est le seul administrateur.

**Le nombre d'organisateurs n'est volontairement plus écrit ici.** Cette ligne
a annoncé « trois », puis « deux », et s'est trompée les deux fois — la
deuxième le jour même où elle prétendait avoir été mesurée, parce qu'elle
l'avait été dans un instantané local vieux de cinq jours pendant que la
production, elle, avait changé. Un chiffre que rien ne relit est un chiffre
qui ment tôt ou tard ; la requête, elle, répond toujours juste :

    select count(*) as organisateurs,
           string_agg(name, ', ' order by name) as noms
      from public.organizers;

Et pour savoir où sont les événements, ce qui est la vraie question avant de
supprimer quoi que ce soit :

    select o.name, count(e.id) as evenements
      from public.organizers o
      left join public.events e on e.organizer_id = o.id
     group by o.name
     order by o.name;

**L'appartenance compte davantage que le nombre** : `myOrganizers()` ne liste
que les organisateurs dont vous êtes membre, donc un administrateur membre de
rien ouvre `/organizer/` sur une page vide alors qu'il a bel et bien le droit
de les administrer tous — voir « Le piège qui a déjà coûté deux fois ». La
vérification la plus simple ne passe pas par SQL : connectez-vous, ouvrez
`/organizer/`, et comptez ce que la liste affiche.

---

## Le travail quotidien : la file d'attente

**editor.nissartango.fr/queue/** — visible des seuls administrateurs. Le lien
est masqué pour tous les autres, donc un organisateur n'y arrive jamais par
hasard.

**« Rien en attente » est l'état normal.** La page est écrite pour le dire
franchement plutôt que de paraître occupée : « rien n'attend » et « vous ne
voyez rien » sont deux problèmes différents.

Trois boutons, et c'est le deuxième qui demande de l'attention :

- **Approuver** — publie l'événement. Il apparaît sur le site à la
  reconstruction suivante, au plus tard dix minutes après.
- **Rejeter** — exige toujours un motif. Sur un événement *en attente*, cela le
  refuse simplement. Sur un événement **déjà en ligne**, le bouton s'intitule
  **« Rejeter (retirer du site) »** et demande confirmation, parce qu'il retire
  l'événement entier de l'agenda — toutes ses dates, pas seulement la
  modification que vous regardiez. Rien n'est supprimé : l'approuver à nouveau
  le remet en ligne.
- **Marquer comme revu** — « j'ai vu ce changement ». Efface le drapeau, ne
  change rien d'autre. C'est ce qu'il faut quand un organisateur modifie un
  événement en ligne et que la modification convient.

Cette dernière distinction est celle qui coûte cher si on se trompe. Un
organisateur corrige une faute de frappe sur la milonga du jeudi ; l'événement
arrive dans votre file, signalé. **Rejeter** retirerait la milonga du site.
**Marquer comme revu** est le bon bouton.

Un événement modifié par son organisateur **reste en ligne** pendant qu'il vous
attend. Vous relisez un changement déjà parti, vous ne le bloquez pas.

---

## Faire entrer quelqu'un — les quatre gestes, dans cet ordre

**Confirmé de bout en bout sur la production le 2026-10-22.** L'ordre n'est pas
une préférence : il est dicté par les dépendances, et c'est lui qui fait que la
personne ne reçoit rien avant que tout fonctionne.

| | geste | où | la personne reçoit |
|---|---|---|---|
| 1 | créer la **fiche** | SQL Editor | rien |
| 2 | créer le **compte**, confirmation auto **décochée** | Authentication → Users → Add user → Create new user | rien |
| 3 | créer l'**appartenance** | SQL Editor | rien |
| 4 | **Send confirmation email** | Authentication → Users → sa ligne | son seul courriel, et il marche |

**Pourquoi cet ordre et pas un autre.** La fiche n'a besoin de personne.
L'appartenance a besoin des deux — `organizer_members.user_id` référence
`auth.users`, `organizer_id` référence `organizers` — donc elle vient
forcément en troisième. Reste à choisir QUAND partir le courriel : l'envoyer
plus tôt (c'est ce que fait « Send invitation », qui crée le compte et poste le
lien d'un seul geste) dépose la personne devant un éditeur où elle n'est membre
de rien.

Ce guide a recommandé exactement ça jusqu'au 2026-10-22, puis a essayé de
réparer la fenêtre avec une page d'attente et un message manuscrit. Les deux
existent toujours et les deux sont des filets : **mettre le courriel en dernier
supprime la fenêtre au lieu de l'amortir.**

Les détails, les requêtes et les pièges de chaque geste sont dans la section
suivante.

**Un collègue sur une fiche qui existe déjà**, lui, ne passe pas par là : le
propriétaire l'ajoute seul depuis **Organisateur → Membres → ajouter par
e-mail**. Il faut seulement que son compte existe — sinon `NT006` le dit
nommément. C'est la raison d'être du rôle `owner` : un organisateur gère ses
propres gens sans repasser par vous. Les deux cas où il n'y arrive pas sont
dans « Ajouter un membre à une fiche qui existe déjà », plus bas.

**Propriétaire ou Éditeur.** Propriétaire pour un véritable organisateur
extérieur sur sa propre fiche : il modifie son nom, ses liens, ses coordonnées,
et ajoute ses collègues. Éditeur pour quelqu'un qui aide sur une fiche qui
n'est pas la sienne.

**Créer un compte est impossible depuis l'éditeur, et c'est voulu :**
`requestLink()` dans `editor/public/auth.js` envoie `create_user: false`, donc
demander un lien avec une adresse inconnue est refusé. Son commentaire explique
pourquoi — une inscription est une décision avec une conséquence de modération,
et elle n'a pas sa place derrière un champ e-mail sur une page que n'importe
qui peut ouvrir.

---

## Ajouter un membre à une fiche qui existe déjà

**Dans le cas courant, ce n'est pas votre travail.** Le propriétaire de la
fiche ajoute ses collègues lui-même depuis **Organisateur → Membres → Ajouter
par e-mail**, choisit Éditeur ou Propriétaire, et c'est terminé. Rien ne part
par courriel ; il prévient la personne de vive voix.

Vous n'intervenez que dans **deux cas**, et ils ne se règlent pas de la même
façon.

### Cas A — la personne n'a pas encore de compte

Le propriétaire a essayé, et l'éditeur lui a répondu :

> Aucun compte pour adresse@exemple.fr. Transmettez cette adresse à
> contact@nissartango.fr ; vous serez informé(e) de son inscription d'ici peu,
> et vous pourrez alors l'ajouter ici.

Il vous écrit donc, et c'est tout ce qu'il peut faire. C'est `NT006` : rien
n'a été écrit, et créer un compte est une décision de modération que l'éditeur
ne propose à personne — `requestLink()` envoie `create_user: false`.

**Deux gestes, et le second n'est pas facultatif.**

| | geste | où | qui reçoit quoi |
|---|---|---|---|
| 1 | **Invite user** | Authentication → Users → Invite user | le MEMBRE reçoit le gabarit *Invite user* |
| 2 | **répondre au propriétaire** | votre messagerie, à la main | il apprend qu'il peut l'ajouter |

**Vous ne créez PAS l'appartenance.** C'est le propriétaire qui ajoute la
personne et choisit son rôle, depuis sa fiche. Lui seul sait si c'est un
éditeur ou un co-propriétaire, et c'est le sens du rôle `owner` : il gère ses
gens sans repasser par vous. Votre part s'arrête au compte.

**« Invite user » ici, alors que la section précédente l'interdit.** Ce n'est
pas une contradiction mais la même règle sur un cas différent. Pour un
organisateur, mettre le courriel en dernier **supprime** la fenêtre où il est
membre de rien. Pour un membre cette fenêtre ne peut pas être supprimée : le
compte doit exister avant que quiconque puisse le rattacher
(`organizer_members.user_id` référence `auth.users`), et celui qui le rattache
est le propriétaire, ensuite. Elle est structurelle, donc le courriel du membre
l'annonce — « votre accès est en préparation, il vous préviendra » — au lieu de
faire comme si elle n'existait pas.

Le membre reçoit le gabarit **Invite user**, et non **Confirm signup** : c'est
le même texte amputé du paragraphe « Commencez par Organisateur », qui
l'enverrait remplir une fiche qui n'est pas la sienne et dont le bouton
Enregistrer lui serait désactivé. Les deux gabarits sont dans
`supabase/PROJECT_SETUP.md` §1 et §2.

#### Le courriel au propriétaire, à envoyer à la main

> **Objet :** adresse@exemple.fr peut maintenant être ajoutée à votre fiche
>
> Bonjour,
>
> Le compte de adresse@exemple.fr est créé, et elle a reçu un courriel pour
> l'activer.
>
> Vous pouvez maintenant l'ajouter : **editor.nissartango.fr → Organisateur →
> votre fiche → Membres → Ajouter par e-mail**, avec cette même adresse.
> Choisissez **Éditeur** si elle vous aide sur vos événements, **Propriétaire**
> si elle doit aussi pouvoir modifier la fiche et gérer les membres.
>
> Ce geste ne la prévient de rien : dites-le-lui.

**Pourquoi à la main, et ce que coûterait l'automatisation.** Le seul envoi
automatique de ce projet est `workers/build-notifier`, et il passe par
Cloudflare Email Routing, dont le binding est **épinglé à un destinataire
unique** — `destination_address` dans son `wrangler.jsonc`, et son README
nomme l'erreur, `E_RECIPIENT_NOT_ALLOWED`. Écrire à un organisateur quelconque
est donc hors de portée de ce qui existe. Il faudrait un prestataire
transactionnel, une clé d'API, un Worker et un déclencheur sur `auth.users`,
pour quelques courriels par an. À reconsidérer le jour où l'intégration
devient courante ; pas avant.

### Cas B — la fiche n'a aucun propriétaire

Alors personne ne peut rien y ajouter, et le cas existe aujourd'hui :
**Chantal a zéro membre.** Une fiche sans membre n'apparaît dans la liste de
personne, pas même la vôtre — `/organizer/` liste vos APPARTENANCES, et non
les fiches que vous avez le droit de modifier. Les deux questions sont
différentes et l'éditeur ne pose que la première.

Vous l'atteignez par son identifiant :

```sql
select id, name, slug from public.organizers order by name;
```

puis `https://editor.nissartango.fr/organizer/?id=<id>`. La section Membres
s'affiche normalement — `organizers_admin_all` vous en donne le droit — et le
premier membre que vous ajoutez doit être **Propriétaire**. En Éditeur, la
fiche resterait dans le même état : un éditeur ne voit pas la section Membres
et ne peut donc attacher personne.

C'est le seul cas où vous créez une appartenance vous-même, et c'est parce
qu'il n'y a personne d'autre pour le faire.

### Ce qui ne se passe pas

**Rien n'est envoyé à la personne ajoutée.** `add_organizer_member` insère une
ligne, et c'est tout : pas de courriel, pas de notification, aucune trace chez
elle. Le seul courriel de ce parcours est celui du geste 1, qui active son
compte — pas celui qui la rattache.

**Ajouter une adresse déjà membre n'échoue pas** : elle change de rôle
(`on conflict … do update set role`). C'est la façon prévue de promouvoir ou
de rétrograder quelqu'un, et il n'y a pas d'autre bouton pour ça.

**Un propriétaire n'a pas de bouton « Retirer ».** Un déclencheur refuse de
laisser une fiche sans propriétaire, donc le bouton n'aurait servi qu'à
produire une erreur. Pour retirer un co-propriétaire : le ré-ajouter en
**Éditeur**, le bouton réapparaît, puis le retirer.

---

## Créer un organisateur, pas à pas

**En SQL uniquement.** Personne ne détient de droit `INSERT` sur
`public.organizers` — pas même un administrateur — ce qui est délibéré et écrit
dans `20260828190100` : *« Creating and deleting organizers stays with you. »*
Vérifié le 2026-10-15 : `authenticated` n'a que `SELECT`, plus `UPDATE` sur
onze colonnes ; seul `postgres` peut insérer.

**Trois choses différentes, et les confondre est l'erreur d'origine :**

| | ce que c'est |
|---|---|
| un **compte** | une personne qui se connecte — une ligne dans `auth.users` |
| un **organisateur** | la fiche sous laquelle des événements paraissent |
| une **appartenance** | le lien entre les deux, `owner` ou `editor` |

Une fiche peut porter un nom de personne — « Rosa Gervasi » en est une — mais
elle reste distincte du compte qui la pilote.

### 1. Choisir le nom et le slug

Le `name` est ce qui s'affiche sur l'agenda. Le `slug` est **définitif** : il
figure dans chaque lien vers cette fiche.

La base impose son format, `organizers_slug_check` :

    ^[a-z0-9]+(-[a-z0-9]+)*$

Minuscules, chiffres, traits d'union simples, ni au début ni à la fin, jamais
doublés. Pas d'accents. La convention de fait est le nom en minuscules, espaces
en traits d'union : `El Gato Tanguero` → `el-gato-tanguero`.

Il est aussi `UNIQUE` : un second organisateur du même slug est refusé par la
base, pas par vous.

### 2. Créer la fiche

Tableau de bord → **SQL Editor** (il s'agit de données, pas de schéma ; la règle
« la CLI, jamais le tableau de bord » d'`AGENTS.md` concerne les migrations) :

```sql
insert into public.organizers (name, slug)
values ('El Gato Tanguero', 'el-gato-tanguero')
returning id, name, slug;
```

`name` et `slug` suffisent. Tout le reste est facultatif et peut être rempli
ensuite **par l'organisateur lui-même** depuis l'éditeur.

Si vous remplissez les champs optionnels ici, la base impose leur forme :

| colonne | contrainte |
|---|---|
| `website` | doit commencer par `http://` ou `https://` |
| `instagram`, `tiktok` | le PSEUDO seul, 1 à 40 caractères — pas une URL |
| `facebook` | le pseudo seul, 1 à 60 caractères |
| `contact_email`, `contact_phone` | refusés sans `contact_*_consent_at` à côté |

Ce dernier point est le garde-fou du consentement : un formulaire qui oublie la
case « publié publiquement, définitivement » ne peut pas écrire la colonne.

### 3. Créer le compte — confirmation automatique DÉSACTIVÉE

**Tableau de bord → Authentication → Users → Add user → « Create new user ».**
Pas « Send invitation » : celle-là crée le compte ET envoie le lien dans le
même geste, ce qui rouvre la fenêtre que cet ordre existe pour fermer.

Vérifiez d'abord que l'URL porte `eqcgeqzzuzcwrflwasjo`. Les noms de projet sont
inversés.

| champ | quoi mettre |
|---|---|
| e-mail | l'adresse de la personne |
| mot de passe | jetable — elle se connecte par lien et ne le tapera jamais. Ne réutilisez pas un vrai mot de passe |
| **Auto Confirm User** | **LAISSER DÉCOCHÉ** |

**DÉCOCHÉ, et c'est contre-intuitif.** Un compte déjà confirmé n'a plus rien à
confirmer, donc l'action « Send confirmation email » de l'étape 5 n'existe plus
pour lui — et c'est elle qui porte le courriel français que vous avez écrit.
Cocher la case fait gagner une seconde et vous prive de la seule façon de
prévenir la personne.

Ce guide a dit « cocher » du 2026-10-18 au 2026-10-22, parce que la confirmation
automatique était alors le moyen d'éviter l'étiquette « Waiting for
verification ». Cette étiquette ne conditionne rien — **rien dans ce projet ne
lit l'état de confirmation** — et le lien de l'étape 5 confirme le compte en
passant. La raison de cocher était donc de la cosmétique, et elle coûtait la
notification.

**MESURÉ LE 2026-10-22 sur la production :** le compte est créé et **aucun
courriel ne part**. C'est tout l'intérêt : rien n'atteint la personne avant que
tout soit en place.

**Créer un compte est impossible depuis l'éditeur, et c'est voulu :**
`requestLink()` envoie `create_user: false`, donc une adresse inconnue qui
demande un lien reçoit « Signups not allowed for otp ».

**Lisez la RÉFÉRENCE du projet, jamais son nom.** `eqcgeqzzuzcwrflwasjo` est la
production ; `hjsekipqryfuwdkhxuks` s'appelle « nissartango-dev » et ne l'est
pas. Le 2026-10-15 une invitation est partie sur dev : le lien a ouvert
`localhost:3000`, le `site_url` de dev, sur une page blanche — et l'éditeur en
ligne, qui est la production, continuait à répondre « Signups not allowed for
otp » pour un compte qui existait ailleurs.

### 4. Rattacher la personne, en propriétaire

```sql
insert into public.organizer_members (organizer_id, user_id, role)
select o.id, u.id, 'owner'
from public.organizers o, auth.users u
where o.slug = 'el-gato-tanguero'
  and u.email = 'adresse@exemple.fr'
returning organizer_id, user_id, role;
```

**`owner`, pas `editor`, pour un vrai organisateur extérieur sur sa propre
fiche.** Il pourra alors modifier son nom, ses liens et ses coordonnées, et
ajouter ses propres collègues, sans repasser par vous. Gardez `editor` pour
quelqu'un qui aide sur une fiche qui n'est pas la sienne.

L'enum n'a que ces deux valeurs.

**Zéro ligne renvoyée veut dire que le `select` n'a rien trouvé** — un slug ou
une adresse qui ne correspond pas — et non que l'insertion a échoué. C'est la
seule façon dont cette requête peut échouer en silence : vérifiez à l'étape 5.

### 5. Vérifier

```sql
select o.name, o.slug, u.email, m.role
from public.organizer_members m
join public.organizers o on o.id = m.organizer_id
join auth.users u on u.id = m.user_id
where o.slug = 'el-gato-tanguero';
```

Une ligne, le bon rôle, la bonne adresse.

### 6. Envoyer le courriel d'activation — en DERNIER

**Tableau de bord → Authentication → Users → la ligne de la personne → « Send
confirmation email ».**

C'est maintenant, et seulement maintenant, que quelque chose la rejoint. La
fiche existe, le compte existe, l'appartenance existe : le lien qu'elle reçoit
marche du premier coup et la dépose directement sur le formulaire d'événement.

Elle reçoit le modèle **Confirm signup**, en français, écrit le 2026-10-22 et
recopié dans `supabase/PROJECT_SETUP.md` §2 — le tableau de bord étant le seul
endroit où il vit vraiment. Il lui dit ce qu'est nissARTango, que le lien ne
sert qu'une fois, où se trouve l'éditeur, et de commencer par remplir sa fiche.

**CETTE ÉTAPE A DIT LE CONTRAIRE JUSQU'AU 2026-10-22.** Elle s'intitulait
« Le prévenir — c'est vous, la notification » et affirmait que rien ici
n'envoie quoi que ce soit à un organisateur, donc qu'il fallait lui écrire à la
main. C'était vrai de l'ÉDITEUR et faux du projet : le tableau de bord envoie
du courrier, et cette action-là est exactement la notification qu'on disait
inexistante. Un message manuscrit reste utile si vous voulez ajouter un mot,
mais il n'est plus nécessaire.

**Ce qu'elle doit voir en cliquant** : le formulaire d'événement, avec sa fiche
déjà sélectionnable — et une bannière rouge disant que sa fiche est vide, parce
que l'étape 2 n'a rempli que `name` et `slug`. C'est voulu : elle la remplit
elle-même depuis **Organisateur**.

**Si elle tombe sur « Votre accès est en préparation »**, l'appartenance de
l'étape 4 n'a pas été écrite — l'étape 5 le dit en une requête. Cette page est
un filet pour cet ordre-ci mal exécuté, pas une étape du parcours.

### 7. Ce qu'il fait ensuite, sans vous

Il trouve sa fiche sous **Organisateur**. `/organizer/` liste les fiches
auxquelles il appartient ; `/organizer/?id=<uuid>` en ouvre une. **Un
administrateur qui n'est membre de rien ne voit rien dans cette liste** et doit
passer par l'URL — `myOrganizers()` répond à « les organisateurs pour lesquels
je peux créer des ÉVÉNEMENTS », pas « ceux que je peux administrer ». C'est
délibéré et documenté dans `AGENTS.md` item 7.

Ses événements partent en `pending` dans votre file. C'est la file qui publie,
jamais le formulaire.

---

### Le piège qui a déjà coûté deux fois

`supabase db push --dry-run` et la vraie commande se terminent toutes deux par
`Finished supabase db push.` et nomment la même migration. La seule différence
dans le résumé est un champ :

```
simulation  {"upToDate":false,"dryRun":true, …,"message":"Finished supabase db push."}
réel        {"upToDate":false,"dryRun":false,…,"message":"Finished supabase db push."}
```

**`Applying migration <fichier>...` est la seule ligne qui signifie que c'est
fait.** Ne vous fiez pas à la dernière ligne.

---

## Vérifier que ça a marché

Ne croyez jamais un déploiement sur parole. Le reçu est servi par le site :

```bash
curl -s "https://nissartango.fr/build-info.json?t=$(date +%s)" | python3 -m json.tool
```

`built_at` doit avoir **avancé**. Toute la valeur du test tient dans cette
asymétrie : un cache périmé ne peut jamais rendre qu'un horodatage *plus ancien*,
jamais plus récent — donc un déplacement est concluant, alors qu'une absence de
déplacement ne prouve rien.

`checksum` doit correspondre à ce qu'annonce la base ; quand les deux diffèrent,
c'est simplement qu'une reconstruction est due.

Pour l'éditeur, une commande compare **tous** les fichiers servis avec ceux du
dépôt :

```bash
npm run check:editor
```

Elle force la revalidation sur chaque requête, parce que le cache de bordure de
Cloudflare a déjà servi un fichier périmé après un déploiement parfaitement
valide. Même asymétrie que `built_at` : un cache ne peut rendre que du *plus
ancien*, donc une correspondance octet pour octet est concluante, et une
différence n'est une différence qu'une fois la revalidation forcée — ce que
cette commande fait, donc un échec signifie bien « déployez ».

**Elle existe parce que l'éditeur n'a aucun déclencheur.** Le site public se
reconstruit tout seul ; l'éditeur ne bouge que si quelqu'un tape
`npm run deploy:editor`. Un fichier partagé — `tokens.css`, `format.js`,
`fonts.css` — part donc sur le site et pas du tout dans l'éditeur. Constaté le
2026-12-08 : `tokens.css` y était resté six semaines en retard sans que rien ne
le signale.

Elle ne regarde que dans un sens : elle part des fichiers locaux et les demande
au serveur. Un fichier déployé puis supprimé en local lui échappe, faute de
liste à comparer côté Cloudflare.

---

## Ce que vous ne pouvez pas faire, et qu'il ne faut pas contourner

- **Supprimer un événement publié depuis l'éditeur.** La politique le refuse
  parce que son lien permanent a pu être partagé. Annulez-le plutôt : il reste
  en ligne, barré, avec votre motif, ce qui est plus utile à un lecteur qu'une
  page introuvable.
- **Publier à la place de quelqu'un en modifiant `status` dans le formulaire.**
  Il n'y a pas de champ statut ; la politique d'insertion exige `pending`. C'est
  la file d'attente qui publie.
- **Voir dans votre liste un organisateur dont vous n'êtes pas membre.** La
  liste répond à « les organisateurs pour lesquels je peux créer des
  événements ». Vous pouvez tout de même ouvrir sa fiche par son adresse :
  `/organizer/?id=<uuid>`.

Vous *pouvez* faire tout cela en SQL en tant que propriétaire de la base, car le
RLS ne s'applique pas au propriétaire des tables. C'est le moment où vous
contournez votre propre conception : c'est parfois justifié — nous avons fusionné
trois lignes et supprimé huit événements ainsi le 2026-10-02 — et cela doit
rester un geste délibéré, pas une commodité.

---

## Quand quelque chose casse

**Une construction en échec ne met pas le site hors ligne.** Cloudflare conserve
le dernier déploiement valide : le site paraît donc parfaitement normal pendant
que les changements de contenu cessent d'arriver. `workers/build-notifier/` vous
envoie un e-mail en cas d'échec, et uniquement en cas d'échec.

Une absence de courrier n'est *pas* une preuve de bonne santé : un worker qui
cesse de tourner n'émet aucun événement et donne exactement la même image.
Confirmez positivement avec `built_at`, ci-dessus.

`npm run verify:build` exécute quatorze contrôles structurels, y compris dans la
chaîne de construction Cloudflare : un changement qui casse l'accessibilité des
pages, le sitemap, les aperçus sociaux ou l'accord entre le JSON-LD et l'agenda
**fait échouer le déploiement** au lieu de partir en ligne. Le 2026-10-02, c'est
lui qui a vu une page d'événement afficher une seule date quand l'agenda en
listait trois.

---

## Si vous ne lisez qu'une chose avant de modifier quoi que ce soit

`AGENTS.md`, sections *Gotchas learned the hard way* et *Instruments that lie
quietly*. L'essentiel de ce qui s'est mal passé sur ce projet n'était pas un bug
dans le code, mais une mesure qui avait l'air juste : un grep incapable de
trouver, un contrôle qui posait la mauvaise question, un cache qui répondait à la
place d'un serveur.
