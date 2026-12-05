/** "1 page", "3 pages"; pass the plural when it isn't just +s ("1 entry", "2 entries"). */
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
