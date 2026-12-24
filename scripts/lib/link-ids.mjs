/**
 * 分享連結用的編號表（data/link-ids.json）。位置就是編號。
 *
 * **只能往後加**，不能刪、不能重排：編號已經寫在別人手上的連結裡，
 * 動了舊連結就會打開成別隻寶可夢。資料源拿掉的寶可夢也要留著位置。
 */

/**
 * 把新出現的寶可夢和招式接到最後面，其他原封不動。
 * @param {{types: string[], mons: string[], moves: string[]}} ids 現在的編號表
 * @param {{pokemon: {id: string}[], moves: {id: string}[]}} bundle 今天的資料
 */
export function extendLinkIds(ids, bundle) {
  const add = (list, items) => {
    const has = new Set(list);
    return [...list, ...items.map((x) => x.id).filter((id) => !has.has(id))];
  };
  return { types: ids.types, mons: add(ids.mons, bundle.pokemon), moves: add(ids.moves, bundle.moves) };
}

/** 一行一個，每天的 commit 才看得出加了誰 */
export const formatLinkIds = (ids) => JSON.stringify(ids, null, 1) + '\n';
