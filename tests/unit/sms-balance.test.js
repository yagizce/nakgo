module.exports=({run})=>run('SMS bakiye uyarıları', (r,ok)=>{
    for(const [amount,expected] of [[1001,'Normal'],[1000,'%20'],[501,'%20'],[500,'%10'],[0,'tükendi'],[-1,'alınamadı']]){
        ok(r('return smsBalanceHTML({remaining:'+amount+',capacity:5000})').includes(expected),'kalan '+amount);
    }
});
