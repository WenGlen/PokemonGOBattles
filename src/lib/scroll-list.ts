/**
 * 把下拉清單裡第 index 項捲進清單的可視範圍，只捲清單自己。
 *
 * 不用 scrollIntoView：它會連外層一起捲，連 overflow: hidden 的容器也照捲。
 * 表格外框矮的時候，整個工具列（搜尋框）會因此被捲出框外看不到。
 *
 * @param list 清單元素（自己要是 overflow: auto）
 * @param index 要看得到的那一項
 */
export function scrollOptionIntoList(list: HTMLElement | null, index: number) {
  const item = list?.children[index] as HTMLElement | undefined;
  if (!list || !item) return;
  const top = item.offsetTop;
  const bottom = top + item.offsetHeight;
  if (top < list.scrollTop) list.scrollTop = top;
  else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
}
