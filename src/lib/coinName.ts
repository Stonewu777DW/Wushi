import { useGroupTheme } from './activeGroup';

// The words for the active group's coin: "Buck" / "Bucks". Use these in text, never a fixed "WuCoin".
export function useCoinName() {
  const one = useGroupTheme().coinName;
  const many = /s$/i.test(one) ? one : `${one}s`;
  return {
    one,
    many,
    count: (n: number) => `${n.toLocaleString()} ${n === 1 ? one : many}`,
    // Database errors say "WuCoins" whatever the group calls them.
    fixError: (message: string) => message.replace(/WuCoins/g, many),
  };
}
