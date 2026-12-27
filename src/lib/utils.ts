import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));
export const registrationKey = (s: string) => s.toUpperCase().replace(/[^\p{L}\p{N}]/gu, "");
export const recordNo = (n: number) => `MR-${String(n).padStart(4, "0")}`;
export const problemNo = (n: number) => `PR-${String(n).padStart(4, "0")}`;

export function fileSize(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export type SearchParams = Record<string, string | string[] | undefined>;
export const param = (sp: SearchParams, key: string) => {
  const v = sp[key];
  return (Array.isArray(v) ? v[0] : v)?.trim() || undefined;
};
export const oneOf = <V extends string>(v: string | undefined, options: readonly V[]): V | undefined =>
  options.includes(v as V) ? (v as V) : undefined;
export const isUuid = (v: string | undefined): v is string => !!v && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
