import {readFileSync,writeFileSync} from 'node:fs';
const client = readFileSync(new URL('client.js',import.meta.url),'utf8').trim().replaceAll('\r\n','\n');
writeFileSync(new URL('client.inc',import.meta.url),client.split('\n').map(s=>JSON.stringify(s+'\n')).join('\n')+'\n');
