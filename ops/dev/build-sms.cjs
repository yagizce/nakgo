const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const run=file=>require('node:child_process').execFileSync(process.execPath,[file],{cwd:root,stdio:'inherit'});
run('tools/bundle.js');
run('tools/whatsapp-web-output.js');
const rules=require('../../vercel.json').headers;
const lines=[];
for(const {source,headers} of rules){
    lines.push(source==='/(.*)'?'/*':source);
    for(let {key,value} of headers){
        if(key==='Content-Security-Policy'){
            value=value.replace('script-src ', 'frame-src https://challenges.cloudflare.com; script-src https://challenges.cloudflare.com ')
                .replace('https://*.supabase.co wss://*.supabase.co','https://axkotffqrsddbrazhcwj.supabase.co wss://axkotffqrsddbrazhcwj.supabase.co');
            if(!value.includes('frame-src https://challenges.cloudflare.com')||value.includes('*.supabase.co'))throw Error('DEV CSP');
        }
        lines.push('  '+key+': '+value);
    }
}
fs.writeFileSync(path.join(root,'public/_headers'),lines.join('\n')+'\n');
