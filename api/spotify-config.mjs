export default function handler(req,res){
 res.setHeader('Content-Type','application/json');
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='GET'){res.statusCode=405;res.setHeader('Allow','GET');return res.end(JSON.stringify({error:'Use GET.'}));}
 const clientId=process.env.SPOTIFY_CLIENT_ID||'',redirectUri=process.env.SPOTIFY_REDIRECT_URI||'';
 res.statusCode=200;
 res.end(JSON.stringify({configured:!!(clientId&&redirectUri),clientId,redirectUri}));
}
