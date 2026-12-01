import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {writeFile} from 'node:fs/promises';
import {createStore} from './store.mjs';
import {createCollector} from './collector.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const store=createStore(process.env.COLLECTOR_DATA_DIR||path.join(root,'runtime/collector'));
const collector=createCollector(store);
try{const summary=await collector.run(),state=await store.read();await writeFile(path.join(root,'dist/feed-snapshot.js'),'export const IMPORTED_SNAPSHOT='+JSON.stringify(state.publishedEvents)+';\n');console.log(JSON.stringify({summary,status:await collector.status()},null,2));if(summary.checked&&summary.errors===summary.checked)process.exitCode=1;}catch(err){console.error(err.message);process.exitCode=1;}
