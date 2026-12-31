module.exports=once=>{
 once("if(section==='archive')return messageResult", "if(section==='users'||section==='overview')return messageResult(requireClient().rpc('nakgo_admin_tools',{p_op:section,p_data:{offset,search}}),listingAccount());\n if(section==='archive')return messageResult");
 once("if(s.documents)items.push(item('warn',num(s.documents)+' belge inceleme bekliyor'));","");
};
