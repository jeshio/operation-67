import { randomInt, randomUUID } from 'node:crypto';
import postgres from 'postgres';
import type { Account, Provider, Save } from '../../src/account';
import { RequestError } from '../security';

export const sessionSeconds=30*24*3600;
export interface AccountStore {
  login(provider:Provider,subject:string,digest:string,previous?:string):Promise<void>;
  find(digest:string):Promise<Account|null>;
  hasSession(digest:string,accountId:string):Promise<boolean>;
  write(digest:string,id:string,revision:number,name:string,save:Save):Promise<Account>;
  logout(digest:string):Promise<void>;
  close():Promise<void>;
}
export function pgAccounts(url:string):AccountStore{
  const sql=postgres(url,{max:4,connect_timeout:3,idle_timeout:20,
    connection:{statement_timeout:4000,lock_timeout:2000},onnotice:()=>{}});
  return {
    async login(provider,subject,digest,previous){
      await sql.begin(async tx=>{
        await tx`DELETE FROM game_sessions WHERE expires_at<=now()`;
        if(previous)await tx`DELETE FROM game_sessions WHERE digest=${previous}`;
        const [row]=await tx`
          INSERT INTO game_accounts (id,provider,subject) VALUES (${randomUUID()},${provider},${subject})
          ON CONFLICT (provider,subject) DO UPDATE SET subject=EXCLUDED.subject RETURNING id`;
        await tx`INSERT INTO game_sessions (digest,account_id,expires_at)
          VALUES (${digest},${row.id},now()+${sessionSeconds} * interval '1 second')`;
      });
    },
    async hasSession(digest,accountId){
      // Check only session membership. Analytics never needs the player's save.
      const rows=await sql`SELECT 1 FROM game_sessions
        WHERE digest=${digest} AND account_id=${accountId} AND expires_at>now()`;
      return rows.length===1;
    },
    async find(digest){
      const [row]=await sql<Account[]>`
        SELECT a.id,provider,name,suffix,revision,save,rename_after::text AS "renameAfter"
        FROM game_accounts a JOIN game_sessions s ON s.account_id=a.id
        WHERE s.digest=${digest} AND expires_at>now()`;
      return row??null;
    },
    async write(digest,id,revision,name,save){
      // A stale device must never overwrite a later save, even after switching accounts in another tab.
      for(let attempt=0;attempt<12;attempt++){
        const suffix=attempt<8?String(randomInt(10000)).padStart(4,'0'):String(randomInt(10000,100000));
        try{
          const [row]=await sql<Account[]>`
            UPDATE game_accounts a SET name=${name},name_key=${name.toLowerCase()},
              suffix=CASE WHEN name IS DISTINCT FROM ${name} THEN ${suffix} ELSE suffix END,
              rename_after=CASE WHEN name<>${name} THEN now()+interval '30 days' ELSE rename_after END,
              save=${JSON.stringify(save)}::text::jsonb,revision=revision+1
            WHERE id=${id} AND revision=${revision}
              AND (name IS NULL OR name=${name} OR rename_after IS NULL OR rename_after<=now())
              AND EXISTS(SELECT 1 FROM game_sessions WHERE digest=${digest} AND account_id=a.id AND expires_at>now())
            RETURNING id,provider,name,suffix,revision,save,rename_after::text AS "renameAfter"`;
          if(row)return row;
          const current=await this.find(digest);
          if(!current||current.id!==id)throw new RequestError(401,'SESSION');
          if(current.revision!==revision)throw new RequestError(409,'CONFLICT');
          throw new RequestError(409,'RENAME_LIMIT');
        }catch(error){
          if(!(error instanceof sql.PostgresError)||error.code!=='23505')throw error;
        }
      }
      throw new RequestError(409,'NAME_BUSY');
    },
    async logout(digest){await sql`DELETE FROM game_sessions WHERE digest=${digest}`;},
    async close(){await sql.end({timeout:2});},
  };
}
