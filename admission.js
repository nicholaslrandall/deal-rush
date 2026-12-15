// Only Nexus issues game-specific admission after Google sign-in and username confirmation.
const crypto=require('node:crypto');
module.exports=function admission(ticket,game){
 const key=process.env.NEXUS_KEY;
 if(!key||typeof ticket!=='string'||ticket.length>2048)return null;
 const parts=ticket.split('.');
 if(parts.length!==2)return null;
 const expected=crypto.createHmac('sha256',key).update('seat.'+parts[0]).digest('base64url');
 const sig=Buffer.from(parts[1]);
 if(sig.length!==expected.length||!crypto.timingSafeEqual(sig,Buffer.from(expected)))return null;
 try{
  const v=JSON.parse(Buffer.from(parts[0],'base64url').toString());
  return v.game===game&&v.uid&&v.name&&v.nx&&v.exp>Date.now()?v:null;
 }catch{return null}
};
