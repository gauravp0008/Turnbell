// Embed the same queue logic, UI and licensed assets in a portable demo.
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
const read = path => readFileSync('public/' + path, 'utf8').replaceAll('\r\n', '\n');
const data = (file, mime) => 'data:' + mime + ';base64,' + readFileSync('public/' + file).toString('base64');
const mark = data('mark.svg', 'image/svg+xml');
const css = read('style.css').replace(/fonts\/[\w-]+\.woff/g, file => data(file,'font/woff'));
const code = ['queue','icons','language','app'].map(name => read(name+'.js')
  .replace(/^import .*;$/gm,'').replace(/^export /gm,'')).join('\n')
  .replaceAll('src="mark.svg"', 'src="'+mark+'"');
const licenses = ['dm-sans','space-grotesk'].map(font => read('fonts/'+font+'-OFL.txt')).join('\n');
const html = read('index.html').replace('<html lang="en">','<html lang="en" data-demo>')
  .replace('href="mark.svg"', 'href="'+mark+'"')
  .replace('<link rel="stylesheet" href="style.css">', () => '<style>'+css+'</style>')
  .replace('<script type="module" src="app.js"></script>', () =>
    '<script>\n"use strict";\n'+code+'\n</script>\n<!--\n'+licenses.replace(/--+/g, '—')+'\n-->');
mkdirSync('dist',{recursive:true});
writeFileSync('dist/Turnbell-Demo.html', html);
