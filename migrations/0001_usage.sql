-- 匿名使用統計：只有每天的總次數，沒有任何能認出是誰的欄位
create table usage (
  day text not null,      -- 台灣日期 YYYY-MM-DD
  kind text not null,     -- 類別，見 src/lib/usage-kinds.ts
  cp integer not null,    -- 聯盟 CP 上限，不分聯盟的是 0
  item text not null,     -- 寶可夢 id、分頁 id，對戰組合是「id|id」
  n integer not null,
  primary key (day, kind, cp, item)
) without rowid;
