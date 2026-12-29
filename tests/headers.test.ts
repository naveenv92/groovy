import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('CSP permits the exact Apple hosts used by client discovery',()=>{
 const headers=readFileSync('public/_headers','utf8');
 const connect=headers.match(/connect-src ([^;]+)/)?.[1].split(/\s+/);
 assert.deepEqual(connect,["'self'",'https://itunes.apple.com','https://rss.marketingtools.apple.com']);
 assert.match(headers,/script-src 'self';/);
});
