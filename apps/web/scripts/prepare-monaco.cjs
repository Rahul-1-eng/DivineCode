const { cpSync, mkdirSync, copyFileSync } = require('node:fs');
const path = require('node:path');
const root = path.dirname(require.resolve('monaco-editor/package.json'));
const dest = path.resolve(__dirname, '../public/vendor/monaco');
mkdirSync(dest, {recursive:true});
cpSync(path.join(root,'min/vs'), path.join(dest,'vs'), {recursive:true});
copyFileSync(path.join(root,'LICENSE'), path.join(dest,'LICENSE'));
