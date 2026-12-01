import {createCommunityStore} from '../community/store.mjs';
import {fileURLToPath} from 'node:url';
const username=process.argv[2]?.toLowerCase();
if(!username)throw new Error('Укажите логин: node scripts/editor.mjs username');
const store=createCommunityStore(process.env.COMMUNITY_DATA_DIR||fileURLToPath(new URL('../runtime/community',import.meta.url)));
await store.mutate(data=>{const user=data.users.find(u=>u.username===username);if(!user)throw new Error('Сначала зарегистрируйте этот аккаунт.');user.role='editor';});
console.log('Права редактора выданы: '+username+'. Теперь запустите сервер.');
