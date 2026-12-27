'use strict';
// Textes publics validés extraits de lib/partage.mjs ; aucune donnée membre.
const ACTIONS=Object.freeze({
  "404": {
    "title": "Page introuvable, TAYRI",
    "description": "Cette page n'existe pas, mais ton âme sœur kabyle, elle, t'attend peut-être sur TAYRI.",
    "text": "Cette page s'est perdue en Kabylie",
    "image": "404"
  },
  "accueil": {
    "title": "TAYRI · Rencontres sérieuses et accompagnement",
    "description": "TAYRI : des rencontres sérieuses à ton rythme, des échanges privés et un accompagnement humain. Un espace à deux accompagne aussi la vie de couple.",
    "text": "TAYRI, trouve ton âme sœur kabyle",
    "image": "accueil"
  },
  "annonce": {
    "title": "Annonce de mariage kabyle sur TAYRI",
    "description": "Annonce anonyme examinée par Lamia. Découvre le profil et réponds en toute discrétion sur l'application TAYRI.",
    "text": "Annonce de mariage kabyle",
    "image": "annonce"
  },
  "live": {
    "title": "Live TAYRI d Zwadj, amour et mariage kabyle",
    "description": "Annonces anonymes, débats couple et mariage sans filtre, généralement le soir sur toutes les plateformes avec Lamia Femme Berbère.",
    "text": "LIVE TAYRI d Zwadj, généralement le soir",
    "image": "live"
  },
  "inscription": {
    "title": "Inscription TAYRI, rencontre kabyle sérieuse",
    "description": "Crée ton profil, examiné par Lamia avant publication, et rencontre des Kabyles et Berbères sérieux, en vue du mariage, en France, en Algérie et dans la diaspora.",
    "text": "Rejoins TAYRI, profils examinés par Lamia",
    "image": "inscription"
  },
  "agence": {
    "title": "Agence matrimoniale kabyle, accompagnement par Lamia",
    "description": "Lamia cherche pour toi, examine chaque profil et t'accompagne jusqu'aux familles. Rendez-vous découverte offert.",
    "text": "L'agence matrimoniale de Lamia",
    "image": "agence"
  },
  "boutique": {
    "title": "Boutique Lamia Femme Berbère, bijoux kabyles et livres",
    "description": "Bijoux kabyles, livres et trouvailles choisies par Lamia Femme Berbère.",
    "text": "La boutique de Lamia, bijoux kabyles et livres",
    "image": "boutique"
  },
  "couple": {
    "title": "Espace de couple TAYRI, météo du cœur et mots doux",
    "description": "Jeux d'amour à distance, mots doux et le parcours jusqu'au mariage, pour les amoureux kabyles et berbères.",
    "text": "Notre espace de couple TAYRI",
    "image": "couple"
  },
  "demande": {
    "title": "Et si on se mariait ? La demande sur TAYRI",
    "description": "Prépare ta demande en mariage kabyle et partage ce moment avec la personne que tu aimes, en toute discrétion.",
    "text": "Et si on se mariait ?",
    "image": "demande"
  },
  "histoire": {
    "title": "Lamia Femme Berbère, créatrice de TAYRI",
    "description": "Découvre le parcours de Lamia Femme Berbère, fondatrice de TAYRI, et son travail autour des rencontres et de l’accompagnement humain.",
    "text": "Lamia Femme Berbère, une mémoire, une transmission",
    "image": "histoire"
  }
});
const IMAGE_VERSION="4";
const SITE_NAME="TAYRI";
function escapeHtml(value){return String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);}
function vercelOrigin(){
  const host=String(process.env.VERCEL_URL||'').trim().toLowerCase();
  // Seulement la variable fournie par Vercel : jamais Host, X-Forwarded-Host ou paramètre.
  if(host.length>253||!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+vercel\.app$/.test(host))return null;
  return 'https://'+host;
}
module.exports=function apiApercu(req,res){
  res.setHeader('X-Robots-Tag','noindex, follow');res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Cache-Control','public, max-age=0, s-maxage=300');
  if(req.method!=='GET'){res.statusCode=405;res.setHeader('Allow','GET');res.setHeader('Content-Type','text/plain; charset=utf-8');return res.end('Méthode non autorisée.');}
  const origin=vercelOrigin();
  if(!origin){res.statusCode=503;res.setHeader('Content-Type','text/plain; charset=utf-8');return res.end('Aperçu indisponible : origine de publication non configurée.');}
  let action;try{action=new URL(String(req.url||'/api/apercu'),'https://request.invalid').searchParams.get('action');}catch{action=null;}
  if(!Object.hasOwn(ACTIONS,action||'')){res.statusCode=404;res.setHeader('Content-Type','text/plain; charset=utf-8');return res.end('Aperçu introuvable.');}
  const preset=ACTIONS[action],canonical=origin+'/api/apercu?action='+encodeURIComponent(action),image=origin+'/og/'+preset.image+'.jpg?v='+IMAGE_VERSION;
  const tag=(kind,key,value)=>'<meta '+kind+'="'+key+'" content="'+escapeHtml(value)+'">';
  const html='<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    +'<meta name="robots" content="noindex, follow"><title>'+escapeHtml(preset.title)+'</title>'
    +tag('name','description',preset.description)+'<link rel="canonical" href="'+escapeHtml(canonical)+'">'
    +tag('property','og:title',preset.title)+tag('property','og:description',preset.description)
    +tag('property','og:type','website')+tag('property','og:site_name',SITE_NAME)+tag('property','og:locale','fr_FR')
    +tag('property','og:url',canonical)+tag('property','og:image',image)+tag('property','og:image:secure_url',image)
    +tag('property','og:image:type','image/jpeg')+tag('property','og:image:width','1200')+tag('property','og:image:height','630')
    +tag('property','og:image:alt',preset.text)+tag('name','twitter:card','summary_large_image')
    +tag('name','twitter:title',preset.title)+tag('name','twitter:description',preset.description)
    +tag('name','twitter:image',image)+tag('name','twitter:image:alt',preset.text)
    +'<style>body{margin:0;padding:24px;background:#fffaf3;color:#4c1325;font:17px/1.5 system-ui,sans-serif}main{max-width:1200px;margin:auto}img{display:block;width:100%;height:auto}a{color:#7a1f35}p{margin:16px 0}</style>'
    +'</head><body><main><img src="'+escapeHtml(image)+'" width="1200" height="630" alt="'+escapeHtml(preset.text)+'">'
    +'<p>Aperçu de partage isolé. Cette page ne permet aucune inscription, réservation ou mise en relation.</p><p><a href="/">Voir les dix visuels</a></p></main></body></html>';
  res.statusCode=200;res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(html);
};
