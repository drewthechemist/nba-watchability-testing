import type {ShadowDatabase,ShadowTransaction} from "./shadow_persistence.ts";
import type {ShadowStore} from "./shadow_storage.ts";
import type {Observation,FinalGame} from "./shadow_outcomes.ts";
// Driver must pin a single connection for the complete transaction.
export interface PgConnection {
 query<T>(sql:string,params?:readonly unknown[]):Promise<{rows:T[]}>;
 release():void;
}
export interface PgPool {connect():Promise<PgConnection>}
export function postgresShadowDatabase(pool:PgPool):ShadowDatabase {
 return {async transaction<T>(work:(tx:ShadowTransaction)=>Promise<T>):Promise<T>{
  const c=await pool.connect();
  let began=false;
  try {
   await c.query("BEGIN");began=true;
   // Serialize all versions because completed outcomes are shared.
   await c.query("SELECT pg_advisory_xact_lock(721504, 1)");
   const tx:ShadowTransaction={
    async load(version,cutoff):Promise<ShadowStore>{
     const obs=await c.query<Observation>("SELECT game_id::float8,player_id::float8,extract(epoch from observed_at)::float8 AS observed_at,elapsed::float8,points,tier FROM hooptensity_predictive_private.observations WHERE model_version=$1 AND observed_at>=to_timestamp($2) ORDER BY observed_at,game_id,player_id LIMIT 100001",[version,cutoff]);
     const finals=await c.query<FinalGame>("SELECT game_id::float8,extract(epoch from observed_at)::float8 AS observed_at,true AS completed,coverage,players FROM hooptensity_predictive_private.final_games WHERE observed_at>=to_timestamp($1) ORDER BY game_id LIMIT 10001",[cutoff]);
     return {observations:obs.rows,finals:finals.rows};
    },
    async reportGames(version,cutoff,windowStart,now){
     const f=await c.query<{game_id:number}>("SELECT game_id::float8 FROM hooptensity_predictive_private.final_games WHERE observed_at>=to_timestamp($1) ORDER BY game_id LIMIT 10001",[windowStart]);
     if(f.rows.length>10000)throw Error("report game capacity exceeded");
     const counts=await c.query<{unresolved:number;future:boolean}>("SELECT (SELECT count(DISTINCT o.game_id)::int FROM hooptensity_predictive_private.observations o WHERE o.model_version=$1 AND o.observed_at>=to_timestamp($2) AND NOT EXISTS (SELECT 1 FROM hooptensity_predictive_private.final_games f WHERE f.game_id=o.game_id AND f.observed_at>=to_timestamp($2))) AS unresolved, EXISTS (SELECT 1 FROM hooptensity_predictive_private.final_games WHERE observed_at>to_timestamp($3)) AS future",[version,cutoff,now]);
     if(counts.rows.length!==1||counts.rows[0].future)throw Error("invalid report snapshot");
     return {gameIds:f.rows.map(r=>r.game_id),unresolvedGames:counts.rows[0].unresolved};
    },
    async loadGames(version,cutoff,gameIds):Promise<ShadowStore>{
     const obs=await c.query<Observation>("SELECT game_id::float8,player_id::float8,extract(epoch from observed_at)::float8 AS observed_at,elapsed::float8,points,tier FROM hooptensity_predictive_private.observations WHERE model_version=$1 AND game_id=ANY($3::bigint[]) AND observed_at>=to_timestamp($2) ORDER BY observed_at,game_id,player_id LIMIT 100001",[version,cutoff,gameIds]);
     const finals=await c.query<FinalGame>("SELECT game_id::float8,extract(epoch from observed_at)::float8 AS observed_at,true AS completed,coverage,players FROM hooptensity_predictive_private.final_games WHERE game_id=ANY($2::bigint[]) AND observed_at>=to_timestamp($1) ORDER BY game_id LIMIT 10001",[cutoff,gameIds]);
     return {observations:obs.rows,finals:finals.rows};
    },
    async insertObservations(version,rows){
     for(let i=0;i<rows.length;i+=1000){
      const params:unknown[]=[];
      const values=rows.slice(i,i+1000).map(o=>{
       const n=params.length;
       params.push(version,o.game_id,o.player_id,o.observed_at,o.elapsed,o.points,o.tier);
       return "("+["$"+(n+1),"$"+(n+2),"$"+(n+3),"to_timestamp($"+(n+4)+")","$"+(n+5),"$"+(n+6),"$"+(n+7)].join(",")+")";
      });
      await c.query("INSERT INTO hooptensity_predictive_private.observations(model_version,game_id,player_id,observed_at,elapsed,points,tier) VALUES "+values.join(","),params);
     }
    },
    async insertFinals(rows){
     for(const f of rows)await c.query("INSERT INTO hooptensity_predictive_private.final_games(game_id,observed_at,coverage,players) VALUES ($1,to_timestamp($2),$3,$4::jsonb)",[f.game_id,f.observed_at,f.coverage,JSON.stringify(f.players)]);
    }
   };
   const result=await work(tx);
   await c.query("COMMIT");began=false;return result;
  }catch(e){if(began)await c.query("ROLLBACK");throw e;}finally{c.release();}
 }};
}
