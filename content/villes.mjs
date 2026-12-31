// Pages par ville (SEO local). Chiffres réels, arrondis, comptés le 31 déc. 2026
// sur les profils publiés : à mettre à jour quand ils changent.
// Chaque page reste utile seule : on ne crée une ville que si des profils y vivent.
const INSCRIRE = [['Créer mon profil gratuitement', '/rencontres/#confier', 'Create my free profile'], ['Voir les profils', '/rencontres/#profils-anonymes', 'See the profiles']];

const SECURITE = [['Avancer sans risque', 'Moving forward safely'], [['Sur les profils, on ne voit ni prénom, ni photo, ni contact : seulement un numéro. Quand vous êtes d’accord tous les deux, une discussion privée s’ouvre dans l’appli. Parlez-vous en visio avant tout projet, et n’envoie jamais d’argent à quelqu’un que tu n’as pas rencontré.', 'Profiles show no first name, photo or contact details: only a number. When you both agree, a private conversation opens in the app. Talk by video before making any plans, and never send money to someone you haven’t met.']]];

const DIASPORA = [['Comment ça marche, depuis la France', 'How it works, from France'], [['Tu crées ton profil gratuitement, tu dis quelle personne tu cherches et dans quel secteur. Tu reçois des profils compatibles, tu envoies un cœur, et deux oui font un match. Le soir, Lamia présente des profils en direct sur ses réseaux, et des speed datings en visio réunissent toute la diaspora.', 'You create your profile for free and say who you are looking for and where. You receive compatible profiles, send a heart, and two yeses make a match. In the evening, Lamia presents profiles live on her channels, and video speed-dating events bring the whole diaspora together.']]];

const BLED = [['Comment ça marche, depuis l’Algérie', 'How it works, from Algeria'], [['Tu crées ton profil gratuitement depuis l’appli TAYRI sur Google Play, où les prix sont affichés en dinars. Tu dis quelle personne tu cherches : en Algérie, en France ou au Canada. Deux oui font un match, puis une discussion privée s’ouvre.', 'You create your profile for free from the TAYRI app on Google Play, where prices are shown in dinars. You say who you are looking for: in Algeria, France or Canada. Two yeses make a match, then a private conversation opens.']]];

function ville({ slug, nom, en, region, regionEn, lead, leadEn, chiffre, chiffreEn, contexte, contexteEn, algerie = false, voisins }) {
  return {
    path: `/rencontre-kabyle/${slug}/`, room: 'patio', voisins,
    lien: [`Rencontre kabyle à ${nom}`, `Kabyle dating in ${en}`],
    title: [`Rencontre kabyle à ${nom} en vue du mariage · TAYRI`, `Kabyle dating in ${en} with marriage in mind · TAYRI`],
    description: [`Rencontre kabyle sérieuse à ${nom}${region ? ` et ${region}` : ''} : profils anonymes examinés par Lamia, en vue du mariage. Inscription gratuite.`, `Serious Kabyle dating in ${en}${regionEn ? ` and ${regionEn}` : ''}: anonymous profiles reviewed by Lamia, with marriage in mind. Free sign-up.`],
    kicker: [`TAYRI · ${nom}`, `TAYRI · ${en}`],
    h1: [`Rencontre kabyle à ${nom}`, `Kabyle dating in ${en}`],
    lead: [lead, leadEn],
    sections: [
      [[`Les profils autour de ${nom}`, `Profiles around ${en}`], [[chiffre, chiffreEn]]],
      [[`Se rencontrer à ${nom}`, `Meeting people in ${en}`], [[contexte, contexteEn]]],
      algerie ? BLED : DIASPORA,
      SECURITE,
    ],
    liens: INSCRIRE, sources: [],
  };
}

export const VILLES = [
  {
    path: '/rencontre-kabyle-france/', room: 'patio', voisins: ['paris', 'marseille', 'lyon', 'toulouse'],
    lien: ['Rencontre kabyle en France', 'Kabyle dating in France'],
    title: ['Rencontre kabyle en France en vue du mariage · TAYRI', 'Kabyle dating in France with marriage in mind · TAYRI'],
    description: ['Rencontre kabyle sérieuse en France : Paris, Marseille, Lyon, Toulouse. Profils anonymes examinés par Lamia, en vue du mariage. Inscription gratuite.', 'Serious Kabyle dating in France: Paris, Marseille, Lyon, Toulouse. Anonymous profiles reviewed by Lamia, with marriage in mind. Free sign-up.'],
    kicker: ['TAYRI · France', 'TAYRI · France'], h1: ['Rencontre kabyle en France', 'Kabyle dating in France'],
    lead: ['Tu vis en France, tu es kabyle ou d’origine kabyle, et tu cherches quelqu’un qui partage ta culture pour te marier ? TAYRI est fait pour ça : des rencontres sérieuses, sans photo exposée, accompagnées par Lamia.', 'Do you live in France, are you Kabyle or of Kabyle descent, and are you looking for someone who shares your culture to marry? TAYRI is made for that: serious introductions, no exposed photos, with Lamia’s support.'],
    sections: [
      [['Où vivent les membres', 'Where members live'], [['Au 31 décembre 2026, plus de cent profils publiés vivent en France, dont près de la moitié à Paris et en Île-de-France. On en trouve aussi à Marseille, Toulouse, Lyon et dans d’autres villes. Beaucoup de membres acceptent aussi un projet avec une personne vivant en Algérie ou au Canada.', 'As of 31 December 2026, more than a hundred published profiles live in France, almost half of them in Paris and the Île-de-France region. There are also members in Marseille, Toulouse, Lyon and other cities. Many members are also open to a future with someone living in Algeria or Canada.']]],
      [['Pourquoi pas une appli de rencontre classique', 'Why not an ordinary dating app'], [['Sur les grandes applis, on cherche une aiguille dans une botte de foin, et la discrétion compte peu. Ici, tout le monde vient pour se marier, partage les mêmes repères culturels, et aucun visage n’est affiché publiquement.', 'On the big apps you are looking for a needle in a haystack, and discretion counts for little. Here, everyone comes to get married, shares the same cultural references, and no face is shown publicly.']]],
      DIASPORA, SECURITE,
    ],
    liens: INSCRIRE, sources: [],
  },
  ville({
    slug: 'paris', nom: 'Paris', en: 'Paris', region: 'en Île-de-France', regionEn: 'the Île-de-France region',
    lead: 'Paris et sa région rassemblent la plus grande communauté kabyle de France. Pourtant, entre le travail, les transports et la discrétion qu’on doit à sa famille, rencontrer la bonne personne reste difficile. TAYRI t’aide à le faire sérieusement.',
    leadEn: 'Paris and its region are home to the largest Kabyle community in France. Yet between work, commuting and the discretion owed to one’s family, meeting the right person remains hard. TAYRI helps you do it seriously.',
    chiffre: 'Au 31 décembre 2026, près de cent profils publiés vivent à Paris ou en Île-de-France : c’est la première ville de TAYRI. Tu peux chercher près de chez toi, ou t’ouvrir à toute la France, à l’Algérie et au Canada.',
    chiffreEn: 'As of 31 December 2026, nearly a hundred published profiles live in Paris or the Île-de-France region: it is TAYRI’s largest city. You can look close to home, or open up to the whole of France, Algeria and Canada.',
    contexte: 'Les fêtes de Yennayer, les concerts et les associations gardent le lien entre Kabyles d’Île-de-France, mais ce ne sont pas des endroits faits pour parler mariage. Sur TAYRI, chacun annonce clairement ce qu’il cherche, et la première rencontre peut se faire autour d’un café, dans un lieu public.',
    contexteEn: 'Yennayer celebrations, concerts and associations keep Kabyle people in Île-de-France connected, but they aren’t places designed for talking about marriage. On TAYRI, everyone states clearly what they are looking for, and the first meeting can take place over coffee, in a public place.',
    voisins: ['france', 'lyon', 'tizi-ouzou', 'bejaia'],
  }),
  ville({
    slug: 'marseille', nom: 'Marseille', en: 'Marseille', region: 'dans le Sud', regionEn: 'the South of France',
    lead: 'Marseille est liée à l’Algérie depuis des générations, et de nombreuses familles kabyles y vivent. Si tu y cherches une personne sérieuse, qui partage ta culture et veut se marier, TAYRI te présente des profils compatibles.',
    leadEn: 'Marseille has been linked to Algeria for generations, and many Kabyle families live there. If you are looking for a serious person who shares your culture and wants to marry, TAYRI introduces you to compatible profiles.',
    chiffre: 'Au 31 décembre 2026, une petite dizaine de profils publiés vivent à Marseille. C’est encore peu : la plupart des membres du Sud acceptent aussi de rencontrer quelqu’un ailleurs en France ou en Algérie, à une heure d’avion.',
    chiffreEn: 'As of 31 December 2026, just under ten published profiles live in Marseille. That is still few: most members in the South are also open to meeting someone elsewhere in France or in Algeria, an hour’s flight away.',
    contexte: 'Dans une ville où tout le monde se connaît vite, la discrétion compte. Sur TAYRI, ton prénom, ta photo et ton contact ne sont jamais affichés publiquement : ils ne sont partagés qu’avec la personne qui a dit oui, et quand tu le décides.',
    contexteEn: 'In a city where everyone soon knows everyone, discretion matters. On TAYRI, your first name, photo and contact details are never shown publicly: they are only shared with the person who said yes, and when you decide.',
    voisins: ['france', 'toulouse', 'lyon', 'alger'],
  }),
  ville({
    slug: 'lyon', nom: 'Lyon', en: 'Lyon', region: 'en Auvergne-Rhône-Alpes', regionEn: 'the Auvergne-Rhône-Alpes region',
    lead: 'À Lyon et dans sa région, la communauté kabyle est bien présente, mais les occasions de rencontrer quelqu’un pour se marier sont rares. TAYRI met en relation des personnes qui ont le même projet.',
    leadEn: 'In Lyon and its region the Kabyle community is well established, but chances to meet someone to marry are rare. TAYRI connects people who share the same goal.',
    chiffre: 'Au 31 décembre 2026, quelques profils publiés vivent à Lyon. Le réseau grandit chaque semaine : en t’inscrivant maintenant, tu fais partie des premiers de ta ville, et tu peux déjà rencontrer des membres de toute la France.',
    chiffreEn: 'As of 31 December 2026, a handful of published profiles live in Lyon. The network grows every week: by signing up now you are among the first in your city, and you can already meet members from all over France.',
    contexte: 'Lyon est à deux heures de Paris en train et à une heure d’avion d’Alger : une relation avec une personne d’une autre ville reste tout à fait possible. Beaucoup de couples commencent par des appels vidéo avant de se voir.',
    contexteEn: 'Lyon is two hours from Paris by train and an hour’s flight from Algiers: a relationship with someone from another city is quite possible. Many couples start with video calls before meeting.',
    voisins: ['france', 'paris', 'marseille', 'toulouse'],
  }),
  ville({
    slug: 'toulouse', nom: 'Toulouse', en: 'Toulouse', region: 'en Occitanie', regionEn: 'the Occitanie region',
    lead: 'À Toulouse, comme dans beaucoup de villes de France, les Kabyles sont nombreux mais dispersés. TAYRI t’aide à rencontrer une personne sérieuse, qui partage ta culture, en vue du mariage.',
    leadEn: 'In Toulouse, as in many French cities, Kabyle people are numerous but scattered. TAYRI helps you meet a serious person who shares your culture, with marriage in mind.',
    chiffre: 'Au 31 décembre 2026, quelques profils publiés vivent à Toulouse. Tu peux élargir ta recherche à toute la France, à l’Algérie ou au Canada : la plupart des membres sont ouverts à la distance pour le bon projet.',
    chiffreEn: 'As of 31 December 2026, a few published profiles live in Toulouse. You can widen your search to the whole of France, Algeria or Canada: most members are open to distance for the right person.',
    contexte: 'Le soir, Lamia présente des profils en direct sur ses réseaux et répond aux questions sur le mariage, la famille et la belle-famille. C’est une bonne façon de découvrir l’état d’esprit de TAYRI avant de t’inscrire.',
    contexteEn: 'In the evening, Lamia presents profiles live on her channels and answers questions about marriage, family and in-laws. It is a good way to discover TAYRI’s spirit before signing up.',
    voisins: ['france', 'marseille', 'lyon', 'paris'],
  }),
  ville({
    slug: 'tizi-ouzou', nom: 'Tizi Ouzou', en: 'Tizi Ouzou', region: 'en Grande Kabylie', regionEn: 'Greater Kabylie',
    algerie: true,
    lead: 'Tu vis à Tizi Ouzou ou en Grande Kabylie et tu cherches une personne sérieuse pour te marier, au pays ou dans la diaspora ? TAYRI met en relation des Kabyles d’Algérie, de France et du Canada, avec discrétion.',
    leadEn: 'Do you live in Tizi Ouzou or Greater Kabylie and are you looking for a serious person to marry, at home or in the diaspora? TAYRI connects Kabyle people in Algeria, France and Canada, discreetly.',
    chiffre: 'Au 31 décembre 2026, près de cinquante profils publiés vivent à Tizi Ouzou et dans sa wilaya : c’est la première ville de TAYRI en Algérie. Beaucoup de membres de France cherchent justement une personne du pays.',
    chiffreEn: 'As of 31 December 2026, nearly fifty published profiles live in Tizi Ouzou and its province: it is TAYRI’s largest city in Algeria. Many members in France are looking precisely for someone from home.',
    contexte: 'En Kabylie, la réputation et la famille comptent beaucoup, et on ne cherche pas un conjoint n’importe comment. Sur TAYRI, aucun visage n’est affiché publiquement, et c’est toi qui décides quand partager ton numéro.',
    contexteEn: 'In Kabylie, reputation and family matter a great deal, and you don’t look for a spouse just anyhow. On TAYRI, no face is shown publicly, and you decide when to share your number.',
    voisins: ['bejaia', 'bouira', 'alger', 'paris'],
  }),
  ville({
    slug: 'bejaia', nom: 'Béjaïa', en: 'Béjaïa', region: 'en Petite Kabylie', regionEn: 'Lesser Kabylie',
    algerie: true,
    lead: 'De Béjaïa à Akbou et dans toute la vallée de la Soummam, tu cherches une personne kabyle sérieuse pour construire ta vie ? TAYRI te présente des profils compatibles, au pays et dans la diaspora.',
    leadEn: 'From Béjaïa to Akbou and across the Soummam valley, are you looking for a serious Kabyle partner to build your life with? TAYRI introduces you to compatible profiles, at home and in the diaspora.',
    chiffre: 'Au 31 décembre 2026, environ vingt-cinq profils publiés vivent à Béjaïa, à Akbou et dans la wilaya. Tu peux chercher près de chez toi, ou t’ouvrir à Tizi Ouzou, Alger, la France et le Canada.',
    chiffreEn: 'As of 31 December 2026, about twenty-five published profiles live in Béjaïa, Akbou and the province. You can look close to home, or open up to Tizi Ouzou, Algiers, France and Canada.',
    contexte: 'Que tu sois de la ville ou d’un village, tu indiques ce qui compte pour toi : la pratique, les études, le lieu de vie après le mariage. Lamia examine chaque profil avant sa publication.',
    contexteEn: 'Whether you are from the town or a village, you say what matters to you: practice, education, where you will live after marriage. Lamia reviews every profile before it is published.',
    voisins: ['tizi-ouzou', 'bouira', 'alger', 'france'],
  }),
  ville({
    slug: 'alger', nom: 'Alger', en: 'Algiers', region: 'et sa région', regionEn: 'its region',
    algerie: true,
    lead: 'Beaucoup de Kabyles vivent et travaillent à Alger, loin de leur village. Si tu y cherches une personne qui partage ta culture, pour te marier, TAYRI te met en relation avec des profils sérieux.',
    leadEn: 'Many Kabyle people live and work in Algiers, far from their village. If you are looking there for someone who shares your culture, to marry, TAYRI connects you with serious profiles.',
    chiffre: 'Au 31 décembre 2026, une quinzaine de profils publiés vivent à Alger. Tizi Ouzou, Bouira et Béjaïa sont à quelques heures de route, et de nombreux membres de France cherchent une personne d’Algérie.',
    chiffreEn: 'As of 31 December 2026, about fifteen published profiles live in Algiers. Tizi Ouzou, Bouira and Béjaïa are a few hours’ drive away, and many members in France are looking for someone from Algeria.',
    contexte: 'Dans une grande ville, on croise beaucoup de monde mais on rencontre rarement la bonne personne. Sur TAYRI, chacun annonce clairement son projet de mariage, et la discussion ne s’ouvre que si vous dites oui tous les deux.',
    contexteEn: 'In a big city you cross paths with many people but rarely meet the right one. On TAYRI, everyone clearly states their marriage plans, and the conversation only opens if you both say yes.',
    voisins: ['tizi-ouzou', 'bejaia', 'bouira', 'marseille'],
  }),
  ville({
    slug: 'bouira', nom: 'Bouira', en: 'Bouira', region: 'et sa wilaya', regionEn: 'its province',
    algerie: true,
    lead: 'À Bouira et dans sa wilaya, tu cherches une personne kabyle sérieuse, en vue du mariage ? TAYRI te présente des profils examinés par Lamia, au pays et dans la diaspora.',
    leadEn: 'In Bouira and its province, are you looking for a serious Kabyle partner with marriage in mind? TAYRI introduces you to profiles reviewed by Lamia, at home and in the diaspora.',
    chiffre: 'Au 31 décembre 2026, une dizaine de profils publiés vivent à Bouira. Avec Tizi Ouzou, Béjaïa et Alger tout proches, et les membres de France, tu as bien plus de choix qu’autour de toi.',
    chiffreEn: 'As of 31 December 2026, about ten published profiles live in Bouira. With Tizi Ouzou, Béjaïa and Algiers close by, and members in France, you have far more choice than around you.',
    contexte: 'Tu dis ce que tu cherches : l’âge, la région, la pratique, le projet de vie. Tu reçois des profils compatibles, et deux oui suffisent pour ouvrir une discussion privée.',
    contexteEn: 'You say what you are looking for: age, region, practice, life plans. You receive compatible profiles, and two yeses are enough to open a private conversation.',
    voisins: ['tizi-ouzou', 'bejaia', 'alger', 'paris'],
  }),
];
