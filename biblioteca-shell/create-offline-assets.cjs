const fs=require('fs');const path=require('path');const crypto=require('crypto');
const root='/public';const files=[];
function walk(directory){for(const name of fs.readdirSync(directory)){const p=path.join(directory,name);if(fs.statSync(p).isDirectory())walk(p);else files.push(p);}}
walk(root);
const hash=crypto.createHash('sha256');for(const file of files.sort())hash.update(fs.readFileSync(file));
const version=hash.digest('hex').slice(0,16);
const urls=files.map(file=>file.slice(root.length)).filter(file=>file!=='/index.html');urls.push('/');
fs.writeFileSync(root+'/offline-assets.json',JSON.stringify(urls));
fs.writeFileSync(root+'/sw.js',fs.readFileSync('/sw-template.js','utf8').replace('__VERSION__',version));
