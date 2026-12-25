import postgres from 'postgres';

export interface Tags {source:string;campaign:string;content:string}
export interface Cost extends Tags {day:string;kopecks:number}
export interface Hit extends Tags {
  visitor:string; action:'stop'|'visit'|'hangar'|'play'|'wave'|'boss'|'victory'|'invite'; battle?:string;
}
export type AnalyticsStore=ReturnType<typeof analyticsStore>;
export const dayAt=(now:number)=>new Date(now+3*3600000).toISOString().slice(0,10);

export function analyticsStore(url:string){
  const sql=postgres(url,{max:3,connect_timeout:3,idle_timeout:20,
    connection:{statement_timeout:5000,lock_timeout:1500},onnotice:()=>{}});
  return {
    async record({visitor,source,campaign,content,action,battle}:Hit,now=Date.now()){
      const day=dayAt(now),at=new Date(now),playing=!!battle;
      await sql.begin(async tx=>{
        // Serialize tabs for this browser. A reconnect repeats a round ID, not a start.
        await tx`INSERT INTO audience(visitor,acquired,source,campaign,content)
          VALUES(${visitor},${day},${source},${campaign},${content}) ON CONFLICT DO NOTHING`;
        const [row]=await tx`SELECT last_play,last_battle FROM audience WHERE visitor=${visitor} FOR UPDATE`;
        let starts=0,seconds=0;
        if(battle){
          const stopping=action==='stop';
          if(stopping&&(row.last_battle!==battle||!row.last_play||row.last_play>at))return;
          const inserted=await tx`INSERT INTO audience_rounds VALUES(${visitor},${battle}) ON CONFLICT DO NOTHING RETURNING 1`;
          starts=inserted.length;
          // Credit short foreground intervals once, even with simultaneous tabs.
          const gap=row.last_play?now-row.last_play.getTime():0;
          if(gap>0&&gap<=45000&&row.last_battle===battle)seconds=Math.round(gap/1000);
          await tx`UPDATE audience SET first_play=coalesce(first_play,${day}),last_battle=${battle},last_play=${stopping?null:at}
            WHERE visitor=${visitor} AND (last_play IS NULL OR last_play<=${at})`;
        }
        await tx`INSERT INTO audience_daily AS d(visitor,day,hangar,played,wave,boss,victory,invite,starts,seconds)
          VALUES(${visitor},${day},${action!=='visit'},${playing},${action==='wave'},${action==='boss'},${action==='victory'},${action==='invite'},${starts},${seconds})
          ON CONFLICT (visitor,day) DO UPDATE SET
            hangar=d.hangar OR excluded.hangar,played=d.played OR excluded.played,
            wave=d.wave OR excluded.wave,boss=d.boss OR excluded.boss,
            victory=d.victory OR excluded.victory,invite=d.invite OR excluded.invite,
            starts=d.starts+excluded.starts,seconds=d.seconds+excluded.seconds`;
      });
    },
    async expire(now=Date.now()){
      // Delete only browser history. The owner's daily spend stays independent.
      return (await sql`DELETE FROM audience WHERE visitor IN (
        SELECT visitor FROM audience WHERE acquired<${dayAt(now)}::date-179
        ORDER BY acquired LIMIT 500
      )`).count;
    },
    async cost({day,source,campaign,content,kopecks}:Cost){
      await sql`INSERT INTO audience_cost VALUES(${day},${source},${campaign},${content},${kopecks})
        ON CONFLICT(day,source,campaign,content) DO UPDATE SET kopecks=excluded.kopecks`;
    },
    async live(now=Date.now()){
      const today=dayAt(now);
      const [counts]=await sql`SELECT
        count(distinct visitor) FILTER (WHERE day=${today})::int AS dau,
        count(distinct visitor) FILTER (WHERE day>${today}::date-7)::int AS wau,
        count(distinct visitor)::int AS mau,
        (SELECT count(*)::int FROM audience WHERE last_play>${new Date(now-45000)}) AS online
        FROM audience_daily WHERE played AND day BETWEEN ${today}::date-29 AND ${today}`;
      return {today,...counts};
    },
    async report(from:string,to:string,source:string,now=Date.now()){
      const today=dayAt(now);
      const daily=await sql`SELECT day::text,
        count(*)::int AS visitors,count(*) FILTER (WHERE acquired=day)::int AS fresh,
        count(*) FILTER (WHERE played)::int AS players,sum(starts)::int AS starts
        FROM audience_daily JOIN audience USING(visitor)
        WHERE day BETWEEN ${from} AND ${to} AND (${source}='' OR source=${source})
        GROUP BY day ORDER BY day`;
      // Only fully elapsed return days are eligible. Look past the selected
      // acquisition window for returns, never for the in-window funnel.
      const rows=await sql`WITH people AS (
        SELECT a.visitor,source,campaign,content,acquired>=${from} AS fresh,first_play,
          bool_or(hangar) AS ready,bool_or(played) AS active,bool_or(wave) AS cleared,
          bool_or(boss) AS reached,bool_or(victory) AS won,bool_or(invite) AS shared,
          sum(starts) AS games,sum(seconds) AS duration
        FROM audience a JOIN audience_daily USING(visitor)
        WHERE day BETWEEN ${from} AND ${to} AND (${source}='' OR source=${source})
        GROUP BY a.visitor
      ), cohorts AS (
        SELECT p.*,d1.played AS r1,d7.played AS r7,d30.played AS r30
        FROM people p
        LEFT JOIN audience_daily d1 ON d1.visitor=p.visitor AND d1.day=p.first_play+1
        LEFT JOIN audience_daily d7 ON d7.visitor=p.visitor AND d7.day=p.first_play+7
        LEFT JOIN audience_daily d30 ON d30.visitor=p.visitor AND d30.day=p.first_play+30
      ), costs AS (
        SELECT source,campaign,content,sum(kopecks) AS spend FROM audience_cost
        WHERE day BETWEEN ${from} AND ${to} AND (${source}='' OR source=${source}) AND kopecks>0
        GROUP BY source,campaign,content
      ), combined AS (
        SELECT source,campaign,content,visitor,fresh,ready,active,cleared,reached,won,shared,games,duration,
          r1,r7,r30,first_play,0::numeric AS spend FROM cohorts
        UNION ALL SELECT source,campaign,content,NULL,false,false,false,false,false,false,false,0,0,
          false,false,false,NULL,spend FROM costs
      )
      SELECT source,campaign,content,grouping(source,campaign,content) AS level,
        count(visitor)::int AS visitors,count(*) FILTER(WHERE fresh)::int AS fresh,
        count(*) FILTER(WHERE fresh AND ready)::int AS hangar,
        count(*) FILTER(WHERE fresh AND active)::int AS converted,
        count(*) FILTER(WHERE fresh AND active AND cleared)::int AS wave,
        count(*) FILTER(WHERE fresh AND active AND cleared AND reached)::int AS boss,
        count(*) FILTER(WHERE fresh AND active AND cleared AND reached AND won)::int AS victory,
        count(*) FILTER(WHERE fresh AND games>=2)::int AS replay,
        count(*) FILTER(WHERE shared)::int AS inviters,
        count(*) FILTER(WHERE active)::int AS players,
        coalesce(sum(games),0)::int AS starts,coalesce(sum(duration),0)::float8 AS seconds,
        coalesce(sum(spend),0)::float8 AS kopecks,
        count(*) FILTER(WHERE first_play BETWEEN ${from} AND ${to} AND first_play+1<${today})::int AS n1,
        count(*) FILTER(WHERE first_play BETWEEN ${from} AND ${to} AND first_play+1<${today} AND r1)::int AS d1,
        count(*) FILTER(WHERE first_play BETWEEN ${from} AND ${to} AND first_play+7<${today})::int AS n7,
        count(*) FILTER(WHERE first_play BETWEEN ${from} AND ${to} AND first_play+7<${today} AND r7)::int AS d7,
        count(*) FILTER(WHERE first_play BETWEEN ${from} AND ${to} AND first_play+30<${today})::int AS n30,
        count(*) FILTER(WHERE first_play BETWEEN ${from} AND ${to} AND first_play+30<${today} AND r30)::int AS d30
      FROM combined GROUP BY GROUPING SETS ((),(source),(source,campaign,content))
      ORDER BY level DESC, fresh DESC, visitors DESC, source,campaign,content LIMIT 1002`;
      const costs=await sql`SELECT day::text,source,campaign,content,kopecks::float8 FROM audience_cost
        WHERE day BETWEEN ${from} AND ${to} AND (${source}='' OR source=${source}) AND kopecks>0
        ORDER BY day DESC,source,campaign,content LIMIT 501`;
      return {daily,rows,costs};
    },
    close:()=>sql.end({timeout:2})
  };
}
