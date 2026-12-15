import {reviewSpotifyTracks} from './event-setlist.mjs';

const authBase='https://accounts.spotify.com';
const apiBase='https://api.spotify.com/v1';
const randomValue=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');

export async function spotifyAuthorization(clientId,redirectUri){
 if(!clientId||!redirectUri)throw Error('Spotify app configuration is missing.');
 const verifier=randomValue(),state=randomValue();
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier));
 const challenge=btoa(String.fromCharCode(...new Uint8Array(hash))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
 const url=new URL(authBase+'/authorize');
 url.search=new URLSearchParams({client_id:clientId,response_type:'code',redirect_uri:redirectUri,state,scope:'playlist-modify-private',code_challenge_method:'S256',code_challenge:challenge});
 return {url:url.href,verifier,state};
}

async function jsonRequest(url,options,fetcher){
 const response=await fetcher(url,options);
 const body=await response.json().catch(()=>({}));
 if(!response.ok)throw Error(body.error?.message||body.error_description||`Spotify returned ${response.status}.`);
 return body;
}

export async function spotifyToken({clientId,redirectUri,code,verifier},fetcher=fetch){
 return jsonRequest(authBase+'/api/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:clientId,grant_type:'authorization_code',code,redirect_uri:redirectUri,code_verifier:verifier})},fetcher);
}

export function playlistTrackUris(gig){
 const rows=reviewSpotifyTracks(gig.customSetlist,gig.setlistTracks,gig.artist);
 if(!rows.length)throw Error('Add the event setlist first.');
 if(rows.some(row=>!row.trackUrl))throw Error('Match every setlist song to a Spotify track before creating the playlist.');
 return rows.map(row=>'spotify:track:'+new URL(row.trackUrl).pathname.split('/')[2]);
}

export async function createSpotifyEventPlaylist(gig,accessToken,fetcher=fetch){
 if(gig.setlistPlaylistUrl)throw Error('This show already has a playlist link. Review it before creating another.');
 const uris=playlistTrackUris(gig),headers={Authorization:'Bearer '+accessToken,'Content-Type':'application/json'};
 const name=`${gig.artist} · ${gig.date} · ${gig.venue} | Mosh Moth`;
 const playlist=await jsonRequest(apiBase+'/me/playlists',{method:'POST',headers,body:JSON.stringify({name:name.slice(0,100),description:`Event setlist for ${gig.artist} at ${gig.venue} on ${gig.date}.`,public:false})},fetcher);
 if(!/^[A-Za-z0-9]+$/.test(playlist.id||''))throw Error('Spotify did not return a playlist ID.');
 const url=playlist.external_urls?.spotify||`https://open.spotify.com/playlist/${playlist.id}`;
 for(let i=0;i<uris.length;i+=100){
  try{await jsonRequest(`${apiBase}/playlists/${playlist.id}/items`,{method:'POST',headers,body:JSON.stringify({uris:uris.slice(i,i+100)})},fetcher);}
  catch(error){error.playlistUrl=url;throw error;}
 }
 return url;
}
