export const PERMS = {};
export const GEN_USE = {};
export const GEN_DEFAULT_INTERVAL = 60;
export const HARD_MAX_TOKENS = 15000;
export const HARD_MIN_INTERVAL = 30;

export function ensurePerms(id){
  if(!PERMS[id]) PERMS[id] = { story:false, cards:false, files:false, net:[], gen:{ interval:GEN_DEFAULT_INTERVAL, unlimited:false }, blockedUntil:0 };
  if(!PERMS[id].gen) PERMS[id].gen = { interval:GEN_DEFAULT_INTERVAL, unlimited:false };
  return PERMS[id];
}

export function genCanRun(id, tokens){
  const p = ensurePerms(id);
  if(tokens > HARD_MAX_TOKENS) return { ok:false, reason:"hard_limit" };
  if(Date.now() < p.blockedUntil) return { ok:false, reason:"blocked" };
  if(p.gen.unlimited) return { ok:true, u: GEN_USE[id] || { tokens:0, requests:0, resetAt:0 } };
  
  const u = GEN_USE[id] = GEN_USE[id] || { tokens:0, requests:0, resetAt:Date.now()+p.gen.interval*1000 };
  if(Date.now() >= u.resetAt){ u.tokens=0; u.requests=0; u.resetAt=Date.now()+p.gen.interval*1000; }
  
  if(u.tokens + tokens > HARD_MAX_TOKENS) return { ok:false, reason:"limit", u };
  return { ok:true, u };
}

export function genCommit(id, tokens){
  const u = GEN_USE[id]; if(!u) return;
  u.tokens += tokens; u.requests += 1;
}