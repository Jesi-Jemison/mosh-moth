// Version 1: magic, 16-byte salt, 12-byte IV, then AES-GCM ciphertext and tag.
// The version selects fixed KDF parameters; imported files cannot choose a work factor.
const MAGIC=new TextEncoder().encode('MOSHMOTH1');
const SALT_BYTES=16;
const IV_BYTES=12;
const HEADER_BYTES=MAGIC.length+SALT_BYTES+IV_BYTES;
export const MAX_ARCHIVE_BYTES=150*1024*1024;

export function isEncryptedBackup(bytes){
  return MAGIC.every((byte,index)=>bytes[index]===byte);
}
async function backupKey(passphrase,salt,usage){
  const input=new TextEncoder().encode(passphrase);
  const secret=await crypto.subtle.importKey('raw',input,'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},
    secret,{name:'AES-GCM',length:256},false,[usage]);
}
export async function encryptBackup(backup,passphrase){
  if(typeof passphrase!=='string'||passphrase.length<12||passphrase.length>256)throw Error('Use a passphrase between 12 and 256 characters.');
  const plaintext=new TextEncoder().encode(JSON.stringify(backup));
  if(plaintext.length+HEADER_BYTES+16>MAX_ARCHIVE_BYTES)throw Error('This vault is too large for a single restorable archive.');
  const header=new Uint8Array(HEADER_BYTES);
  header.set(MAGIC);
  const salt=header.subarray(MAGIC.length,MAGIC.length+SALT_BYTES);
  const iv=header.subarray(MAGIC.length+SALT_BYTES);
  crypto.getRandomValues(salt);
  crypto.getRandomValues(iv);
  const key=await backupKey(passphrase,salt,'encrypt');
  const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:header},key,plaintext);
  return new Blob([header,ciphertext],{type:'application/octet-stream'});
}
export async function decryptBackup(bytes,passphrase){
  if(!isEncryptedBackup(bytes)||bytes.length<=HEADER_BYTES+16||bytes.length>MAX_ARCHIVE_BYTES)throw Error('This encrypted backup could not be read.');
  if(typeof passphrase!=='string'||!passphrase||passphrase.length>256)throw Error('Enter the archive passphrase.');
  const header=bytes.subarray(0,HEADER_BYTES);
  const salt=header.subarray(MAGIC.length,MAGIC.length+SALT_BYTES);
  const iv=header.subarray(MAGIC.length+SALT_BYTES);
  const key=await backupKey(passphrase,salt,'decrypt');
  let plaintext;
  try{
    plaintext=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:header},key,bytes.subarray(HEADER_BYTES));
  }catch{throw Error('Could not unlock this backup. Check the passphrase or try another copy.');}
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(plaintext));
}
