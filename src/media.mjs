const IMAGE_TYPES=['image/png','image/jpeg','image/webp'];
const VIDEO_TYPES=['video/mp4','video/webm'];
export const MEDIA_TYPES=[...IMAGE_TYPES,...VIDEO_TYPES];
export const MAX_ASSET_BYTES=15*1024*1024;
export const MAX_BACKUP_BYTES=100*1024*1024;

export const deviceOnlyAsset=kind=>kind==='view'||kind==='media';
export function supportsAssetType(kind,type){
  if(kind==='media')return MEDIA_TYPES.includes(type);
  if(kind==='poster'||kind==='view')return IMAGE_TYPES.includes(type);
  return kind==='ticket'&&(type==='application/pdf'||IMAGE_TYPES.includes(type));
}

export function normaliseMedia(rows){
  if(!Array.isArray(rows))return [];
  const media=new Map();
  for(const row of rows.slice(0,100)){
    if(!row||typeof row.id!=='string'||!/^[-\w]{1,200}$/.test(row.id))continue;
    media.set(row.id,{
      id:row.id, caption:typeof row.caption==='string'?row.caption.trim().slice(0,500):'',
      captured:typeof row.captured==='string'?row.captured.slice(0,10):'',
      favorite:row.favorite===true, digest:typeof row.digest==='string'&&/^[0-9a-f]{64}$/.test(row.digest)?row.digest:''
    });
  }
  return [...media.values()];
}
export async function mediaChecksum(blob){
  const bytes=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
  return Array.from(new Uint8Array(bytes),byte=>byte.toString(16).padStart(2,'0')).join('');
}
