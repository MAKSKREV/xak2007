import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=new URL('../',import.meta.url);
const get=name=>readFile(new URL(name,root),'utf8');
const [html,css,design,data,core,communityLogic,communityUI,sourcePresets,collectorUI,snapshot,recommendations,accountUI,app,svg]=await Promise.all(['dist/index.html','dist/style.css','dist/design.css','dist/data.js','dist/core.js','dist/community.js','dist/community-ui.js','dist/source-presets.js','dist/collector-ui.js','dist/feed-snapshot.js','dist/recommendations.js','dist/account-ui.js','dist/app.js','dist/favicon.svg'].map(get));
let snapshotCode=snapshot;
try{const directory=process.env.COLLECTOR_DATA_DIR||fileURLToPath(new URL('runtime/collector/',root));const stored=JSON.parse(await readFile(path.join(directory,'collector.json'),'utf8'));if(Array.isArray(stored.publishedEvents))snapshotCode='export const IMPORTED_SNAPSHOT='+JSON.stringify(stored.publishedEvents)+';';}catch(err){if(err.code!=='ENOENT')throw new Error('Не удалось прочитать опубликованные события для экспорта.');}
const plain=code=>code.replace(/^import .*;\s*$/gm,'').replace(/^export /gm,'');
const script=[plain(data),plain(core),'const e=escapeHTML;',plain(communityLogic),plain(communityUI),plain(sourcePresets),plain(collectorUI),plain(snapshotCode),plain(recommendations),plain(accountUI),plain(app)].join('\n').replace(/<\/script/gi,'<\\/script');
const single=html.replace('<link rel="stylesheet" href="./style.css">',()=>`<style>${css}</style>`).replace('<link rel="stylesheet" href="./design.css">',()=>`<style>${design}</style>`).replace('<script type="module" src="./app.js"></script>',()=>`<script type="module">${script}</script>`).replace('href="./favicon.svg"',`href="data:image/svg+xml,${encodeURIComponent(svg)}"`);
await mkdir(new URL('portable/',root),{recursive:true});
await writeFile(new URL('portable/vne-pary.html',root),single);
console.log('Готово: portable/vne-pary.html');
