import {getStore} from '@netlify/blobs';
import {handle} from '../../server/github.mjs';

export const config = { path: '/access/*' };
export default async function access(request,context){
  const siteURL=Netlify.env.get('URL');
  if(!siteURL || context.deploy?.context!=='production' || new URL(request.url).origin!==new URL(siteURL).origin)
    return new Response('Production only',{status:403,headers:{'Cache-Control':'no-store'}});
  return handle(request,{
    origin:new URL(siteURL).origin,
    store:getStore({name:'teacher-login-live',consistency:'strong'})
  });
}
