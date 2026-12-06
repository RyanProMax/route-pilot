type Quota = {product:string; title:string; window:string; used:number|null; limit:number};
type Sample = {at:number; metrics:readonly Quota[]};
export function quotaKey(metric:Quota):string;
export function urgent(metric:Quota):boolean;
export function quotaSummary<T extends Quota>(metrics?:readonly T[]):{top:T|null; warnings:number};
export function sortAccounts<T extends Quota, A extends {name:string; snapshot:{metrics:T[]}|null}>(accounts:readonly A[]):Array<A & {top:T|null; warnings:number}>;
export function featuredQuotas<T extends Quota>(metrics:T[], recent?:readonly Sample[], now?:number):T[];
