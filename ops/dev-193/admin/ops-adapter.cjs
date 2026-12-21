module.exports=once=>{
 const code=require('node:fs').readFileSync(require('node:path').join(__dirname,'ops-panel.js'),'utf8');

 once('    function frame(content,authorized=false){',code+'\n    function frame(content,authorized=false){');
 once("if(section==='archive')return messageResult", "if(section==='users'||section==='overview')return messageResult(requireClient().rpc('nakgo_admin_tools',{p_op:section,p_data:{offset,search}}),listingAccount());\n if(section==='tools')return messageResult(requireClient().rpc('nakgo_admin_tools',query),listingAccount());\n if(section==='archive')return messageResult");
 once("adminIcon(key)+'<span", "adminIcon(({operations:'stats',privacy:'security'})[key]||key)+'<span");
 once("'+titles[section]+'</b>", "'+(titles[section]||({case:'KVKK',settings:'Ayarlar',listing:'İlan düzenleme',history:'Kullanıcı geçmişi'})[section])+'</b>");
 once("if(section==='stats'&&tip>=0)showTip();","if(section==='stats'&&tip>=0)showTip();bindTools();");
 once("if(!['overview','users','listings','archive','moderation'", "if(['operations','privacy','history','listing','settings','case'].includes(section))return loadTools(ticket);\n if(!['overview','users','listings','archive','moderation'");
 once("if(section==='live'){frame(liveHTML(),true);return;}","if(['operations','privacy','history','listing','settings','case'].includes(section))return toolsView();if(section==='live'){frame(liveHTML(),true);return;}");
 once("'<h4>Hesap bilgileri</h4>'+grid", "toolBtn('history','Geçmiş ve faaliyet engeli')+'<h4>Hesap bilgileri</h4>'+grid");
 once("act+ownerLink+holdBtn", "act+ownerLink+holdBtn+(row.source==='manual'&&row.status==='active'&&!row.removed?toolBtn('listing','İlanı düzenle'):'')");
 once("(!row.banned&&!row.suspended&&row.verified!==false?btn('grant_admin','Yönetici yap','primary'):'')+","");
 once("if(s.documents)items.push(item('warn',num(s.documents)+' belge inceleme bekliyor'));","");
 once("const userState=row=>row.owner?", "const userState=row=>row.limited?['Faaliyet engeli','bad']:row.owner?");
 once("const act=row.protected?", "const act=row.limited?'<span class=\"adm-note\">Engel var</span>':row.protected?");
 once("else if(row.protected)act=", "else if(row.limited)act='';else if(row.protected)act=");
 once("const summary=row.owner?", "const summary=row.limited?'Faaliyet engeli var. Süre ve kaldırma için geçmişi aç.':row.owner?");
};
