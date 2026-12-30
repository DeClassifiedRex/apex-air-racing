import type { VercelRequest, VercelResponse } from '@vercel/node';
import { handleRoomRequest } from '../server/rooms.js';

export default async function handler(req:VercelRequest,res:VercelResponse) {
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='POST')return res.status(405).json({error:'Use POST'});
  if(Number(req.headers['content-length']||0)>8192)return res.status(413).json({error:'Request too large'});
  const origin=req.headers.origin;
  if(origin){try{if(new URL(origin).host!==req.headers.host)return res.status(403).json({error:'Origin not allowed'});}catch{return res.status(403).json({error:'Invalid origin'});}}
  let body=req.body;
  if(typeof body==='string'){try{body=JSON.parse(body);}catch{return res.status(400).json({error:'Invalid request'});}}
  if(JSON.stringify(body??'').length>8192)return res.status(413).json({error:'Request too large'});
  const result=await handleRoomRequest(body);
  return res.status(result.status).json(result.body);
}
