/** একজন দর্শক, একটি worker: cookie-র জায়গায় মেমরি */
const jar = new Map<string, string>();
export const getCookie = (_: unknown, name: string) => jar.get(name);
export const setCookie = (_: unknown, name: string, value: string) => { jar.set(name, value); };
export const deleteCookie = (_: unknown, name: string) => { jar.delete(name); };
