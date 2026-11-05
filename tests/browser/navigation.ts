export function useRouter() {
  return {
    push: (url: string) => {
      window.dispatchEvent(new CustomEvent("test-navigate", { detail: url }));
    },
    replace: () => {},
    refresh: () => {},
  };
}
export function usePathname() {
  return "/chains";
}
