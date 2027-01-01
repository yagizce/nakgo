'use strict';
const path = require('node:path');
const catalog = require('../../server/whatsapp/catalog.cjs');
const esbuild = require('esbuild');

module.exports = async function bundle() {
  const result = await esbuild.build({
    entryPoints:[path.join(__dirname,'worker.mjs')],
    bundle:true,write:false,format:'esm',platform:'neutral',external:['node:crypto'],
    banner:{js:"import * as cryptoModule from 'node:crypto';"},
    plugins:[{
      name:'worker-catalog',
      setup(build) {
        build.onLoad({filter:/[\\/]whatsapp[\\/]catalog\.cjs$/},()=>({
          contents:JSON.stringify(catalog),loader:'json'
        }));
        build.onResolve({filter:/^node:crypto$/},()=>({path:'crypto',namespace:'builtin'}));
        build.onLoad({filter:/.*/,namespace:'builtin'},()=>({contents:'module.exports=cryptoModule;'}));
      }
    }]
  });
  return result.outputFiles[0].text;
};
if (require.main === module) module.exports().then(code=>process.stdout.write(code));
