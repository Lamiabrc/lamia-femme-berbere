// Audit statique local : neuf pages par défaut, tout dist avec --toutes. Aucun HTTP ni build.
import { readFile, writeFile, stat, readdir, mkdir } from 'node:fs/promises';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { shareRewriteUrl } from '../lib/partage-routing.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const ORIGIN = 'https://lamia-femme-berbere.com';
const TOUTES = process.argv.includes('--toutes');
const ROUTES_CIBLEES = ['/', '/rencontres/', '/rencontres/swipe/', '/mon-espace/', '/espace-couple/', '/abonnement/', '/agence-matrimoniale/', '/conditions-utilisation/', '/confidentialite/'];
async function pagesGenerees(dir) {
  const files = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) throw new Error('Lien symbolique exclu de l’inventaire');
    const file = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...await pagesGenerees(file));
    else if (entry.isFile() && entry.name.endsWith('.html')) files.push(file);
  }
  return files.sort();
}
const ROUTES = TOUTES ? (await pagesGenerees(DIST)).map(file => '/' + relative(DIST, file).replaceAll('\\', '/').replace(/index\.html$/, '')) : ROUTES_CIBLEES;
const config = JSON.parse(await readFile(join(ROOT, 'vercel.json'), 'utf8'));
const rewrites = (config.rewrites || []).filter(r => typeof r.source === 'string' && typeof r.destination === 'string').map(r => ({
  ...r, pattern: new RegExp('^' + r.source.split(/(:[a-zA-Z_]+)/).map(part => part.startsWith(':') ? '[^/]+' : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('') + '$'),
}));
const decode = s => String(s).replace(/&(?:amp|quot|apos|lt|gt|#39);/g, c => ({'&amp;':'&','&quot;':'"','&apos;':"'",'&lt;':'<','&gt;':'>','&#39;':"'"})[c]).replace(/&#(x[0-9a-f]+|[0-9]+);/gi, (_, n) => String.fromCodePoint(n[0].toLowerCase() === 'x' ? parseInt(n.slice(1),16) : Number(n)));
const attrs = tag => Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)].map(m => [m[1].toLowerCase(), decode(m[2] ?? m[3] ?? m[4])]));
const cache = new Map(), snapshots = new Map(), references = [], processed = new Set(), queue = [], anomalies = [], pages = [];
const local = file => relative(ROOT, file).replaceAll('\\', '/');
async function exists(file) { try { return (await stat(file)).isFile(); } catch(error) { if(['ENOENT','ENOTDIR'].includes(error.code))return false; throw error; } }
async function texte(file) {
  if(!cache.has(file)){const avant=await stat(file);snapshots.set(file,{size:avant.size,mtimeMs:avant.mtimeMs});cache.set(file,await readFile(file,'utf8'));}
  return cache.get(file);
}
async function fichier(pathname) {
  const path = resolve(DIST, '.' + decodeURIComponent(pathname));
  if(path !== DIST && !path.startsWith(DIST + sep))return null;
  for(const candidate of [path,join(path,'index.html'),...(extname(path) ? [] : [path + '.html'])]) if(await exists(candidate))return candidate;
  return null;
}
function ajouter(raw, base, context) {
  let url;
  try { url = new URL(decode(raw), base); }
  catch { references.push({...context,raw,status:'invalid_url'});return; }
  const ref = {...context,raw,url:url.href};
  if(!['http:','https:'].includes(url.protocol))ref.status='excluded_scheme';
  else if(url.origin !== ORIGIN)ref.status='excluded_external';
  else if(context.kind === 'css-url' && raw.startsWith('#'))ref.status='excluded_document_fragment';
  else queue.push({ref,url});
  references.push(ref);
}
function htmlReferences(html, url, file) {
  const source = local(file), add = (raw, context) => ajouter(raw,url,{source,...context});
  const clean = html.replace(/<!--[\s\S]*?-->/g,'').replace(/(<script\b[^>]*>)[\s\S]*?<\/script\s*>/gi,'$1').replace(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi,(_,css)=>{cssReferences(css,url,source);return '';});
  for(const match of clean.matchAll(/<([a-z][a-z0-9:-]*)\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi)){
    const tag=match[1].toLowerCase(), a=attrs(match[0]);
    if(['a','area'].includes(tag)&&Object.hasOwn(a,'href'))add(a.href,{kind:'navigation',tag,attribute:'href'});
    if(tag==='link'&&a.href)add(a.href,{kind:/\b(?:stylesheet|icon|manifest|preload|modulepreload|apple-touch-icon)\b/i.test(a.rel||'')?'resource':'document-link',tag,attribute:'href'});
    if(tag==='use'&&(a.href||a['xlink:href']))add(a.href||a['xlink:href'],{kind:'svg-use',tag,attribute:a.href?'href':'xlink:href'});
    for(const attribute of ['src','poster','data-src'])if(a[attribute]&&['img','script','source','video','audio','iframe','input'].includes(tag))add(a[attribute],{kind:'resource',tag,attribute});
    if(a.srcset){
      if(a.srcset.trim().startsWith('data:'))add(a.srcset,{kind:'resource',tag,attribute:'srcset'});
      else for(const entry of a.srcset.split(',')){const raw=entry.trim().split(/\s+/)[0];if(raw)add(raw,{kind:'resource',tag,attribute:'srcset'});}
    }
    if(tag==='meta'&&a.content&&/^(?:og:image(?::secure_url)?|twitter:image)$/i.test(a.property||a.name||''))add(a.content,{kind:'resource',tag,attribute:'content'});
    if(a.style)cssReferences(a.style,url,source);
  }
}
function cssReferences(css, url, source) {
  const clean=css.replace(/\/\*[\s\S]*?\*\//g,'');
  for(const m of clean.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*?))\s*\)/gi))ajouter((m[1]??m[2]??m[3]).trim(),url,{source,kind:'css-url',attribute:'url()'});
  for(const m of clean.matchAll(/@import\s+(?:"([^"]*)"|'([^']*)')/gi))ajouter(m[1]??m[2],url,{source,kind:'css-import',attribute:'@import'});
}
function jsReferences(js,url,source) {
  // Imports à URL littérale uniquement ; les chemins calculés à l’exécution sont hors périmètre.
  for(const m of js.matchAll(/(?:^|\n)\s*(?:import\s+(?:[^;"'\n]*?\sfrom\s*)?|export\s+[^;"'\n]*?\sfrom\s*)["']([^"']+)["']/g))if(/^(?:\.|\/|https?:)/.test(m[1]))ajouter(m[1],url,{source,kind:'module-import',attribute:'import/from'});
  for(const m of js.matchAll(/\bimport\(\s*["']([^"']+)["']\s*\)/g))if(/^(?:\.|\/|https?:)/.test(m[1]))ajouter(m[1],url,{source,kind:'module-import',attribute:'import()'});
}
async function analyserRessource(file,url) {
  if(processed.has(file))return;processed.add(file);
  const extension=extname(file).toLowerCase(),source=local(file);
  if(extension==='.css')cssReferences(await texte(file),url,source);
  else if(['.js','.mjs'].includes(extension))jsReferences(await texte(file),url,source);
  else if(extension==='.webmanifest'){
    try {const manifest=JSON.parse(await texte(file));for(const entry of [...(manifest.icons||[]),...(manifest.screenshots||[])])if(entry.src)ajouter(entry.src,url,{source,kind:'manifest-resource',attribute:'src'});}
    catch(error){anomalies.push({source,type:'invalid_manifest',message:error.message});}
  }
}
async function ancre(file,hash) {
  const wanted=decodeURIComponent(hash.slice(1));
  if(!wanted||wanted.startsWith(':~:text='))return true;
  const clean=(await texte(file)).replace(/<!--[\s\S]*?-->/g,'').replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi,'');
  return [...clean.matchAll(/<(?:[a-z][a-z0-9:-]*)\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi)].some(m=>{const a=attrs(m[0]);return a.id===wanted||(/^<a\b/i.test(m[0])&&a.name===wanted);});
}
// Ces fragments ouvrent des vues JavaScript ; ils ne désignent pas un id HTML.
// La tolérance est limitée aux trois cibles observées et exige encore leur gestionnaire dans dist.
async function routeJsConnue(file, hash) {
  const target = local(file), wanted = decodeURIComponent(hash.slice(1));
  let script, indice, condition;
  if (target === 'dist/confidences-lamia/index.html' && wanted === 'annonces') {
    script = join(DIST, 'assets/confidences-lamia.js'); indice = "if (h === 'annonces'";
    condition = (await texte(file)).includes('data-annonces-vue');
  } else if (target === 'dist/tableau-de-bord.html' && ['comptes', 'accueil'].includes(wanted)) {
    script = join(DIST, 'tableau.js'); indice = 'const tab = location.hash.slice(1)';
    condition = (await texte(file)).includes(`data-panel="${wanted}"`);
  } else return null;
  if (!condition || !await exists(script)) return null;
  const js = await texte(script), debut = js.indexOf(indice);
  if (debut < 0 || !js.includes(`'${wanted}'`)) return null;
  return { script: local(script), line: js.slice(0, debut).split('\n').length, reason: 'Vue pilotée par le fragment d’URL ; gestionnaire et panneau présents, sans exécution JavaScript.' };
}
function categoriePage(file) {
  const name = relative(DIST, file).replaceAll('\\', '/');
  if (['admin.html', 'admin-bal.html', 'admin-soirees.html', 'pilotage.html', 'tableau-de-bord.html'].includes(name)) return 'administration';
  if (['salle-coaching.html', 'salle-soiree.html'].includes(name)) return 'salle';
  if (/^google[^/]+\.html$/.test(name)) return 'verification-domaine';
  return 'page-generee';
}

for(const route of ROUTES){
  const file=await fichier(route);
  if(!file){anomalies.push({source:route,type:'missing_source_page'});continue;}
  pages.push({ route, file: local(file), langue: route.match(/^\/(en|ar|kab)\//)?.[1] || 'fr', categorie: categoriePage(file) });
  htmlReferences(await texte(file),ORIGIN+route,file);
}
for(let index=0;index<queue.length;index++){
  const {ref,url}=queue[index];
  const rewrite=rewrites.find(r=>r.pattern.test(url.pathname));
  const partage=shareRewriteUrl(url.href);
  if(rewrite||partage){ref.status='excluded_dynamic';ref.reason=rewrite?`vercel.json: ${rewrite.source} → ${rewrite.destination}`:`proxy.js → ${partage.pathname} (${partage.searchParams.get('route')})`;continue;}
  if(url.pathname.startsWith('/api/')){
    const api=resolve(ROOT,'.'+url.pathname.replace(/\/$/,''));
    const handler=(api.startsWith(join(ROOT,'api')+sep))&&((await exists(api+'.mjs'))||(await exists(api+'.js')));
    if(handler){ref.status='excluded_dynamic';ref.reason='Fonction API locale présente ; réponse dynamique non exécutée';continue;}
  }
  let pathname=url.pathname;
  if(pathname.startsWith('/patio')){pathname=pathname.replace(/^\/patio/,'/rencontres');ref.redirect=pathname;ref.redirectEvidence='Redirection permanente /patio(.*) définie dans vercel.json ; réponse HTTP non testée';}
  let file;
  try {file=await fichier(pathname);}catch(error){ref.status='invalid_path';ref.error=error.message;continue;}
  if(!file){ref.status='missing_file';continue;}
  ref.file=local(file);ref.status='verified_static';
  if(url.hash){
    if(['.html','.svg'].includes(extname(file).toLowerCase())){
      ref.anchor=decodeURIComponent(url.hash.slice(1));
      if(!await ancre(file,url.hash)) {
        const routeJs = TOUTES ? await routeJsConnue(file, url.hash) : null;
        if (routeJs) { ref.status = 'verified_js_route'; ref.routeJs = routeJs; }
        else ref.status='missing_anchor';
      }
    }else {ref.fragmentNotChecked='Fragment non HTML/SVG ; fichier uniquement vérifié';}
  }
  if(!['navigation','document-link'].includes(ref.kind))await analyserRessource(file,new URL(url.pathname,url.origin));
}
for(const ref of references)if(['invalid_url','invalid_path','missing_file','missing_anchor'].includes(ref.status))anomalies.push(ref);
// Ne pas déclarer un contrôle stable si un autre processus reconstruit dist pendant la lecture.
for(const [file,avant]of snapshots){
  try {const apres=await stat(file);if(avant.size!==apres.size||avant.mtimeMs!==apres.mtimeMs)anomalies.push({source:local(file),type:'source_changed_during_audit'});}
  catch {anomalies.push({source:local(file),type:'source_removed_during_audit'});}
}
const count=status=>references.filter(r=>r.status===status).length;
const checked=references.filter(r=>r.status==='verified_static');
const uniq=list=>new Set(list).size;
const report={
  checkedAt:new Date().toISOString(),mode:'Analyse statique locale de dist, sans réseau, sans JavaScript exécuté, sans build ni déploiement',
  sourceRoutes:ROUTES,
  dynamicRulesNotExecuted:[
    ...rewrites.map(r=>({source:r.source,destination:r.destination,evidence:'vercel.json rewrites'})),
    {source:'/rencontres/?profil=NUMERO et /rencontres/swipe/?profil=NUMERO',destination:'/api/partage/',evidence:'proxy.js et lib/partage-routing.mjs'},
    {source:'/notre-couple/?onglet=mariage',destination:'/api/partage/',evidence:'proxy.js et lib/partage-routing.mjs'},
    {source:'/api/*',destination:'Fonction .mjs/.js locale correspondante si présente',evidence:'Existence du gestionnaire uniquement ; pas de requête API'},
  ],
  counts:{sourcePagesRequested:ROUTES.length,sourcePagesRead:ROUTES.length-anomalies.filter(a=>a.type==='missing_source_page').length,
    references:references.length,verifiedStaticReferences:checked.length,uniqueVerifiedStaticUrls:uniq(checked.map(r=>r.url)),uniqueVerifiedFiles:uniq(checked.map(r=>r.file)),
    verifiedNavigationReferences:checked.filter(r=>r.kind==='navigation').length,verifiedAnchorReferences:checked.filter(r=>r.anchor!==undefined).length,
    uniqueVerifiedAnchors:uniq(checked.filter(r=>r.anchor!==undefined).map(r=>r.file+'#'+r.anchor)),
    verifiedResourceReferences:checked.filter(r=>!['navigation','document-link'].includes(r.kind)).length,
    externalReferencesNotChecked:count('excluded_external'),otherSchemesNotChecked:count('excluded_scheme'),documentFragmentsNotChecked:count('excluded_document_fragment'),
    dynamicReferencesExcluded:count('excluded_dynamic'),knownJsRouteReferences:count('verified_js_route'),anomalies:anomalies.length},
  limits:[
    TOUTES ? 'Toutes les pages HTML présentes dans dist ont été inventoriées, y compris les langues et administrations.' : 'Navigation extraite uniquement des neuf pages listées ; les pages cibles ne sont pas parcourues récursivement.',
    'Les fichiers cibles et ancres HTML/SVG statiques sont vérifiés sur disque. Les fichiers texte lus doivent rester stables pendant le contrôle. Cela ne prouve ni une réponse HTTP de production ni un comportement authentifié.',
    'Les URL externes, schemes non HTTP et réponses dynamiques connues sont explicitement exclus. Aucun lien externe n’a été ouvert.',
    'CSS url()/@import, imports JavaScript à URL littérale et icônes du manifeste sont suivis localement. Les chemins construits à l’exécution, données du catalogue et ancres créées par JavaScript ne sont pas validés.',
    'Les redirections /patio sont résolues d’après la configuration locale, sans contrôle de leur réponse HTTP.',
    'Trois fragments de console connus sont classés séparément lorsque le panneau et le gestionnaire compilés sont présents. Leur comportement authentifié n’est pas exécuté.',
  ],
  dynamicExclusions:references.filter(r=>r.status==='excluded_dynamic'),anomalies,references,passed:anomalies.length===0,
};
if (TOUTES) {
  const output = join(ROOT, 'docs/audit-site');
  await mkdir(output, { recursive: true });
  const cible = ref => { if (!ref.url && !ref.raw) return null; try { const url = new URL(ref.url || ref.raw, ORIGIN); return url.pathname + (url.hash && !/[0-9a-f]{8}-[0-9a-f-]{27}/i.test(url.hash) ? url.hash : ''); } catch { return null; } };
  const routesJs = references.filter(r => r.status === 'verified_js_route').map(r => ({ source: r.source, cible: cible(r), file: r.file, ...r.routeJs }));
  const inventaire = { parLangue: {}, parCategorie: {} };
  for (const p of pages) { inventaire.parLangue[p.langue] = (inventaire.parLangue[p.langue] || 0) + 1; inventaire.parCategorie[p.categorie] = (inventaire.parCategorie[p.categorie] || 0) + 1; }
  const assaini = { checkedAt: report.checkedAt, command: 'node build/validate-parcours-liens.mjs --toutes', mode: report.mode, counts: report.counts, inventaire, pages, routesJsConnues: routesJs,
    anomalies: anomalies.map(a => ({ source: a.source, type: a.type || a.status, kind: a.kind || null, cible: cible(a), file: a.file || null })),
    limits: report.limits, passed: report.passed, confidentialite: 'Rapport limité aux chemins et compteurs locaux. Aucune session, réponse API, donnée membre, URL externe ou valeur de requête enregistrée.' };
  await writeFile(join(output, 'statique.json'), JSON.stringify(assaini, null, 2) + '\n');
  const groupes = [...new Set(routesJs.map(r => r.cible))].map(cible => { const refs = routesJs.filter(r => r.cible === cible), r = refs[0]; return `| \`${cible}\` | ${refs.length} | \`${r.script}:${r.line}\` | Vue JavaScript, pas une ancre HTML manquante. |`; });
  const lignes = [`# Audit statique local TAYRI`, '', `Date : ${report.checkedAt}. Aucun réseau, build, déploiement ou accès aux données membres.`, '',
    `**${pages.length} pages HTML examinées ; ${report.counts.references} références ; ${anomalies.length} anomalie confirmée.**`, '',
    `Le contrôle vérifie les fichiers locaux, liens et ancres HTML/SVG, CSS, imports de modules à URL littérale et ressources des manifestes. Le rendu visuel, les formulaires et les API authentifiées ne sont pas exécutés.`, '',
    `## Comptes`, '', `- Références statiques vérifiées : ${report.counts.verifiedStaticReferences} (${report.counts.uniqueVerifiedStaticUrls} URL, ${report.counts.uniqueVerifiedFiles} fichiers uniques).`,
    `- Navigation vérifiée : ${report.counts.verifiedNavigationReferences} références ; ancres statiques : ${report.counts.verifiedAnchorReferences}.`,
    `- Ressources vérifiées : ${report.counts.verifiedResourceReferences}.`, `- Routes JavaScript reconnues : ${routesJs.length} références, ${groupes.length} cibles.`,
    `- Hors contrôle réseau : ${report.counts.externalReferencesNotChecked} références externes ; ${report.counts.otherSchemesNotChecked} autres schémas ; ${report.counts.dynamicReferencesExcluded} réponses dynamiques.`, '',
    `## Faux positifs d’ancres expliqués`, '', `| Cible | Références | Preuve locale | Conclusion |`, `|---|---:|---|---|`, ...groupes, '',
    `Le gestionnaire et le panneau sont présents dans dist. Cela ne remplace pas une vérification authentifiée dans le navigateur.`, '',
    `## Pages examinées`, '', `| Route locale | Langue | Catégorie | Fichier |`, `|---|---|---|---|`, ...pages.map(p => `| \`${p.route}\` | ${p.langue} | ${p.categorie} | \`${p.file}\` |`), '',
    `## Limites`, '', ...report.limits.map(l => `- ${l}`), '', `Le contrôle HTTP public séparé est conservé dans [http-public.json](http-public.json). Ses résultats ne sont pas déduits de ce contrôle statique.`, '',
    `Les erreurs de navigation confirmées, s’il y en a, figurent dans [statique.json](statique.json). Les références externes et valeurs de requête ne sont pas consignées.`, ''];
  await writeFile(join(output, 'statique.md'), lignes.join('\n'));
} else await writeFile(join(ROOT,'docs/livraison-1/verification-liens.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({counts:report.counts,passed:report.passed,anomalies},null,2));
if(!report.passed)process.exitCode=1;
